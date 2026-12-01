import 'dart:ui';
import 'package:flutter/material.dart';
import '../../core/state/app_controller.dart';
import '../../core/theme/tala_theme.dart';
import '../../core/widgets/server_connection_sheet.dart';
import '../../core/widgets/tala_brand_logo.dart';

class LoginScreen extends StatefulWidget {
  final AppController controller;
  const LoginScreen({super.key, required this.controller});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  late final TextEditingController _urlCtrl;
  final _emailCtrl = TextEditingController(text: 'owner@tala.store');
  final _passwordCtrl = TextEditingController();
  bool _obscure = true;
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _urlCtrl = TextEditingController(text: widget.controller.serverUrl);
  }

  @override
  void dispose() {
    _urlCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    if (_submitting) return;
    setState(() {
      _submitting = true;
      _error = null;
    });

    final err = await widget.controller.login(
      url: _urlCtrl.text,
      email: _emailCtrl.text,
      password: _passwordCtrl.text,
    );

    if (mounted) {
      _urlCtrl.text = widget.controller.serverUrl;
      setState(() {
        _submitting = false;
        _error = err;
      });
    }
  }

  void _openServerSheet() {
    showServerConnectionSheet(
      context,
      widget.controller,
      onSaved: (newUrl) {
        _urlCtrl.text = newUrl;
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;

    return Scaffold(
      body: Container(
        width: double.infinity,
        height: double.infinity,
        decoration: BoxDecoration(
          gradient: RadialGradient(
            center: const Alignment(0, -0.68),
            radius: 1.15,
            colors: isDark
                ? [const Color(0xFF231C11), const Color(0xFF0E0D11), TalaColors.darkCanvas]
                : [const Color(0xFFF3E7D2), const Color(0xFFFAF6EF), TalaColors.lightCanvas],
            stops: const [0.0, 0.45, 1.0],
          ),
        ),
        child: SafeArea(
          child: LayoutBuilder(
            builder: (context, constraints) {
              return SingleChildScrollView(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    minHeight: constraints.maxHeight,
                    maxWidth: 420,
                  ),
                  child: IntrinsicHeight(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Pinned Luxury Top Utility Bar (Language + Theme + Discreet Server Settings)
                        Padding(
                          padding: const EdgeInsets.only(top: 10),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              _TopGlassIconBtn(
                                icon: Icons.tune_rounded,
                                tooltip: ar ? 'إعداد السيرفر' : 'Server URL',
                                onTap: _openServerSheet,
                              ),
                              Row(
                                children: [
                                  _TopGlassPill(
                                    label: ar ? 'EN' : 'عربي',
                                    onTap: () => c.setLanguage(!ar),
                                  ),
                                  const SizedBox(width: 8),
                                  _TopGlassIconBtn(
                                    icon: isDark
                                        ? Icons.light_mode_rounded
                                        : Icons.dark_mode_rounded,
                                    tooltip: ar ? 'تبديل المظهر' : 'Toggle Theme',
                                    onTap: c.toggleTheme,
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),

                        const SizedBox(height: 18),

                        // Large Elevated Hero Logo (Zero Arabic clutter beneath it)
                        const Center(
                          child: TalaBrandLogo(
                            size: 138,
                            animated: true,
                            glow: true,
                            showHeroAura: true,
                          ),
                        ),

                        const SizedBox(height: 28),

                        // Ultra-Clean Luxury Glass Login Card
                        TalaGlassCard(
                          goldAccent: true,
                          radius: 26,
                          padding: const EdgeInsets.fromLTRB(22, 24, 22, 24),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              if (_error != null) ...[
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                                  decoration: BoxDecoration(
                                    color: TalaColors.danger.withOpacity(0.12),
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(
                                      color: TalaColors.danger.withOpacity(0.38),
                                    ),
                                  ),
                                  child: Text(
                                    _error!,
                                    style: const TextStyle(
                                      color: TalaColors.danger,
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 16),
                              ],

                              // Email Field (Clean stacked label — no awkward border overlap)
                              Text(
                                ar ? 'البريد الإلكتروني' : 'Email Address',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: muted,
                                ),
                              ),
                              const SizedBox(height: 8),
                              TextField(
                                controller: _emailCtrl,
                                keyboardType: TextInputType.emailAddress,
                                textDirection: TextDirection.ltr,
                                textAlign: ar ? TextAlign.right : TextAlign.left,
                                style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
                                decoration: InputDecoration(
                                  hintText: 'owner@tala.store',
                                  hintStyle: TextStyle(color: muted.withOpacity(0.5)),
                                  filled: true,
                                  fillColor: isDark
                                      ? const Color(0xCC121218)
                                      : const Color(0xFFF7F3EC),
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 15,
                                  ),
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(16),
                                    borderSide: BorderSide(
                                      color: isDark
                                          ? Colors.white.withOpacity(0.08)
                                          : TalaColors.lightBorder,
                                    ),
                                  ),
                                  enabledBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(16),
                                    borderSide: BorderSide(
                                      color: isDark
                                          ? Colors.white.withOpacity(0.08)
                                          : TalaColors.lightBorder,
                                    ),
                                  ),
                                  focusedBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(16),
                                    borderSide: BorderSide(color: gold, width: 1.4),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 18),

                              // Password Field
                              Text(
                                ar ? 'كلمة المرور' : 'Password',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: muted,
                                ),
                              ),
                              const SizedBox(height: 8),
                              TextField(
                                controller: _passwordCtrl,
                                obscureText: _obscure,
                                onSubmitted: (_) => _handleLogin(),
                                style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
                                decoration: InputDecoration(
                                  hintText: '••••••••',
                                  hintStyle: TextStyle(color: muted.withOpacity(0.5)),
                                  filled: true,
                                  fillColor: isDark
                                      ? const Color(0xCC121218)
                                      : const Color(0xFFF7F3EC),
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 15,
                                  ),
                                  suffixIcon: IconButton(
                                    icon: Icon(
                                      _obscure
                                          ? Icons.visibility_off_outlined
                                          : Icons.visibility_outlined,
                                      size: 20,
                                      color: muted,
                                    ),
                                    onPressed: () => setState(() => _obscure = !_obscure),
                                  ),
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(16),
                                    borderSide: BorderSide(
                                      color: isDark
                                          ? Colors.white.withOpacity(0.08)
                                          : TalaColors.lightBorder,
                                    ),
                                  ),
                                  enabledBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(16),
                                    borderSide: BorderSide(
                                      color: isDark
                                          ? Colors.white.withOpacity(0.08)
                                          : TalaColors.lightBorder,
                                    ),
                                  ),
                                  focusedBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(16),
                                    borderSide: BorderSide(color: gold, width: 1.4),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 24),

                              // Lustrous Champagne-Gold Primary CTA Button
                              Container(
                                height: 54,
                                decoration: BoxDecoration(
                                  gradient: const LinearGradient(
                                    begin: Alignment.topLeft,
                                    end: Alignment.bottomRight,
                                    colors: [
                                      Color(0xFFE7CA8D),
                                      Color(0xFFD4AF67),
                                      Color(0xFFB68B40),
                                    ],
                                  ),
                                  borderRadius: BorderRadius.circular(16),
                                  boxShadow: [
                                    BoxShadow(
                                      color: TalaColors.goldPrimary.withOpacity(isDark ? 0.30 : 0.36),
                                      blurRadius: 20,
                                      offset: const Offset(0, 8),
                                    ),
                                  ],
                                ),
                                child: Material(
                                  color: Colors.transparent,
                                  child: InkWell(
                                    borderRadius: BorderRadius.circular(16),
                                    onTap: _submitting ? null : _handleLogin,
                                    child: Center(
                                      child: _submitting
                                          ? const SizedBox(
                                              width: 22,
                                              height: 22,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2.3,
                                                color: Color(0xFF14110B),
                                              ),
                                            )
                                          : Text(
                                              ar ? 'تسجيل الدخول' : 'Sign In',
                                              style: const TextStyle(
                                                fontSize: 16,
                                                fontWeight: FontWeight.w800,
                                                color: Color(0xFF14110B),
                                                letterSpacing: 0.3,
                                              ),
                                            ),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),

                        const Spacer(),

                        // Subtle Luxury Footer Whisper
                        Padding(
                          padding: const EdgeInsets.only(top: 22, bottom: 18),
                          child: Text(
                            'TALA ERP',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 3.2,
                              color: muted.withOpacity(0.55),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _TopGlassPill extends StatelessWidget {
  final String label;
  final VoidCallback onTap;

  const _TopGlassPill({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return ClipRRect(
      borderRadius: BorderRadius.circular(999),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
        child: Material(
          color: isDark ? Colors.white.withOpacity(0.06) : Colors.white.withOpacity(0.75),
          child: InkWell(
            onTap: onTap,
            child: Container(
              height: 36,
              padding: const EdgeInsets.symmetric(horizontal: 14),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(999),
                border: Border.all(
                  color: isDark ? TalaColors.darkBorder : TalaColors.lightBorder,
                ),
              ),
              alignment: Alignment.center,
              child: Text(
                label,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color: isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _TopGlassIconBtn extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;

  const _TopGlassIconBtn({
    required this.icon,
    required this.tooltip,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Tooltip(
      message: tooltip,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(999),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
          child: Material(
            color: isDark ? Colors.white.withOpacity(0.06) : Colors.white.withOpacity(0.75),
            child: InkWell(
              onTap: onTap,
              child: Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: isDark ? TalaColors.darkBorder : TalaColors.lightBorder,
                  ),
                ),
                alignment: Alignment.center,
                child: Icon(
                  icon,
                  size: 18,
                  color: isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
