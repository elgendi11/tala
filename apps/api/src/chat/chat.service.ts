import { BadRequestException, Injectable, MessageEvent, NotFoundException } from '@nestjs/common';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { ChatTypingDto, ListChatMessagesQueryDto, SendChatMessageDto } from './dto/chat.dto';

export interface ChatMessagePayload {
  id: string;
  storeId: string;
  senderId: string;
  recipientId: string | null;
  body: string;
  readAt: string | null;
  createdAt: string;
  sender: {
    id: string;
    fullName: string;
    fullNameAr: string;
    roles: { code: string; name: string; nameAr: string }[];
  };
}

export interface ChatTypingPayload {
  storeId: string;
  senderId: string;
  senderName: string;
  senderNameAr: string;
  recipientId: string | null;
  isTyping: boolean;
}

@Injectable()
export class ChatService {
  private readonly chatStream$ = new Subject<ChatMessagePayload>();
  private readonly typingStream$ = new Subject<ChatTypingPayload>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeEvents: RealtimeEventsService
  ) {}

  /** List active store colleagues with unread counts for private DMs. */
  async listContacts(actor: AuthenticatedUser) {
    const [colleagues, unreadGrouped] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          storeId: actor.storeId,
          isActive: true,
          id: { not: actor.id },
        },
        orderBy: { fullName: 'asc' },
        include: { roles: { include: { role: true } } },
      }),
      this.prisma.chatMessage.groupBy({
        by: ['senderId'],
        where: {
          storeId: actor.storeId,
          recipientId: actor.id,
          readAt: null,
        },
        _count: { id: true },
      }),
    ]);

    const unreadMap = new Map<string, number>();
    let totalUnread = 0;
    for (const row of unreadGrouped) {
      unreadMap.set(row.senderId, row._count.id);
      totalUnread += row._count.id;
    }

    return {
      totalUnread,
      items: colleagues.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        fullNameAr: u.fullNameAr,
        email: u.email,
        unreadCount: unreadMap.get(u.id) ?? 0,
        roles: u.roles.map((r) => ({
          code: r.role.code,
          name: r.role.name,
          nameAr: r.role.nameAr,
        })),
      })),
    };
  }

  /** Fetch messages for either Team group chat (peerId omitted) or a private 1-to-1 thread. */
  async listMessages(actor: AuthenticatedUser, query: ListChatMessagesQueryDto) {
    const limit = query.limit ?? 60;
    const where = query.peerId
      ? {
          storeId: actor.storeId,
          OR: [
            { senderId: actor.id, recipientId: query.peerId },
            { senderId: query.peerId, recipientId: actor.id },
          ],
        }
      : {
          storeId: actor.storeId,
          recipientId: null,
        };

    const rows = await this.prisma.chatMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        sender: {
          include: { roles: { include: { role: true } } },
        },
      },
    });

    if (query.peerId) {
      await this.prisma.chatMessage.updateMany({
        where: {
          storeId: actor.storeId,
          senderId: query.peerId,
          recipientId: actor.id,
          readAt: null,
        },
        data: { readAt: new Date() },
      });
    }

    const items: ChatMessagePayload[] = rows.reverse().map((m) => ({
      id: m.id,
      storeId: m.storeId,
      senderId: m.senderId,
      recipientId: m.recipientId,
      body: m.body,
      readAt: m.readAt ? m.readAt.toISOString() : null,
      createdAt: m.createdAt.toISOString(),
      sender: {
        id: m.sender.id,
        fullName: m.sender.fullName,
        fullNameAr: m.sender.fullNameAr,
        roles: m.sender.roles.map((r) => ({
          code: r.role.code,
          name: r.role.name,
          nameAr: r.role.nameAr,
        })),
      },
    }));

    return { items };
  }

  /** Persist a new Team or Private message and broadcast over SSE + RealtimeEvents. */
  async sendMessage(actor: AuthenticatedUser, dto: SendChatMessageDto) {
    const trimmed = dto.body.trim();
    if (!trimmed) {
      throw new BadRequestException('Message body cannot be empty');
    }

    if (dto.recipientId) {
      if (dto.recipientId === actor.id) {
        throw new BadRequestException('Cannot send a private message to yourself');
      }
      const recipient = await this.prisma.user.findFirst({
        where: { id: dto.recipientId, storeId: actor.storeId, isActive: true },
      });
      if (!recipient) {
        throw new NotFoundException('Recipient not found');
      }
    }

    const created = await this.prisma.chatMessage.create({
      data: {
        storeId: actor.storeId,
        senderId: actor.id,
        recipientId: dto.recipientId ?? null,
        body: trimmed,
      },
      include: {
        sender: {
          include: { roles: { include: { role: true } } },
        },
      },
    });

    const payload: ChatMessagePayload = {
      id: created.id,
      storeId: created.storeId,
      senderId: created.senderId,
      recipientId: created.recipientId,
      body: created.body,
      readAt: null,
      createdAt: created.createdAt.toISOString(),
      sender: {
        id: created.sender.id,
        fullName: created.sender.fullName,
        fullNameAr: created.sender.fullNameAr,
        roles: created.sender.roles.map((r) => ({
          code: r.role.code,
          name: r.role.name,
          nameAr: r.role.nameAr,
        })),
      },
    };

    this.chatStream$.next(payload);

    const preview = trimmed.length > 90 ? `${trimmed.slice(0, 87)}...` : trimmed;
    const isDm = Boolean(dto.recipientId);
    this.realtimeEvents.emit({
      storeId: actor.storeId,
      type: 'CHAT_MESSAGE',
      title: isDm ? `Private message from ${created.sender.fullName}` : `Team chat: ${created.sender.fullName}`,
      titleAr: isDm ? `رسالة خاصة من ${created.sender.fullNameAr}` : `دردشة الفريق: ${created.sender.fullNameAr}`,
      message: preview,
      messageAr: preview,
      entityId: created.id,
      reference: isDm ? 'DM' : 'TEAM',
      meta: {
        senderId: actor.id,
        senderName: created.sender.fullName,
        senderNameAr: created.sender.fullNameAr,
        recipientId: dto.recipientId ?? null,
        chatMessage: payload,
      },
    });

    return payload;
  }

  /** Broadcast live typing status to the team room or a specific DM recipient. */
  async sendTyping(actor: AuthenticatedUser, dto: ChatTypingDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: { fullName: true, fullNameAr: true },
    });
    const senderName = user?.fullName ?? actor.email;
    const senderNameAr = user?.fullNameAr ?? senderName;

    const typingPayload: ChatTypingPayload = {
      storeId: actor.storeId,
      senderId: actor.id,
      senderName,
      senderNameAr,
      recipientId: dto.recipientId ?? null,
      isTyping: dto.isTyping,
    };

    this.typingStream$.next(typingPayload);
    this.realtimeEvents.emitTransient({
      storeId: actor.storeId,
      type: 'CHAT_TYPING',
      title: `${senderName} is typing...`,
      titleAr: `${senderNameAr} يكتب الآن...`,
      message: '',
      messageAr: '',
      meta: {
        senderId: actor.id,
        senderName,
        senderNameAr,
        recipientId: dto.recipientId ?? null,
        isTyping: dto.isTyping,
      },
    });

    return { ok: true };
  }

  /** Mark unread private messages from peerId as read. */
  async markRead(actor: AuthenticatedUser, peerId: string) {
    await this.prisma.chatMessage.updateMany({
      where: {
        storeId: actor.storeId,
        senderId: peerId,
        recipientId: actor.id,
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }

  /** SSE stream of incoming chat messages and typing indicators visible to the authenticated user. */
  getChatSseStream(actor: AuthenticatedUser): Observable<MessageEvent> {
    const messages$ = this.chatStream$.pipe(
      filter((msg) => {
        if (msg.storeId !== actor.storeId) return false;
        if (!msg.recipientId) return true;
        return msg.recipientId === actor.id || msg.senderId === actor.id;
      }),
      map(
        (msg): MessageEvent => ({
          id: msg.id,
          type: 'CHAT_MESSAGE',
          data: msg,
        })
      )
    );

    const typing$ = this.typingStream$.pipe(
      filter((ev) => {
        if (ev.storeId !== actor.storeId) return false;
        if (ev.senderId === actor.id) return false;
        if (!ev.recipientId) return true;
        return ev.recipientId === actor.id;
      }),
      map(
        (ev): MessageEvent => ({
          type: 'CHAT_TYPING',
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

    return merge(messages$, typing$, heartbeat$);
  }
}
