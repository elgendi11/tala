import { Injectable, MessageEvent } from '@nestjs/common';
import * as crypto from 'crypto';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';

export type RealtimeEventType =
  | 'SALE_COMPLETED'
  | 'SALE_RETURNED'
  | 'GOODS_RECEIVED'
  | 'SUPPLIER_PAYMENT'
  | 'EXPENSE_UPDATED'
  | 'INVENTORY_UPDATED'
  | 'CASH_SHIFT_UPDATED'
  | 'OFFER_UPDATED'
  | 'CHAT_MESSAGE'
  | 'CHAT_TYPING';

export interface StoreRealtimeEvent {
  id: string;
  storeId: string;
  type: RealtimeEventType;
  title: string;
  titleAr: string;
  message: string;
  messageAr: string;
  amount?: number;
  entityId?: string;
  reference?: string;
  createdAt: string;
  meta?: Record<string, unknown>;
}

export type EmitStoreEventInput = Omit<StoreRealtimeEvent, 'id' | 'createdAt'>;

const MAX_RECENT_PER_STORE = 50;

@Injectable()
export class RealtimeEventsService {
  private readonly stream$ = new Subject<StoreRealtimeEvent>();
  private readonly recentByStore = new Map<string, StoreRealtimeEvent[]>();

  emit(input: EmitStoreEventInput): StoreRealtimeEvent {
    const event: StoreRealtimeEvent = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };

    const list = this.recentByStore.get(input.storeId) ?? [];
    list.unshift(event);
    if (list.length > MAX_RECENT_PER_STORE) {
      list.length = MAX_RECENT_PER_STORE;
    }
    this.recentByStore.set(input.storeId, list);

    this.stream$.next(event);
    return event;
  }

  /** Broadcast a transient live event (e.g. typing indicator) without persisting to recent history. */
  emitTransient(input: EmitStoreEventInput): StoreRealtimeEvent {
    const event: StoreRealtimeEvent = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.stream$.next(event);
    return event;
  }

  private isVisibleToUser(ev: StoreRealtimeEvent, userId?: string): boolean {
    if (ev.type !== 'CHAT_MESSAGE' && ev.type !== 'CHAT_TYPING') return true;
    const recipientId = ev.meta?.recipientId as string | null | undefined;
    if (!recipientId) return true;
    if (!userId) return false;
    const senderId = ev.meta?.senderId as string | undefined;
    return recipientId === userId || senderId === userId;
  }

  getRecent(storeId: string, limit = 30, userId?: string): StoreRealtimeEvent[] {
    const list = (this.recentByStore.get(storeId) ?? []).filter((ev) =>
      this.isVisibleToUser(ev, userId)
    );
    return list.slice(0, Math.min(Math.max(1, limit), MAX_RECENT_PER_STORE));
  }

  getStoreSseStream(storeId: string, userId?: string): Observable<MessageEvent> {
    const events$ = this.stream$.pipe(
      filter((ev) => ev.storeId === storeId && this.isVisibleToUser(ev, userId)),
      map(
        (ev): MessageEvent => ({
          id: ev.id,
          type: ev.type,
          data: ev,
        })
      )
    );

    const heartbeat$ = interval(25_000).pipe(
      map(
        (): MessageEvent => ({
          type: 'HEARTBEAT',
          data: { ts: new Date().toISOString() },
        })
      )
    );

    return merge(events$, heartbeat$);
  }
}
