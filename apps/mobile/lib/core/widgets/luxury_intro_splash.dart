import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../theme/tala_theme.dart';
import 'tala_brand_logo.dart';

enum TalaIntroMode { opening, loginUnlock }

class _GoldMoteSpec {
  final double leftFrac;
  final double topFrac;
  final double size;
  final double dx;
  final double dy;
  final double delayFrac;

  const _GoldMoteSpec(this.leftFrac, this.topFrac, this.size, this.dx, this.dy, this.delayFrac);
}

const _goldMotes = <_GoldMoteSpec>[
  _GoldMoteSpec(0.34, 0.38, 4, -24, -72, 0.10),
  _GoldMoteSpec(0.66, 0.62, 5, 26, -84, 0.16),
  _GoldMoteSpec(0.62, 0.34, 3, 18, -64, 0.22),
  _GoldMoteSpec(0.38, 0.66, 4, -20, -76, 0.14),
  _GoldMoteSpec(0.26, 0.48, 3, -34, -58, 0.25),
  _GoldMoteSpec(0.74, 0.46, 3, 32, -60, 0.23),
  _GoldMoteSpec(0.49, 0.26, 4, 4, -78, 0.19),
  _GoldMoteSpec(0.52, 0.72, 4, -6, -88, 0.08),
];

/// Exact 1:1 Flutter port of Web App's `LuxuryIntroSplash` (opening & login-unlock).
class LuxuryIntroSplash extends StatefulWidget {
  final TalaIntroMode mode;
  final bool isArabic;
  final String? userName;
  final VoidCallback onComplete;

  const LuxuryIntroSplash({
    super.key,
    required this.mode,
    required this.isArabic,
    this.userName,
    required this.onComplete,
  });

  @override
  State<LuxuryIntroSplash> createState() => _LuxuryIntroSplashState();
}

class _LuxuryIntroSplashState extends State<LuxuryIntroSplash> with TickerProviderStateMixin {
  late final AnimationController _mainCtrl;
  late final AnimationController _spinCtrl;
  late final AnimationController _exitCtrl;
  Timer? _autoExitTimer;
  bool _exiting = false;

  int get _visibleMs => widget.mode == TalaIntroMode.loginUnlock ? 1650 : 2150;

  @override
  void initState() {
    super.initState();
    _mainCtrl = AnimationController(
      vsync: this,
      duration: Duration(milliseconds: _visibleMs),
    )..forward();

    _spinCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 3600),
    )..repeat();

    _exitCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 520),
    );

    _autoExitTimer = Timer(Duration(milliseconds: _visibleMs), _triggerExit);
  }

  void _triggerExit() {
    if (_exiting || !mounted) return;
    _exiting = true;
    _autoExitTimer?.cancel();
    _exitCtrl.forward().whenComplete(() {
      if (mounted) widget.onComplete();
    });
  }

  @override
  void dispose() {
    _autoExitTimer?.cancel();
    _mainCtrl.dispose();
    _spinCtrl.dispose();
    _exitCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ar = widget.isArabic;
    final isUnlock = widget.mode == TalaIntroMode.loginUnlock;

    return AnimatedBuilder(
      animation: Listenable.merge([_mainCtrl, _spinCtrl, _exitCtrl]),
      builder: (context, _) {
        final exitFade = 1.0 - Curves.easeInOutCubic.transform(_exitCtrl.value);
        final exitScale = 1.0 + (_exitCtrl.value * 0.04);
        final crestEnter = Curves.easeOutBack.transform((_mainCtrl.value / 0.36).clamp(0.0, 1.0));
        final textFade = Curves.easeOut.transform(((_mainCtrl.value - 0.18) / 0.28).clamp(0.0, 1.0));
        final shockProgress = Curves.easeOutCubic.transform((_mainCtrl.value / 0.65).clamp(0.0, 1.0));
        final shock2Progress =
            Curves.easeOutCubic.transform(((_mainCtrl.value - 0.14) / 0.65).clamp(0.0, 1.0));

        return IgnorePointer(
          ignoring: _exiting,
          child: Opacity(
            opacity: exitFade.clamp(0.0, 1.0),
            child: Transform.scale(
              scale: exitScale,
              child: Material(
                color: const Color(0xFF060609),
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    // Ambient radial gold caustic glow
                    DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: RadialGradient(
                          center: const Alignment(0, -0.08),
                          radius: 0.95,
                          colors: [
                            TalaColors.goldPrimary.withOpacity(0.18 * crestEnter.clamp(0.0, 1.0)),
                            const Color(0xFF0C0B0F),
                            const Color(0xFF060609),
                          ],
                          stops: const [0.0, 0.45, 1.0],
                        ),
                      ),
                    ),

                    // Floating golden dust motes
                    LayoutBuilder(
                      builder: (_, constraints) => Stack(
                        children: _goldMotes.map((m) {
                          final localT =
                              ((_mainCtrl.value - m.delayFrac) / (1.0 - m.delayFrac)).clamp(0.0, 1.0);
                          final opacity = localT < 0.2
                              ? localT / 0.2
                              : (localT > 0.75 ? (1.0 - localT) / 0.25 : 0.85);
                          return Positioned(
                            left: constraints.maxWidth * m.leftFrac + (m.dx * localT),
                            top: constraints.maxHeight * m.topFrac + (m.dy * localT),
                            child: Opacity(
                              opacity: (opacity * 0.85).clamp(0.0, 1.0),
                              child: Container(
                                width: m.size,
                                height: m.size,
                                decoration: const BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: Color(0xFFFBE38E),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Color(0xAAD4AF70),
                                      blurRadius: 8,
                                      spreadRadius: 1,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ),

                    // Main Center Stage
                    Center(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 28),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            // Crest + Shockwaves + Spinning Golden Arc
                            SizedBox(
                              width: 196,
                              height: 196,
                              child: Stack(
                                alignment: Alignment.center,
                                children: [
                                  // Primary Shockwave
                                  Opacity(
                                    opacity: (1.0 - shockProgress).clamp(0.0, 1.0) * 0.65,
                                    child: Container(
                                      width: 112 + (shockProgress * 92),
                                      height: 112 + (shockProgress * 92),
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        border: Border.all(
                                          color: TalaColors.goldPrimary,
                                          width: 1.5,
                                        ),
                                      ),
                                    ),
                                  ),

                                  // Secondary Shockwave on Login Unlock
                                  if (isUnlock)
                                    Opacity(
                                      opacity: (1.0 - shock2Progress).clamp(0.0, 1.0) * 0.5,
                                      child: Container(
                                        width: 112 + (shock2Progress * 108),
                                        height: 112 + (shock2Progress * 108),
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          border: Border.all(
                                            color: const Color(0xFFFBE38E),
                                            width: 1.2,
                                          ),
                                        ),
                                      ),
                                    ),

                                  // Spinning Golden Sweep Arc
                                  Transform.rotate(
                                    angle: _spinCtrl.value * 2 * math.pi,
                                    child: CustomPaint(
                                      size: const Size(156, 156),
                                      painter: _GoldenArcPainter(),
                                    ),
                                  ),

                                  // Exact Web App Medallion Logo with specular sweep
                                  Transform.scale(
                                    scale: 0.72 + (0.28 * crestEnter),
                                    child: const TalaBrandLogo(
                                      size: 118,
                                      animated: true,
                                      glow: true,
                                      showHeroAura: true,
                                    ),
                                  ),
                                ],
                              ),
                            ),

                            const SizedBox(height: 18),

                            // Expanding Gold Divider
                            Container(
                              width: 96 * textFade,
                              height: 1.5,
                              decoration: const BoxDecoration(
                                gradient: LinearGradient(
                                  colors: [
                                    Colors.transparent,
                                    TalaColors.goldPrimary,
                                    Colors.transparent,
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(height: 16),

                            // Badge + Headline + Subtitle
                            Opacity(
                              opacity: textFade,
                              child: Column(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                                    decoration: BoxDecoration(
                                      color: TalaColors.goldPrimary.withOpacity(0.12),
                                      borderRadius: BorderRadius.circular(999),
                                      border: Border.all(
                                        color: TalaColors.goldPrimary.withOpacity(0.35),
                                      ),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          isUnlock ? Icons.verified_user_outlined : Icons.auto_awesome,
                                          size: 13,
                                          color: TalaColors.goldPrimary,
                                        ),
                                        const SizedBox(width: 6),
                                        Text(
                                          isUnlock
                                              ? (ar ? 'تم توثيق الدخول بنجاح' : 'Session Authenticated')
                                              : (ar ? 'إصدار التجزئة الفاخرة' : 'HAUTE RETAIL SUITE'),
                                          style: const TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                            color: TalaColors.goldPrimary,
                                            letterSpacing: 0.6,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Text(
                                    isUnlock
                                        ? (ar
                                            ? 'مرحباً بك${widget.userName != null && widget.userName!.isNotEmpty ? '، ${widget.userName}' : ''}'
                                            : 'Welcome back${widget.userName != null && widget.userName!.isNotEmpty ? ', ${widget.userName}' : ''}')
                                        : 'TALA',
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: isUnlock ? 22 : 28,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: isUnlock ? 0 : 4.0,
                                      color: const Color(0xFFF7F4EC),
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    isUnlock
                                        ? (ar
                                            ? 'جاري تهيئة مساحة عمل تلا التنفيذية...'
                                            : 'Opening TALA executive workspace...')
                                        : (ar ? 'تلا للإكسسوارات الفاخرة' : 'TALA Luxury Accessories'),
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      color: Color(0xFF9C9890),
                                    ),
                                  ),
                                  const SizedBox(height: 22),

                                  // Smooth Gold Progress Bar
                                  Container(
                                    width: 168,
                                    height: 3,
                                    decoration: BoxDecoration(
                                      color: Colors.white.withOpacity(0.08),
                                      borderRadius: BorderRadius.circular(999),
                                    ),
                                    alignment: AlignmentDirectional.centerStart,
                                    child: FractionallySizedBox(
                                      widthFactor: _mainCtrl.value.clamp(0.0, 1.0),
                                      child: Container(
                                        decoration: BoxDecoration(
                                          gradient: const LinearGradient(
                                            colors: [TalaColors.goldDeep, Color(0xFFFBE38E)],
                                          ),
                                          borderRadius: BorderRadius.circular(999),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),

                    // Skip button (bottom corner, matching Web App)
                    Positioned(
                      bottom: 34,
                      left: 0,
                      right: 0,
                      child: Center(
                        child: TextButton(
                          onPressed: _triggerExit,
                          child: Text(
                            ar ? 'تخطي ↵' : 'Skip ↵',
                            style: TextStyle(
                              fontSize: 12.5,
                              color: Colors.white.withOpacity(0.55),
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
      },
    );
  }
}

class _GoldenArcPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final paint = Paint()
      ..shader = const SweepGradient(
        colors: [
          Colors.transparent,
          Color(0x00D4AF70),
          Color(0xCCFBE38E),
          Color(0xFFD4AF70),
        ],
        stops: [0.0, 0.55, 0.88, 1.0],
      ).createShader(rect)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0
      ..strokeCap = StrokeCap.round;

    canvas.drawArc(
      rect.deflate(2),
      0,
      math.pi * 1.4,
      false,
      paint,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
