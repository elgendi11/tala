import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Users, Send, Lock, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { apiRequest, ApiError, getAccessToken, getApiBase } from '../services/apiClient';

interface ChatContact {
  id: string;
  fullName: string;
  fullNameAr: string;
  email: string;
  unreadCount: number;
  roles: { code: string; name: string; nameAr: string }[];
}

interface ChatMessageItem {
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

interface ChatTypingEvent {
  senderId: string;
  senderName: string;
  senderNameAr: string;
  recipientId: string | null;
  isTyping: boolean;
}

export const ChatModule: React.FC = () => {
  const { lang, pushNotification } = useApp();
  const { user } = useAuth();
  const ar = lang === 'ar';

  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const selectedPeerRef = useRef<string | null>(null);
  selectedPeerRef.current = selectedPeerId;
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  const loadContacts = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: ChatContact[]; totalUnread: number }>('/v1/chat/contacts');
      setContacts(res.items);
    } catch {
      // Keep existing contacts on transient error
    }
  }, []);

  const loadMessages = useCallback(async (peerId: string | null) => {
    setLoadingMessages(true);
    setError(null);
    setTypingUser(null);
    try {
      const qs = peerId ? `?peerId=${encodeURIComponent(peerId)}` : '';
      const res = await apiRequest<{ items: ChatMessageItem[] }>(`/v1/chat/messages${qs}`);
      setMessages(res.items);
      if (peerId) {
        setContacts((prev) =>
          prev.map((c) => (c.id === peerId ? { ...c, unreadCount: 0 } : c))
        );
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load messages');
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    loadMessages(selectedPeerId);
  }, [selectedPeerId, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typingUser]);

  // Real-time SSE chat stream using authenticated fetch
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function connectSse() {
      while (active) {
        const token = getAccessToken();
        if (!token) {
          await new Promise((r) => setTimeout(r, 1000));
          continue;
        }
        try {
          const res = await fetch(`${getApiBase()}/v1/chat/stream`, {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'text/event-stream',
            },
            signal: controller.signal,
          });
          if (!res.ok || !res.body) {
            await new Promise((r) => setTimeout(r, 2000));
            continue;
          }
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let eventType = '';
          let dataLines: string[] = [];

          while (active) {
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
                if (raw && eventType === 'CHAT_TYPING') {
                  try {
                    const tEv = JSON.parse(raw) as ChatTypingEvent;
                    const activePeer = selectedPeerRef.current;
                    const matchesThread = activePeer
                      ? tEv.senderId === activePeer && tEv.recipientId === user?.id
                      : tEv.recipientId === null && tEv.senderId !== user?.id;
                    if (matchesThread) {
                      setTypingUser(tEv.isTyping ? (ar ? tEv.senderNameAr : tEv.senderName) : null);
                      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
                      if (tEv.isTyping) {
                        typingTimerRef.current = window.setTimeout(() => setTypingUser(null), 3000);
                      }
                    }
                  } catch {
                    // Ignore malformed typing payload
                  }
                } else if (raw && eventType !== 'HEARTBEAT') {
                  try {
                    const msg = JSON.parse(raw) as ChatMessageItem;
                    const activePeer = selectedPeerRef.current;
                    const belongsToActiveThread = activePeer
                      ? (msg.senderId === activePeer && msg.recipientId === user?.id) ||
                        (msg.senderId === user?.id && msg.recipientId === activePeer)
                      : msg.recipientId === null;

                    if (belongsToActiveThread) {
                      setTypingUser(null);
                      setMessages((prev) =>
                        prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
                      );
                      if (activePeer && msg.senderId === activePeer) {
                        apiRequest('/v1/chat/messages/read', {
                          method: 'POST',
                          body: JSON.stringify({ peerId: activePeer }),
                        }).catch(() => {});
                      }
                    } else if (msg.senderId !== user?.id) {
                      loadContacts();
                      pushNotification({
                        title: msg.recipientId ? `Private: ${msg.sender.fullName}` : `Team: ${msg.sender.fullName}`,
                        titleAr: msg.recipientId ? `رسالة خاصة: ${msg.sender.fullNameAr}` : `دردشة الفريق: ${msg.sender.fullNameAr}`,
                        message: msg.body,
                        messageAr: msg.body,
                        type: 'gold',
                      });
                    }
                  } catch {
                    // Ignore malformed SSE payload
                  }
                }
                eventType = '';
              }
            }
          }
        } catch {
          if (!active) break;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    }

    connectSse();
    return () => {
      active = false;
      controller.abort();
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    };
  }, [user?.id, ar, loadContacts, pushNotification]);

  const notifyTyping = (isTyping: boolean) => {
    const now = Date.now();
    if (isTyping && now - lastTypingSentRef.current < 1500) return;
    lastTypingSentRef.current = now;
    apiRequest('/v1/chat/typing', {
      method: 'POST',
      body: JSON.stringify({
        ...(selectedPeerId ? { recipientId: selectedPeerId } : {}),
        isTyping,
      }),
    }).catch(() => {});
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    notifyTyping(val.trim().length > 0);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    const tempId = `temp-${Date.now()}`;
    const optimistic: ChatMessageItem = {
      id: tempId,
      storeId: user?.storeId ?? '',
      senderId: user?.id ?? '',
      recipientId: selectedPeerId,
      body: trimmed,
      readAt: null,
      createdAt: new Date().toISOString(),
      sender: {
        id: user?.id ?? '',
        fullName: user?.fullName ?? '',
        fullNameAr: user?.fullNameAr ?? '',
        roles: [],
      },
    };

    setDraft('');
    notifyTyping(false);
    setMessages((prev) => [...prev, optimistic]);
    setSending(true);
    setError(null);

    try {
      const created = await apiRequest<ChatMessageItem>('/v1/chat/messages', {
        method: 'POST',
        body: JSON.stringify({
          body: trimmed,
          ...(selectedPeerId ? { recipientId: selectedPeerId } : {}),
        }),
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        return withoutTemp.some((m) => m.id === created.id)
          ? withoutTemp
          : [...withoutTemp, created];
      });
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(trimmed);
      setError(err instanceof ApiError ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const selectedPeer = contacts.find((c) => c.id === selectedPeerId) ?? null;

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader
        title={ar ? 'دردشة الفريق والرسائل الخاصة' : 'Team & Private Chat'}
        subtitle={
          ar
            ? 'تواصل لحظي بين المالك والموظفين مع مؤشر الكتابة وإشعارات فورية'
            : 'Real-time store group channel and private 1-to-1 messaging with live typing indicator'
        }
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(240px, 300px) 1fr',
          gap: 16,
          minHeight: 540,
        }}
      >
        {/* Channels & Colleagues */}
        <div
          className="glass-panel"
          style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--gold-primary)', letterSpacing: '0.06em' }}>
            {ar ? 'القنوات' : 'CHANNELS'}
          </div>
          <button
            type="button"
            onClick={() => setSelectedPeerId(null)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 12px',
              borderRadius: 12,
              cursor: 'pointer',
              textAlign: 'start',
              border:
                selectedPeerId === null
                  ? '1px solid var(--gold-primary)'
                  : '1px solid var(--border-subtle)',
              background:
                selectedPeerId === null ? 'rgba(216, 180, 116, 0.16)' : 'var(--surface-glass)',
              color: 'var(--text-primary)',
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'rgba(216, 180, 116, 0.18)',
                color: 'var(--gold-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Users size={16} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                {ar ? 'غرفة الفريق العامة' : 'Team Group Chat'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {ar ? 'جميع موظفي المتجر' : 'All store staff'}
              </div>
            </div>
          </button>

          <div
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              color: 'var(--gold-primary)',
              letterSpacing: '0.06em',
              marginTop: 8,
            }}
          >
            {ar ? 'محادثات خاصة (1-to-1)' : 'PRIVATE DIRECT MESSAGES'}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto', maxHeight: 380 }}>
            {contacts.map((c) => {
              const active = selectedPeerId === c.id;
              const roleLabel = c.roles[0] ? (ar ? c.roles[0].nameAr : c.roles[0].name) : '';
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedPeerId(c.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '9px 11px',
                    borderRadius: 12,
                    cursor: 'pointer',
                    textAlign: 'start',
                    border: active
                      ? '1px solid var(--gold-primary)'
                      : '1px solid var(--border-subtle)',
                    background: active ? 'rgba(216, 180, 116, 0.16)' : 'var(--surface-glass)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      background: 'rgba(216, 180, 116, 0.14)',
                      color: 'var(--gold-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: 13,
                      flexShrink: 0,
                    }}
                  >
                    {(ar ? c.fullNameAr : c.fullName).slice(0, 1).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 13,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {ar ? c.fullNameAr : c.fullName}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{roleLabel}</div>
                  </div>
                  {c.unreadCount > 0 && (
                    <Badge tone="gold" dot={false}>
                      {c.unreadCount}
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Conversation */}
        <div
          className="glass-panel"
          style={{
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          {/* Thread Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingBottom: 12,
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {selectedPeer ? <Lock size={16} color="var(--gold-primary)" /> : <MessageCircle size={17} color="var(--gold-primary)" />}
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {selectedPeer
                    ? ar
                      ? selectedPeer.fullNameAr
                      : selectedPeer.fullName
                    : ar
                    ? 'غرفة الفريق العامة'
                    : 'Team Group Chat'}
                </div>
                <div style={{ fontSize: 11.5, color: typingUser ? 'var(--gold-primary)' : 'var(--text-muted)' }}>
                  {typingUser
                    ? ar
                      ? `${typingUser} يكتب الآن...`
                      : `${typingUser} is typing...`
                    : selectedPeer
                    ? ar
                      ? 'محادثة خاصة مشفرة ومباشرة'
                      : 'Private 1-to-1 conversation'
                    : ar
                    ? 'تظهر لجميع أعضاء الفريق'
                    : 'Visible to all store team members'}
                </div>
              </div>
            </div>
            <Badge tone="success">
              <Sparkles size={11} style={{ marginInlineEnd: 4 }} />
              {ar ? 'متصل لحظياً' : 'Live'}
            </Badge>
          </div>

          {error && <div className="field-error">{error}</div>}

          {/* Messages */}
          <div
            style={{
              flex: 1,
              maxHeight: 390,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              paddingInlineEnd: 4,
            }}
          >
            {loadingMessages ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
                {ar ? 'جاري تحميل الرسائل...' : 'Loading messages...'}
              </div>
            ) : messages.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                {ar ? 'لا توجد رسائل بعد. ابدأ المحادثة الآن!' : 'No messages yet. Start the conversation!'}
              </div>
            ) : (
              messages.map((m) => {
                const isMine = m.senderId === user?.id;
                const senderName = ar ? m.sender.fullNameAr : m.sender.fullName;
                const roleName = m.sender.roles[0]
                  ? ar
                    ? m.sender.roles[0].nameAr
                    : m.sender.roles[0].name
                  : '';
                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: isMine ? 'flex-end' : 'flex-start',
                      maxWidth: '75%',
                      padding: '10px 14px',
                      borderRadius: 16,
                      background: isMine ? 'rgba(216, 180, 116, 0.18)' : 'var(--surface-glass)',
                      border: isMine
                        ? '1px solid rgba(216, 180, 116, 0.45)'
                        : '1px solid var(--border-subtle)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginBottom: 4,
                        fontSize: 11,
                        color: isMine ? 'var(--gold-primary)' : 'var(--text-muted)',
                      }}
                    >
                      <span style={{ fontWeight: 700 }}>{isMine ? (ar ? 'أنت' : 'You') : senderName}</span>
                      {roleName && <span>• {roleName}</span>}
                      <span>
                        {new Date(m.createdAt).toLocaleTimeString(ar ? 'ar-EG' : 'en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div style={{ fontSize: 13.5, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                      {m.body}
                    </div>
                  </div>
                );
              })
            )}
            {typingUser && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '6px 12px',
                  borderRadius: 999,
                  background: 'rgba(216, 180, 116, 0.12)',
                  border: '1px solid rgba(216, 180, 116, 0.35)',
                  color: 'var(--gold-primary)',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {ar ? `${typingUser} يكتب الآن...` : `${typingUser} is typing...`}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSend}
            style={{
              display: 'flex',
              gap: 10,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              placeholder={
                selectedPeer
                  ? ar
                    ? `اكتب رسالة خاصة إلى ${selectedPeer.fullNameAr}...`
                    : `Message ${selectedPeer.fullName}...`
                  : ar
                  ? 'اكتب رسالة إلى فريق العمل...'
                  : 'Message the team...'
              }
              style={{
                flex: 1,
                padding: '11px 14px',
                borderRadius: 12,
                border: '1px solid var(--border-subtle)',
                background: 'var(--surface-glass)',
                color: 'var(--text-primary)',
                fontSize: 13.5,
                outline: 'none',
              }}
            />
            <Button variant="primary" type="submit" disabled={!draft.trim()} icon={<Send size={15} />}>
              {ar ? 'إرسال' : 'Send'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};
