import { ensureFreshAccessToken, getAccessToken, getApiBase } from './apiClient';

export interface RealtimeStoreEvent {
  id?: string;
  storeId?: string;
  type: string;
  title?: string;
  titleAr?: string;
  message?: string;
  messageAr?: string;
  amount?: number;
  entityId?: string;
  reference?: string;
  createdAt?: string;
  meta?: Record<string, unknown>;
}

type EventListener = (event: RealtimeStoreEvent) => void;

const listeners = new Set<EventListener>();
let activeAbortController: AbortController | null = null;
let streamRunning = false;

const MIN_BACKOFF_MS = 1500;
const MAX_BACKOFF_MS = 30000;

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function dispatchEvent(ev: RealtimeStoreEvent): void {
  listeners.forEach((listener) => {
    try {
      listener(ev);
    } catch {
      // Isolate individual listener failures from the shared SSE stream
    }
  });
}

async function runSseLoop(signal: AbortSignal): Promise<void> {
  let backoffMs = MIN_BACKOFF_MS;

  while (!signal.aborted && listeners.size > 0) {
    const token = getAccessToken();
    if (!token) {
      await sleepWithAbort(MIN_BACKOFF_MS, signal);
      continue;
    }

    try {
      const res = await fetch(`${getApiBase()}/v1/events/stream`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
        credentials: 'include',
        signal,
      });

      if (res.status === 401) {
        const refreshed = await ensureFreshAccessToken();
        if (refreshed) {
          backoffMs = MIN_BACKOFF_MS;
          continue;
        }
        await sleepWithAbort(backoffMs, signal);
        backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
        continue;
      }

      if (res.status === 403) {
        // Role is not permitted on the stream; stop hammering the endpoint until remount/re-auth.
        break;
      }

      if (!res.ok || !res.body) {
        await sleepWithAbort(backoffMs, signal);
        backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
        continue;
      }

      // Connected cleanly — reset backoff
      backoffMs = MIN_BACKOFF_MS;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let eventType = '';
      let dataLines: string[] = [];

      while (!signal.aborted && listeners.size > 0) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventType = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          } else if (line === '') {
            const raw = dataLines.join('\n').trim();
            dataLines = [];
            const currentType = eventType;
            eventType = '';

            if (!raw || currentType === 'HEARTBEAT') continue;
            try {
              const parsed = JSON.parse(raw) as Partial<RealtimeStoreEvent>;
              const resolvedType = parsed.type || currentType;
              if (resolvedType && resolvedType !== 'HEARTBEAT') {
                dispatchEvent({
                  ...parsed,
                  type: resolvedType,
                });
              }
            } catch {
              // Ignore malformed SSE payloads
            }
          }
        }
      }
    } catch {
      if (signal.aborted || listeners.size === 0) break;
      await sleepWithAbort(backoffMs, signal);
      backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
    }
  }

  streamRunning = false;
  if (activeAbortController?.signal === signal) {
    activeAbortController = null;
  }
}

function ensureStreamStarted(): void {
  if (streamRunning || listeners.size === 0) return;
  const controller = new AbortController();
  activeAbortController = controller;
  streamRunning = true;
  void runSseLoop(controller.signal);
}

function stopStreamIfUnused(): void {
  if (listeners.size > 0) return;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  streamRunning = false;
}

/**
 * Subscribe to the shared authenticated `/v1/events/stream` SSE feed.
 * Opens a single connection while at least one subscriber is active and aborts cleanly on cleanup.
 */
export function subscribeRealtimeEvents(listener: EventListener): () => void {
  listeners.add(listener);
  ensureStreamStarted();
  return () => {
    listeners.delete(listener);
    stopStreamIfUnused();
  };
}
