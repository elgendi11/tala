import 'package:flutter/material.dart';
import 'core/state/app_controller.dart';
import 'core/theme/tala_theme.dart';
import 'core/widgets/luxury_intro_splash.dart';
import 'features/auth/login_screen.dart';
import 'features/shell/owner_shell.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final controller = AppController();
  await controller.init();
  runApp(TalaOwnerApp(controller: controller));
}

class TalaOwnerApp extends StatefulWidget {
  final AppController controller;
  const TalaOwnerApp({super.key, required this.controller});

  @override
  State<TalaOwnerApp> createState() => _TalaOwnerAppState();
}

class _TalaOwnerAppState extends State<TalaOwnerApp> {
  bool _openingDone = false;

  @override
  Widget build(BuildContext context) {
    final controller = widget.controller;
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) {
        final showOpening = !_openingDone && !controller.justLoggedIn;
        final showLoginUnlock = controller.isAuthenticated && controller.justLoggedIn;
        final userName = controller.isArabic
            ? (controller.currentUser?['fullNameAr'] ?? controller.currentUser?['fullName'])?.toString()
            : (controller.currentUser?['fullName'])?.toString();

        return MaterialApp(
          debugShowCheckedModeBanner: false,
          title: 'TALA ERP Owner',
          theme: TalaTheme.light(controller.isArabic),
          darkTheme: TalaTheme.dark(controller.isArabic),
          themeMode: controller.isDark ? ThemeMode.dark : ThemeMode.light,
          builder: (context, child) {
            return Directionality(
              textDirection: controller.isArabic ? TextDirection.rtl : TextDirection.ltr,
              child: child ?? const SizedBox.shrink(),
            );
          },
          home: Stack(
            children: [
              if (!controller.initialized)
                const Scaffold(body: Center(child: CircularProgressIndicator()))
              else if (controller.isAuthenticated)
                OwnerShell(controller: controller)
              else
                LoginScreen(controller: controller),
              if (showOpening)
                LuxuryIntroSplash(
                  key: const ValueKey('opening'),
                  mode: TalaIntroMode.opening,
                  isArabic: controller.isArabic,
                  onComplete: () => setState(() => _openingDone = true),
                ),
              if (showLoginUnlock)
                LuxuryIntroSplash(
                  key: const ValueKey('login-unlock'),
                  mode: TalaIntroMode.loginUnlock,
                  isArabic: controller.isArabic,
                  userName: userName,
                  onComplete: () {
                    setState(() => _openingDone = true);
                    controller.acknowledgeLoginIntro();
                  },
                ),
            ],
          ),
        );
      },
    );
  }
}
