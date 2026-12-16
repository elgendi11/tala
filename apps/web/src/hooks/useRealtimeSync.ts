import { useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { subscribeRealtimeEvents } from '../services/realtimeEvents';

interface UseRealtimeSyncOptions {
  /** Realtime event types that should trigger a silent refresh. */
  events: readonly string[];
  /** Silent refresh callback (should avoid flashing full loading skeletons). */
  onSync: () => void | Promise<void>;
  /** Disable subscription temporarily (defaults to true when authenticated). */
  enabled?: boolean;
  /** Coalesce burst SSE events before calling onSync. */
  debounceMs?: number;
  /** Minimum interval between focus/visibility-triggered refreshes. */
  focusThrottleMs?: number;
}

export function useRealtimeSync({
  events,
  onSync,
  enabled = true,
  debounceMs = 250,
  focusThrottleMs = 5000,
}: UseRealtimeSyncOptions): void {
  const { isAuthenticated } = useAuth();
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  const eventsKey = events.join('|');
  const active = enabled && isAuthenticated;

  useEffect(() => {
    if (!active) return;

    const watchedTypes = new Set(eventsKey.split('|').filter(Boolean));
    let debounceTimer: number | null = null;
    let lastRefreshAt = Date.now();

    const triggerNow = () => {
      lastRefreshAt = Date.now();
      void Promise.resolve(onSyncRef.current()).catch(() => {
        // Silent background sync must never trigger unhandled rejections
      });
    };

    const scheduleDebounced = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        triggerNow();
      }, debounceMs);
    };

    const unsubscribe = subscribeRealtimeEvents((event) => {
      if (watchedTypes.size === 0 || watchedTypes.has(event.type)) {
        scheduleDebounced();
      }
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (Date.now() - lastRefreshAt < focusThrottleMs) return;
      triggerNow();
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      unsubscribe();
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [active, eventsKey, debounceMs, focusThrottleMs]);
}
