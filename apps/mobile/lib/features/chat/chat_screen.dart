import 'dart:async';
import 'package:flutter/material.dart';
import '../../core/services/tala_api_service.dart';
import '../../core/state/app_controller.dart';
import '../../core/theme/tala_theme.dart';

class ChatScreen extends StatefulWidget {
  final AppController controller;
  const ChatScreen({super.key, required this.controller});

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  String? _selectedPeerId;
  List<Map<String, dynamic>> _messages = [];
  bool _loading = true;
  bool _sending = false;
  final _msgCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  StreamSubscription<TalaRealtimeEvent>? _chatSub;

  @override
  void initState() {
    super.initState();
    widget.controller.clearChatUnreadBadge();
    widget.controller.refreshChatContacts(silent: true);
    _loadMessages();
    _chatSub = widget.controller.chatEventStream.listen((ev) {
      final recipientId = ev.meta?['recipientId']?.toString();
      final senderId = ev.meta?['senderId']?.toString();
      final myId = widget.controller.currentUser?['id']?.toString();
      final matchesActive = _selectedPeerId == null
          ? recipientId == null || recipientId.isEmpty
          : (senderId == _selectedPeerId && recipientId == myId) ||
              (senderId == myId && recipientId == _selectedPeerId);
      if (matchesActive) {
        _loadMessages(silent: true);
      }
      widget.controller.refreshChatContacts(silent: true);
    });
  }

  @override
  void dispose() {
    _chatSub?.cancel();
    _msgCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadMessages({bool silent = false}) async {
    if (!silent) {
      setState(() => _loading = true);
    }
    try {
      final list = await widget.controller.api.getChatMessages(peerId: _selectedPeerId);
      if (!mounted) return;
      setState(() {
        _messages = list;
        _loading = false;
      });
      if (_selectedPeerId != null) {
        widget.controller.refreshChatContacts(silent: true);
      }
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scrollCtrl.hasClients) {
          _scrollCtrl.jumpTo(_scrollCtrl.position.maxScrollExtent);
        }
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _send() async {
    final text = _msgCtrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final created = await widget.controller.api.sendChatMessage(
        body: text,
        recipientId: _selectedPeerId,
      );
      _msgCtrl.clear();
      if (!mounted) return;
      setState(() {
        _messages = [..._messages, created];
        _sending = false;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scrollCtrl.hasClients) {
          _scrollCtrl.animateTo(
            _scrollCtrl.position.maxScrollExtent,
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOut,
          );
        }
      });
    } catch (e) {
      if (mounted) {
        setState(() => _sending = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: TalaColors.danger),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final myId = c.currentUser?['id']?.toString();

    return AnimatedBuilder(
      animation: c,
      builder: (context, _) {
        final contacts = c.chatContacts;
        return Scaffold(
          appBar: AppBar(
            title: Text(
              ar ? 'دردشة الفريق والرسائل الخاصة' : 'Team & Private Chat',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            actions: [
              IconButton(
                icon: const Icon(Icons.refresh_rounded),
                onPressed: () {
                  c.refreshChatContacts(silent: true);
                  _loadMessages();
                },
              ),
            ],
          ),
          body: Column(
            children: [
              // Horizontal channel & DM switcher
              SizedBox(
                height: 58,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  children: [
                    _ChannelChip(
                      label: ar ? 'غرفة الفريق' : 'Team Room',
                      icon: Icons.groups_rounded,
                      selected: _selectedPeerId == null,
                      unreadCount: 0,
                      onTap: () {
                        setState(() => _selectedPeerId = null);
                        _loadMessages();
                      },
                    ),
                    const SizedBox(width: 8),
                    ...contacts.map((contact) {
                      final id = contact['id'].toString();
                      final name = ar
                          ? (contact['fullNameAr'] ?? contact['fullName'] ?? '').toString()
                          : (contact['fullName'] ?? '').toString();
                      final unread = (contact['unreadCount'] as num?)?.toInt() ?? 0;
                      return Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: _ChannelChip(
                          label: name,
                          icon: Icons.lock_outline_rounded,
                          selected: _selectedPeerId == id,
                          unreadCount: unread,
                          onTap: () {
                            setState(() => _selectedPeerId = id);
                            _loadMessages();
                          },
                        ),
                      );
                    }),
                  ],
                ),
              ),
              const Divider(height: 1),
              // Messages list
              Expanded(
                child: _loading
                    ? const Center(child: CircularProgressIndicator())
                    : _messages.isEmpty
                        ? Center(
                            child: Text(
                              ar ? 'لا توجد رسائل بعد. ابدأ المحادثة!' : 'No messages yet. Start chatting!',
                              style: TextStyle(
                                color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                              ),
                            ),
                          )
                        : ListView.builder(
                            controller: _scrollCtrl,
                            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                            itemCount: _messages.length,
                            itemBuilder: (_, idx) {
                              final m = _messages[idx];
                              final isMine = m['senderId']?.toString() == myId;
                              final sender = (m['sender'] as Map?) ?? {};
                              final senderName = ar
                                  ? (sender['fullNameAr'] ?? sender['fullName'] ?? '').toString()
                                  : (sender['fullName'] ?? '').toString();
                              final roles = (sender['roles'] as List?) ?? [];
                              final roleLabel = roles.isNotEmpty
                                  ? (ar
                                      ? ((roles.first as Map)['nameAr'] ?? (roles.first as Map)['name'] ?? '').toString()
                                      : ((roles.first as Map)['name'] ?? '').toString())
                                  : '';
                              final dt = DateTime.tryParse((m['createdAt'] ?? '').toString())?.toLocal();
                              final timeStr = dt != null
                                  ? '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}'
                                  : '';

                              return Align(
                                alignment: isMine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                                child: Container(
                                  margin: const EdgeInsets.only(bottom: 10),
                                  constraints: BoxConstraints(
                                    maxWidth: MediaQuery.of(context).size.width * 0.78,
                                  ),
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                  decoration: BoxDecoration(
                                    color: isMine
                                        ? TalaColors.goldPrimary.withOpacity(isDark ? 0.22 : 0.16)
                                        : (isDark ? TalaColors.darkSurfaceElevated : TalaColors.lightSurface),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                      color: isMine
                                          ? TalaColors.goldPrimary.withOpacity(0.5)
                                          : (isDark ? TalaColors.darkBorder : TalaColors.lightBorder),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Text(
                                            isMine ? (ar ? 'أنت' : 'You') : senderName,
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w700,
                                              color: isMine
                                                  ? TalaColors.goldPrimary
                                                  : (isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted),
                                            ),
                                          ),
                                          if (roleLabel.isNotEmpty) ...[
                                            const SizedBox(width: 6),
                                            Text(
                                              '• $roleLabel',
                                              style: TextStyle(
                                                fontSize: 10.5,
                                                color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                                              ),
                                            ),
                                          ],
                                          const SizedBox(width: 8),
                                          Text(
                                            timeStr,
                                            style: TextStyle(
                                              fontSize: 10.5,
                                              color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        (m['body'] ?? '').toString(),
                                        style: const TextStyle(fontSize: 14, height: 1.38),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
              ),
              // Composer
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _msgCtrl,
                          textInputAction: TextInputAction.send,
                          onSubmitted: (_) => _send(),
                          decoration: InputDecoration(
                            hintText: _selectedPeerId == null
                                ? (ar ? 'اكتب رسالة للفريق...' : 'Message the team...')
                                : (ar ? 'اكتب رسالة خاصة...' : 'Send private message...'),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: TalaColors.goldPrimary,
                          foregroundColor: const Color(0xFF14110B),
                          padding: const EdgeInsets.all(13),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                        onPressed: _sending ? null : _send,
                        child: _sending
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(Icons.send_rounded, size: 19),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _ChannelChip extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool selected;
  final int unreadCount;
  final VoidCallback onTap;

  const _ChannelChip({
    required this.label,
    required this.icon,
    required this.selected,
    required this.unreadCount,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(999),
          color: selected
              ? TalaColors.goldPrimary.withOpacity(0.22)
              : (isDark ? TalaColors.darkSurfaceElevated : TalaColors.lightSurface),
          border: Border.all(
            color: selected
                ? TalaColors.goldPrimary
                : (isDark ? TalaColors.darkBorder : TalaColors.lightBorder),
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 15,
              color: selected ? TalaColors.goldPrimary : (isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted),
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                color: selected ? TalaColors.goldPrimary : null,
              ),
            ),
            if (unreadCount > 0) ...[
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                decoration: BoxDecoration(
                  color: TalaColors.goldPrimary,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  '$unreadCount',
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF14110B),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
