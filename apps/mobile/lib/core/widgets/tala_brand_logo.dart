import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Exact 1:1 Flutter port of Web App's `TalaLogo` medallion + specular sheen + hero aura & orbit.
class TalaBrandLogo extends StatefulWidget {
  final double size;
  final bool animated;
  final bool glow;
  final bool showHeroAura;
  final VoidCallback? onTap;

  const TalaBrandLogo({
    super.key,
    this.size = 40,
    this.animated = false,
    this.glow = false,
    this.showHeroAura = false,
    this.onTap,
  });

  @override
  State<TalaBrandLogo> createState() => _TalaBrandLogoState();
}

class _TalaBrandLogoState extends State<TalaBrandLogo> with TickerProviderStateMixin {
  late final AnimationController _sheenCtrl;
  late final AnimationController _auraCtrl;
  late final AnimationController _orbitCtrl;

  @override
  void initState() {
    super.initState();
    _sheenCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 3800),
    );
    _auraCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 4200),
    );
    _orbitCtrl = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 22),
    );

    if (widget.animated) {
      _sheenCtrl.repeat();
    }
    if (widget.showHeroAura) {
      _auraCtrl.repeat(reverse: true);
      _orbitCtrl.repeat();
    }
  }

  @override
  void dispose() {
    _sheenCtrl.dispose();
    _auraCtrl.dispose();
    _orbitCtrl.dispose();
    super.dispose();
  }

  void _handleTap() {
    if (!widget.animated) {
      _sheenCtrl.forward(from: 0.55);
    }
    widget.onTap?.call();
  }

  @override
  Widget build(BuildContext context) {
    final isLight = Theme.of(context).brightness == Brightness.light;
    final asset = isLight ? 'assets/brand/tala-logo-light.png' : 'assets/brand/tala-logo-badge.png';

    final bezelGradient = isLight
        ? const LinearGradient(
            begin: Alignment(-0.7, -0.8),
            end: Alignment(0.8, 0.9),
            colors: [Color(0xFFFBF0CD), Color(0xFFC79646), Color(0xFF8F6422)],
          )
        : const LinearGradient(
            begin: Alignment(-0.7, -0.8),
            end: Alignment(0.8, 0.9),
            colors: [Color(0xB8FBE38E), Color(0x40B58B4B), Color(0xADD4AF70)],
          );

    final shadows = isLight
        ? (widget.glow
            ? [
                const BoxShadow(color: Color(0x3D9C7231), blurRadius: 18, offset: Offset(0, 6)),
                const BoxShadow(color: Color(0x12141518), blurRadius: 6, offset: Offset(0, 2)),
              ]
            : [
                const BoxShadow(color: Color(0x339C7231), blurRadius: 12, offset: Offset(0, 4)),
              ])
        : (widget.glow
            ? [
                const BoxShadow(color: Color(0x9E000000), blurRadius: 34, offset: Offset(0, 12)),
                const BoxShadow(color: Color(0x42D4AF70), blurRadius: 28, spreadRadius: 1),
              ]
            : [
                const BoxShadow(color: Color(0x73000000), blurRadius: 18, offset: Offset(0, 6)),
              ]);

    final medallion = GestureDetector(
      onTap: widget.onTap != null || widget.animated ? _handleTap : null,
      child: Container(
        width: widget.size,
        height: widget.size,
        padding: const EdgeInsets.all(2.2),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: bezelGradient,
          boxShadow: shadows,
        ),
        child: ClipOval(
          child: Stack(
            fit: StackFit.expand,
            children: [
              // Inner surface (Obsidian in Dark Mode, Pearl Ivory radial in Light Mode)
              DecoratedBox(
                decoration: BoxDecoration(
                  color: isLight ? null : const Color(0xFF07080B),
                  gradient: isLight
                      ? const RadialGradient(
                          center: Alignment(-0.36, -0.44),
                          radius: 0.95,
                          colors: [Color(0xFFFFFFFF), Color(0xFFFAF4E6), Color(0xFFECE0C6)],
                        )
                      : null,
                ),
                child: Padding(
                  padding: EdgeInsets.all(isLight ? widget.size * 0.07 : 0),
                  child: Image.asset(
                    asset,
                    fit: isLight ? BoxFit.contain : BoxFit.cover,
                  ),
                ),
              ),

              // Periodic diagonal luxury specular sheen sweep (matching talaSpecSweep 3.8s)
              AnimatedBuilder(
                animation: _sheenCtrl,
                builder: (_, __) {
                  final t = _sheenCtrl.value;
                  if (t < 0.55) return const SizedBox.shrink();
                  final progress = ((t - 0.55) / 0.45).clamp(0.0, 1.0);
                  final dx = -1.4 + progress * 2.8;
                  final opacity = progress < 0.15
                      ? progress / 0.15
                      : (progress > 0.85 ? (1.0 - progress) / 0.15 : 0.9);

                  return IgnorePointer(
                    child: Opacity(
                      opacity: opacity.clamp(0.0, 1.0),
                      child: FractionalTranslation(
                        translation: Offset(dx, 0),
                        child: Transform.rotate(
                          angle: 0.21,
                          child: Container(
                            decoration: const BoxDecoration(
                              gradient: LinearGradient(
                                colors: [
                                  Colors.transparent,
                                  Color(0x14FFF4C8),
                                  Color(0x6BFFF8DC),
                                  Color(0x14FFF4C8),
                                  Colors.transparent,
                                ],
                                stops: [0.0, 0.35, 0.50, 0.65, 1.0],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );

    if (!widget.showHeroAura) return medallion;

    return SizedBox(
      width: widget.size + 36,
      height: widget.size + 36,
      child: Stack(
        alignment: Alignment.center,
        children: [
          // Breathing radial gold halo (talaBreatheAura 4.2s)
          AnimatedBuilder(
            animation: _auraCtrl,
            builder: (_, __) {
              final scale = 0.94 + (_auraCtrl.value * 0.12);
              final opacity = 0.65 + (_auraCtrl.value * 0.35);
              return Transform.scale(
                scale: scale,
                child: Opacity(
                  opacity: opacity,
                  child: Container(
                    width: widget.size + 32,
                    height: widget.size + 32,
                    decoration: const BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: RadialGradient(
                        colors: [
                          Color(0x47D4AF70),
                          Color(0x17B58B4B),
                          Colors.transparent,
                        ],
                        stops: [0.0, 0.55, 0.78],
                      ),
                    ),
                  ),
                ),
              );
            },
          ),

          // Rotating dashed gold orbit ring (talaOrbitSlow 22s)
          AnimatedBuilder(
            animation: _orbitCtrl,
            builder: (_, __) => Transform.rotate(
              angle: _orbitCtrl.value * 2 * math.pi,
              child: CustomPaint(
                size: Size(widget.size + 18, widget.size + 18),
                painter: _DashedGoldRingPainter(
                  color: const Color(0x52D4AF70),
                  strokeWidth: 1.1,
                ),
              ),
            ),
          ),

          medallion,
        ],
      ),
    );
  }
}

class _DashedGoldRingPainter extends CustomPainter {
  final Color color;
  final double strokeWidth;

  _DashedGoldRingPainter({required this.color, required this.strokeWidth});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = strokeWidth
      ..style = PaintingStyle.stroke;

    final center = Offset(size.width / 2, size.height / 2);
    final radius = (size.shortestSide - strokeWidth) / 2;
    const dashCount = 36;
    const step = (2 * math.pi) / dashCount;
    for (int i = 0; i < dashCount; i++) {
      final start = i * step;
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: radius),
        start,
        step * 0.48,
        false,
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _DashedGoldRingPainter oldDelegate) =>
      oldDelegate.color != color || oldDelegate.strokeWidth != strokeWidth;
}
