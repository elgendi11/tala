import 'dart:ui';
import 'package:flutter/material.dart';
import '../../core/state/app_controller.dart';
import '../../core/theme/tala_theme.dart';
import '../../core/widgets/server_connection_sheet.dart';
import '../../core/widgets/tala_brand_logo.dart';
import '../chat/chat_screen.dart';
import '../dashboard/home_tab.dart';
import '../inventory/inventory_tab.dart';
import '../reports/reports_tab.dart';
import '../sales/sales_tab.dart';
import '../team/team_tab.dart';

class OwnerShell extends StatefulWidget {
  final AppController controller;
  const OwnerShell({super.key, required this.controller});

  @override
  State<OwnerShell> createState() => _OwnerShellState();
}

class _OwnerShellState extends State<OwnerShell> {
  int _tabIndex = 0;

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final pages = [
      HomeTab(controller: c),
      SalesTab(controller: c),
      InventoryTab(controller: c),
      ReportsTab(controller: c),
      if (c.isOwner) TeamTab(controller: c),
    ];
    final safeIndex = _tabIndex < pages.length ? _tabIndex : 0;

    return Scaffold(
      extendBody: true,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(64),
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 6),
            child: Row(
              children: [
                TalaBrandLogo(
                  size: 40,
                  animated: true,
                  glow: true,
                  onTap: () => setState(() => _tabIndex = 0),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'TALA',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.6,
                          color: isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent,
                          shadows: talaEngravedShadows(isDark, isGold: true),
                        ),
                      ),
                      const SizedBox(height: 2),
                      GestureDetector(
                        onTap: () => showServerConnectionSheet(context, c),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              width: 7,
                              height: 7,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: c.sseConnected
                                    ? TalaColors.success
                                    : (c.isDiscoveringServer ? TalaColors.goldPrimary : TalaColors.warning),
                                boxShadow: [
                                  BoxShadow(
                                    color: (c.sseConnected
                                            ? TalaColors.success
                                            : (c.isDiscoveringServer ? TalaColors.goldPrimary : TalaColors.warning))
                                        .withOpacity(0.6),
                                    blurRadius: 6,
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 5),
                            Flexible(
                              child: Text(
                                c.isDiscoveringServer
                                    ? (ar ? 'جاري البحث عن السيرفر...' : 'Finding server...')
                                    : c.sseConnected
                                        ? (ar ? 'متصل لحظياً' : 'Live Sync')
                                        : (ar ? 'إعادة الاتصال • إعداد' : 'Reconnecting • Setup'),
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w600,
                                  color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),

                // 3D Sculpted Glass Action Pills
                Stack(
                  clipBehavior: Clip.none,
                  children: [
                    _GlassActionIcon(
                      icon: Icons.chat_bubble_outline_rounded,
                      tooltip: ar ? 'دردشة الفريق' : 'Team Chat',
                      onTap: () {
                        Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => ChatScreen(controller: c)),
                        );
                      },
                    ),
                    if (c.chatUnreadCount > 0)
                      Positioned(
                        top: -3,
                        right: -3,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                          decoration: BoxDecoration(
                            color: TalaColors.goldPrimary,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            '${c.chatUnreadCount}',
                            style: const TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFF14110B),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(width: 8),
                _GlassActionPill(
                  label: ar ? 'EN' : 'عربي',
                  onTap: () => c.setLanguage(!ar),
                ),
                const SizedBox(width: 8),
                _GlassActionIcon(
                  icon: isDark ? Icons.light_mode_rounded : Icons.dark_mode_rounded,
                  tooltip: ar ? 'تبديل المظهر' : 'Toggle Theme',
                  onTap: c.toggleTheme,
                ),
                const SizedBox(width: 8),
                _GlassActionIcon(
                  icon: Icons.logout_rounded,
                  tooltip: ar ? 'تسجيل الخروج' : 'Sign Out',
                  isDanger: true,
                  onTap: c.logout,
                ),
              ],
            ),
          ),
        ),
      ),
      body: IndexedStack(index: safeIndex, children: pages),
      bottomNavigationBar: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 18),
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(26),
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: isDark
                  ? const [Color(0x52F3DDA4), Color(0x1FD8B474), Color(0x14FFFFFF)]
                  : const [Color(0xFFFFFFFF), Color(0x55C7A972), Color(0x289A7228)],
            ),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(isDark ? 0.58 : 0.14),
                blurRadius: 28,
                offset: const Offset(0, 12),
              ),
            ],
          ),
          padding: const EdgeInsets.all(1.2),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(24.8),
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
              child: Container(
                height: 68,
                padding: const EdgeInsets.symmetric(horizontal: 8),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: isDark
                        ? const [Color(0xEB1B1B22), Color(0xF5111116)]
                        : const [Color(0xF7FFFFFF), Color(0xF2F7F2E8)],
                  ),
                  borderRadius: BorderRadius.circular(24.8),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    _NavItem(
                      icon: Icons.dashboard_rounded,
                      label: ar ? 'الرئيسية' : 'Home',
                      active: _tabIndex == 0,
                      onTap: () => setState(() => _tabIndex = 0),
                    ),
                    _NavItem(
                      icon: Icons.receipt_long_rounded,
                      label: ar ? 'المبيعات' : 'Sales',
                      active: _tabIndex == 1,
                      onTap: () => setState(() => _tabIndex = 1),
                    ),
                    _NavItem(
                      icon: Icons.inventory_2_rounded,
                      label: ar ? 'المخزون' : 'Stock',
                      active: _tabIndex == 2,
                      onTap: () => setState(() => _tabIndex = 2),
                    ),
                    _NavItem(
                      icon: Icons.bar_chart_rounded,
                      label: ar ? 'التقارير' : 'Reports',
                      active: safeIndex == 3,
                      badgeCount: c.unreadEventsCount,
                      onTap: () {
                        c.markEventsRead();
                        setState(() => _tabIndex = 3);
                      },
                    ),
                    if (c.isOwner)
                      _NavItem(
                        icon: Icons.group_rounded,
                        label: ar ? 'الفريق' : 'Team',
                        active: safeIndex == 4,
                        onTap: () => setState(() => _tabIndex = 4),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _GlassActionPill extends StatelessWidget {
  final String label;
  final VoidCallback onTap;

  const _GlassActionPill({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      height: 36,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(13),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: isDark
              ? const [Color(0xD9F3DDA4), Color(0x5CD8B474), Color(0x1C7D5C21), Color(0x47D8B474)]
              : const [Color(0xFFFFFFFF), Color(0x88C79D4D), Color(0x448F6422)],
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.55 : 0.10),
            blurRadius: 12,
            offset: const Offset(0, 5),
          ),
          if (isDark)
            const BoxShadow(
              color: Color(0x24D8B474),
              blurRadius: 12,
              offset: Offset(0, 2),
            ),
        ],
      ),
      padding: const EdgeInsets.all(1.15),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(11.85),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(11.85),
            onTap: onTap,
            child: Stack(
              alignment: Alignment.center,
              children: [
                Container(
                  height: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 13),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: isDark
                          ? const [Color(0xFF2B261D), Color(0xFF191713), Color(0xFF11100E)]
                          : const [Color(0xFFFFFDF8), Color(0xFFF4EAD6)],
                    ),
                  ),
                  child: Center(
                    child: Text(
                      label,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.3,
                        color: isDark ? const Color(0xFFFFF3D1) : const Color(0xFF1C150A),
                        shadows: talaEngravedShadows(isDark, isGold: true),
                      ),
                    ),
                  ),
                ),
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  height: 16,
                  child: IgnorePointer(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [
                            Colors.white.withOpacity(isDark ? 0.16 : 0.78),
                            Colors.white.withOpacity(0.0),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _GlassActionIcon extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final bool isDanger;
  final VoidCallback onTap;

  const _GlassActionIcon({
    required this.icon,
    required this.tooltip,
    this.isDanger = false,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final fgColor = isDanger
        ? (isDark ? const Color(0xFFFF8A8A) : const Color(0xFFC93838))
        : (isDark ? const Color(0xFFFFF3D1) : const Color(0xFF1C150A));

    final rimGradient = isDanger
        ? LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: isDark
                ? const [Color(0xAAFF8A8A), Color(0x44E05A5A), Color(0x1A6B1B1B)]
                : const [Color(0xFFFFFFFF), Color(0x77E05A5A), Color(0x33A82424)],
          )
        : LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: isDark
                ? const [Color(0x99F3DDA4), Color(0x38D8B474), Color(0x14FFFFFF)]
                : const [Color(0xFFFFFFFF), Color(0x66C79D4D), Color(0x288F6422)],
          );

    final fillGradient = isDanger
        ? LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: isDark
                ? const [Color(0xFF2D191B), Color(0xFF1A1113), Color(0xFF120C0D)]
                : const [Color(0xFFFFF6F6), Color(0xFFFCE4E4)],
          )
        : LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: isDark
                ? const [Color(0xFF26242C), Color(0xFF17161C), Color(0xFF101014)]
                : const [Color(0xFFFFFDF8), Color(0xFFF2EAE0)],
          );

    return Tooltip(
      message: tooltip,
      child: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(13),
          gradient: rimGradient,
          boxShadow: [
            BoxShadow(
              color: isDanger
                  ? TalaColors.danger.withOpacity(isDark ? 0.24 : 0.14)
                  : Colors.black.withOpacity(isDark ? 0.55 : 0.10),
              blurRadius: 12,
              offset: const Offset(0, 5),
            ),
          ],
        ),
        padding: const EdgeInsets.all(1.15),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(11.85),
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              borderRadius: BorderRadius.circular(11.85),
              onTap: onTap,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  Container(
                    width: double.infinity,
                    height: double.infinity,
                    decoration: BoxDecoration(gradient: fillGradient),
                    child: Icon(icon, size: 17.5, color: fgColor),
                  ),
                  Positioned(
                    top: 0,
                    left: 0,
                    right: 0,
                    height: 16,
                    child: IgnorePointer(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: [
                              Colors.white.withOpacity(isDark ? 0.15 : 0.78),
                              Colors.white.withOpacity(0.0),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final int badgeCount;
  final VoidCallback onTap;

  const _NavItem({
    required this.icon,
    required this.label,
    required this.active,
    this.badgeCount = 0,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final activeColor = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;
    final inactiveColor = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 8),
        decoration: BoxDecoration(
          gradient: active
              ? LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    activeColor.withOpacity(isDark ? 0.24 : 0.18),
                    activeColor.withOpacity(isDark ? 0.10 : 0.07),
                  ],
                )
              : null,
          borderRadius: BorderRadius.circular(16),
          border: active
              ? Border.all(color: activeColor.withOpacity(0.36), width: 1)
              : Border.all(color: Colors.transparent, width: 1),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Icon(icon, size: 21, color: active ? activeColor : inactiveColor),
                if (badgeCount > 0)
                  Positioned(
                    top: -4,
                    right: -6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                      decoration: BoxDecoration(
                        color: TalaColors.danger,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        badgeCount > 9 ? '9+' : '$badgeCount',
                        style: const TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: active ? FontWeight.w800 : FontWeight.w500,
                color: active ? activeColor : inactiveColor,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
