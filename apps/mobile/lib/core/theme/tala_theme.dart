import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class TalaColors {
  // Brand Champagne Gold
  static const goldHighlight = Color(0xFFF3DDA4);
  static const goldPrimary = Color(0xFFD8B474);
  static const goldDeep = Color(0xFFB68B40);
  static const goldDarkShadow = Color(0xFF7D5C21);
  static const goldLightAccent = Color(0xFF9A7228);

  // Obsidian Noir (Dark Mode)
  static const darkCanvas = Color(0xFF08080B);
  static const darkSurface = Color(0xFF131318);
  static const darkSurfaceElevated = Color(0xFF1B1B22);
  static const darkBorder = Color(0x2ED8B474);
  static const darkTextPrimary = Color(0xFFF7F5F0);
  static const darkTextMuted = Color(0xFF9C9890);

  // Warm Ivory (Light Mode)
  static const lightCanvas = Color(0xFFF7F3EC);
  static const lightSurface = Color(0xFFFFFFFF);
  static const lightSurfaceElevated = Color(0xFFF1EAE0);
  static const lightBorder = Color(0x38B68B40);
  static const lightTextPrimary = Color(0xFF171614);
  static const lightTextMuted = Color(0xFF6E685E);

  // Semantic Status
  static const success = Color(0xFF2ECC8F);
  static const warning = Color(0xFFE5A43B);
  static const danger = Color(0xFFE05A5A);
}

/// Crisp engraved / debossed inner-depth text shadow that preserves 100% legibility.
List<Shadow> talaEngravedShadows(bool isDark, {bool isGold = false}) {
  if (isDark) {
    return [
      // Deep inner-top recess shadow
      const Shadow(
        offset: Offset(0, -1.2),
        blurRadius: 1.6,
        color: Color(0xE6000000),
      ),
      // Crisp bottom rim catch-light
      Shadow(
        offset: const Offset(0, 1.0),
        blurRadius: 0.8,
        color: isGold ? const Color(0x3DFBE38E) : const Color(0x28FFFFFF),
      ),
    ];
  }
  return [
    // Subtle top inner recess shadow on ivory surface
    const Shadow(
      offset: Offset(0, -0.8),
      blurRadius: 1.1,
      color: Color(0x333B2C12),
    ),
    // Crisp white lower bevel highlight
    const Shadow(
      offset: Offset(0, 1.0),
      blurRadius: 0.6,
      color: Color(0xE6FFFFFF),
    ),
  ];
}

class TalaTheme {
  static ThemeData dark(bool isArabic) {
    final baseText = isArabic
        ? GoogleFonts.ibmPlexSansArabicTextTheme(ThemeData.dark().textTheme)
        : GoogleFonts.interTextTheme(ThemeData.dark().textTheme);

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      scaffoldBackgroundColor: TalaColors.darkCanvas,
      colorScheme: const ColorScheme.dark(
        primary: TalaColors.goldPrimary,
        secondary: TalaColors.goldDeep,
        surface: TalaColors.darkSurface,
        error: TalaColors.danger,
        onPrimary: Color(0xFF12100C),
        onSurface: TalaColors.darkTextPrimary,
      ),
      textTheme: baseText.apply(
        bodyColor: TalaColors.darkTextPrimary,
        displayColor: TalaColors.darkTextPrimary,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: TalaColors.darkSurfaceElevated,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: TalaColors.darkBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: TalaColors.darkBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: TalaColors.goldPrimary, width: 1.4),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      ),
    );
  }

  static ThemeData light(bool isArabic) {
    final baseText = isArabic
        ? GoogleFonts.ibmPlexSansArabicTextTheme(ThemeData.light().textTheme)
        : GoogleFonts.interTextTheme(ThemeData.light().textTheme);

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      scaffoldBackgroundColor: TalaColors.lightCanvas,
      colorScheme: const ColorScheme.light(
        primary: TalaColors.goldLightAccent,
        secondary: TalaColors.goldDeep,
        surface: TalaColors.lightSurface,
        error: TalaColors.danger,
        onPrimary: Colors.white,
        onSurface: TalaColors.lightTextPrimary,
      ),
      textTheme: baseText.apply(
        bodyColor: TalaColors.lightTextPrimary,
        displayColor: TalaColors.lightTextPrimary,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: TalaColors.lightSurface,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: TalaColors.lightBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: TalaColors.lightBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: TalaColors.goldLightAccent, width: 1.4),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      ),
    );
  }
}

/// 3D Sculpted Luxury Beveled Glass Card with specular top highlight & layered depth shadows.
class TalaGlassCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final bool goldAccent;
  final VoidCallback? onTap;
  final double radius;

  const TalaGlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.goldAccent = false,
    this.onTap,
    this.radius = 22,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    // 3D Beveled Metallic / Crystal Outer Rim Gradient
    final rimGradient = isDark
        ? LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: goldAccent
                ? const [
                    Color(0xB8F3DDA4),
                    Color(0x52D8B474),
                    Color(0x1C7D5C21),
                    Color(0x47B68B40),
                  ]
                : const [
                    Color(0x38FFFFFF),
                    Color(0x14FFFFFF),
                    Color(0x05000000),
                    Color(0x1AFFFFFF),
                  ],
            stops: const [0.0, 0.35, 0.72, 1.0],
          )
        : LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: goldAccent
                ? const [
                    Color(0xFFFFFFFF),
                    Color(0x88D8B474),
                    Color(0x449A7228),
                  ]
                : const [
                    Color(0xFFFFFFFF),
                    Color(0x44C7A972),
                    Color(0x228F7340),
                  ],
          );

    // 3D Sculpted Inner Surface Gradient
    final surfaceGradient = isDark
        ? LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: goldAccent
                ? const [Color(0xFF231E15), Color(0xFF15141A), Color(0xFF0E0E13)]
                : const [Color(0xFF1B1C23), Color(0xFF13141A), Color(0xFF0D0E12)],
            stops: const [0.0, 0.48, 1.0],
          )
        : LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: goldAccent
                ? const [Color(0xFFFFFDF8), Color(0xFFFBF4E6), Color(0xFFF3E8D3)]
                : const [Color(0xFFFFFFFF), Color(0xFFFAF7F1), Color(0xFFF3EDE2)],
            stops: const [0.0, 0.52, 1.0],
          );

    // Layered 3D Elevation Shadows
    final shadows = isDark
        ? [
            const BoxShadow(
              color: Color(0xB3000000),
              blurRadius: 24,
              spreadRadius: -4,
              offset: Offset(0, 14),
            ),
            const BoxShadow(
              color: Color(0x66000000),
              blurRadius: 8,
              offset: Offset(0, 4),
            ),
            if (goldAccent)
              const BoxShadow(
                color: Color(0x24D8B474),
                blurRadius: 26,
                spreadRadius: -6,
                offset: Offset(0, 10),
              ),
          ]
        : [
            const BoxShadow(
              color: Color(0x225B4318),
              blurRadius: 22,
              spreadRadius: -4,
              offset: Offset(0, 12),
            ),
            const BoxShadow(
              color: Color(0x12000000),
              blurRadius: 6,
              offset: Offset(0, 2),
            ),
            const BoxShadow(
              color: Color(0xCCFFFFFF),
              blurRadius: 4,
              offset: Offset(0, -1),
            ),
          ];

    final innerRadius = (radius - 1.2).clamp(4.0, radius);

    final sculptedCard = Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: rimGradient,
        boxShadow: shadows,
      ),
      padding: const EdgeInsets.all(1.2),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(innerRadius),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
          child: Stack(
            children: [
              // Base 3D sculpted surface
              Container(
                width: double.infinity,
                decoration: BoxDecoration(
                  gradient: surfaceGradient,
                  borderRadius: BorderRadius.circular(innerRadius),
                ),
                padding: padding,
                child: child,
              ),

              // Subtle top-edge glass specular reflection
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                height: 36,
                child: IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.vertical(top: Radius.circular(innerRadius)),
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: isDark
                            ? [
                                (goldAccent ? TalaColors.goldHighlight : Colors.white)
                                    .withOpacity(goldAccent ? 0.11 : 0.065),
                                Colors.transparent,
                              ]
                            : [
                                Colors.white.withOpacity(0.75),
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
    );

    if (onTap == null) return sculptedCard;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(radius),
        onTap: onTap,
        child: sculptedCard,
      ),
    );
  }
}

class TalaStatusPill extends StatelessWidget {
  final String label;
  final Color color;

  const TalaStatusPill({
    super.key,
    required this.label,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(999),
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            color.withOpacity(0.75),
            color.withOpacity(0.28),
          ],
        ),
        boxShadow: [
          BoxShadow(
            color: color.withOpacity(isDark ? 0.28 : 0.16),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      padding: const EdgeInsets.all(1.1),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(999),
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: isDark
                ? [color.withOpacity(0.46), color.withOpacity(0.26)]
                : [color.withOpacity(0.88), color.withOpacity(0.74)],
          ),
        ),
        child: Text(
          label,
          style: const TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w800,
            color: Colors.white,
            letterSpacing: 0.2,
            shadows: [
              Shadow(
                offset: Offset(0, 1),
                blurRadius: 2,
                color: Color(0x66000000),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 3D Sculpted Beveled Luxury Button (Brushed Gold or Crystal Obsidian Glass).
class TalaPremiumButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final bool goldFilled;
  final VoidCallback? onTap;
  final bool loading;
  final double height;
  final double radius;

  const TalaPremiumButton({
    super.key,
    required this.label,
    this.icon,
    this.goldFilled = false,
    this.onTap,
    this.loading = false,
    this.height = 38,
    this.radius = 14,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final innerRadius = (radius - 1.2).clamp(4.0, radius);

    final rimGradient = goldFilled
        ? const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFFFFF5D4), Color(0xFFD4AF67), Color(0xFF8C6520)],
          )
        : LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: isDark
                ? const [Color(0xBDF3DDA4), Color(0x47D8B474), Color(0x1C7D5C21), Color(0x42D8B474)]
                : const [Color(0xFFFFFFFF), Color(0x88C79D4D), Color(0x448F6422)],
          );

    final fillGradient = goldFilled
        ? const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFFF3DDA4), Color(0xFFD8B46E), Color(0xFFB38637)],
          )
        : LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: isDark
                ? const [Color(0xFF2B261D), Color(0xFF1A1814), Color(0xFF12110F)]
                : const [Color(0xFFFFFDF8), Color(0xFFF6ECDA), Color(0xFFEBDDC3)],
          );

    final fgColor = goldFilled
        ? const Color(0xFF0E0B06)
        : (isDark ? const Color(0xFFFFF3D1) : const Color(0xFF1C150A));

    return Container(
      height: height,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: rimGradient,
        boxShadow: [
          BoxShadow(
            color: goldFilled
                ? TalaColors.goldPrimary.withOpacity(isDark ? 0.36 : 0.40)
                : Colors.black.withOpacity(isDark ? 0.55 : 0.12),
            blurRadius: goldFilled ? 16 : 12,
            offset: const Offset(0, 6),
          ),
          if (!goldFilled && isDark)
            const BoxShadow(
              color: Color(0x1FD8B474),
              blurRadius: 14,
              offset: Offset(0, 3),
            ),
        ],
      ),
      padding: const EdgeInsets.all(1.2),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(innerRadius),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: loading ? null : onTap,
            borderRadius: BorderRadius.circular(innerRadius),
            child: Stack(
              alignment: Alignment.center,
              children: [
                // 3D Sculpted Base
                Container(
                  height: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 15),
                  decoration: BoxDecoration(
                    gradient: fillGradient,
                    borderRadius: BorderRadius.circular(innerRadius),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      if (loading)
                        SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: fgColor,
                          ),
                        )
                      else ...[
                        if (icon != null) ...[
                          Icon(icon, size: 15, color: fgColor),
                          const SizedBox(width: 6),
                        ],
                        Flexible(
                          child: Text(
                            label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.2,
                              color: fgColor,
                              shadows: goldFilled
                                  ? const [
                                      Shadow(
                                        offset: Offset(0, 0.8),
                                        blurRadius: 0.5,
                                        color: Color(0x66FFF4CC),
                                      ),
                                    ]
                                  : talaEngravedShadows(isDark, isGold: true),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),

                // Top Specular Crystal Gloss Band
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  height: height * 0.45,
                  child: IgnorePointer(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.vertical(top: Radius.circular(innerRadius)),
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [
                            Colors.white.withOpacity(goldFilled ? 0.32 : (isDark ? 0.13 : 0.72)),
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
