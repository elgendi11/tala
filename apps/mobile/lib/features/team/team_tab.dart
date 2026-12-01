import 'package:flutter/material.dart';
import '../../core/state/app_controller.dart';
import '../../core/theme/tala_theme.dart';

class TeamTab extends StatefulWidget {
  final AppController controller;
  const TeamTab({super.key, required this.controller});

  @override
  State<TeamTab> createState() => _TeamTabState();
}

class _TeamTabState extends State<TeamTab> {
  final _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    if (widget.controller.teamUsers.isEmpty && widget.controller.isOwner) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        widget.controller.refreshTeam();
      });
    }
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> get _assignableRoles {
    final roles = widget.controller.availableRoles
        .where((r) => (r['code'] ?? '').toString() != 'SUPER_ADMIN')
        .toList();
    if (roles.isNotEmpty) return roles;
    return [
      {'code': 'STORE_MANAGER', 'name': 'Store Manager', 'nameAr': 'مدير المتجر'},
      {'code': 'ACCOUNTANT', 'name': 'Accountant', 'nameAr': 'محاسب'},
      {'code': 'INVENTORY_MANAGER', 'name': 'Inventory Manager', 'nameAr': 'مدير المخزون'},
      {'code': 'CASHIER', 'name': 'Cashier', 'nameAr': 'أمين الصندوق'},
      {'code': 'SALES_EMPLOYEE', 'name': 'Sales Employee', 'nameAr': 'موظف مبيعات'},
    ];
  }

  void _showSnack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? TalaColors.danger : TalaColors.goldPrimary,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _toggleStatus(Map<String, dynamic> user) async {
    final c = widget.controller;
    final ar = c.isArabic;
    final active = user['isActive'] == true;
    try {
      await c.api.toggleUserActive(user['id'].toString(), !active);
      await c.refreshTeam(search: _searchCtrl.text, silent: true);
      _showSnack(
        active
            ? (ar ? 'تم حظر المستخدم بنجاح' : 'User blocked')
            : (ar ? 'تم تفعيل المستخدم بنجاح' : 'User activated'),
      );
    } catch (e) {
      _showSnack(e.toString(), isError: true);
    }
  }

  Future<void> _confirmDelete(Map<String, dynamic> user) async {
    final c = widget.controller;
    final ar = c.isArabic;
    final name = ar
        ? (user['fullNameAr'] ?? user['fullName'] ?? '').toString()
        : (user['fullName'] ?? '').toString();

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(ar ? 'حذف المستخدم' : 'Delete User'),
        content: Text(
          ar
              ? 'هل أنت متأكد من حذف "$name"؟ لن يمكن التراجع عن هذا الإجراء.'
              : 'Are you sure you want to delete "$name"? This cannot be undone.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(ar ? 'إلغاء' : 'Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: TalaColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(ar ? 'حذف' : 'Delete'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;
    try {
      await c.api.deleteUser(user['id'].toString());
      await c.refreshTeam(search: _searchCtrl.text, silent: true);
      _showSnack(ar ? 'تم حذف المستخدم' : 'User deleted');
    } catch (e) {
      _showSnack(e.toString(), isError: true);
    }
  }

  void _openCreateUserSheet() {
    final c = widget.controller;
    final ar = c.isArabic;
    final nameCtrl = TextEditingController();
    final nameArCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final passCtrl = TextEditingController();
    String selectedRole = 'CASHIER';
    bool saving = false;
    String? err;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          return Padding(
            padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
            child: Container(
              decoration: BoxDecoration(
                color: isDark ? TalaColors.darkSurface : TalaColors.lightSurface,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
                border: Border.all(
                  color: TalaColors.goldPrimary.withOpacity(0.35),
                ),
              ),
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: Colors.grey.withOpacity(0.4),
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      ar ? 'إضافة مستخدم جديد' : 'Add Staff User',
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 14),
                    if (err != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Text(err!, style: const TextStyle(color: TalaColors.danger, fontSize: 12.5)),
                      ),
                    TextField(
                      controller: nameCtrl,
                      decoration: InputDecoration(labelText: ar ? 'الاسم (إنجليزي)' : 'Full Name (EN)'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: nameArCtrl,
                      decoration: InputDecoration(labelText: ar ? 'الاسم (عربي)' : 'Full Name (AR)'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: emailCtrl,
                      keyboardType: TextInputType.emailAddress,
                      decoration: InputDecoration(labelText: ar ? 'البريد الإلكتروني' : 'Work Email'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: phoneCtrl,
                      keyboardType: TextInputType.phone,
                      decoration: InputDecoration(labelText: ar ? 'الجوال (اختياري)' : 'Phone (Optional)'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: passCtrl,
                      obscureText: true,
                      decoration: InputDecoration(
                        labelText: ar ? 'كلمة المرور الأولية' : 'Initial Password',
                        hintText: ar ? '8 أحرف + رقم + رمز' : 'Min 8 chars, upper, lower, symbol',
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      ar ? 'الدور الوظيفي' : 'Role',
                      style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _assignableRoles.map((r) {
                        final code = r['code'].toString();
                        final selected = selectedRole == code;
                        return ChoiceChip(
                          label: Text(ar ? (r['nameAr'] ?? r['name']).toString() : (r['name'] ?? code).toString()),
                          selected: selected,
                          selectedColor: TalaColors.goldPrimary.withOpacity(0.24),
                          onSelected: (_) => setSheetState(() => selectedRole = code),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: saving
                          ? null
                          : () async {
                              setSheetState(() {
                                saving = true;
                                err = null;
                              });
                              try {
                                await c.api.createUser(
                                  fullName: nameCtrl.text,
                                  fullNameAr: nameArCtrl.text,
                                  email: emailCtrl.text,
                                  phone: phoneCtrl.text,
                                  password: passCtrl.text,
                                  roleCodes: [selectedRole],
                                );
                                await c.refreshTeam(search: _searchCtrl.text, silent: true);
                                if (ctx.mounted) Navigator.pop(ctx);
                                _showSnack(ar ? 'تمت إضافة المستخدم بنجاح' : 'User created');
                              } catch (e) {
                                setSheetState(() {
                                  err = e.toString();
                                  saving = false;
                                });
                              }
                            },
                      child: Text(saving ? (ar ? 'جاري الحفظ...' : 'Saving...') : (ar ? 'حفظ' : 'Create User')),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  void _openEditUserSheet(Map<String, dynamic> user) {
    final c = widget.controller;
    final ar = c.isArabic;
    final nameCtrl = TextEditingController(text: (user['fullName'] ?? '').toString());
    final nameArCtrl = TextEditingController(text: (user['fullNameAr'] ?? '').toString());
    final phoneCtrl = TextEditingController(text: (user['phone'] ?? '').toString());
    final selectedRoles = ((user['roles'] as List?) ?? [])
        .map((r) => (r is Map ? r['code'] : r).toString())
        .toSet();
    final isSelf = user['id']?.toString() == c.currentUser?['id']?.toString();
    bool saving = false;
    String? err;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          return Padding(
            padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
            child: Container(
              decoration: BoxDecoration(
                color: isDark ? TalaColors.darkSurface : TalaColors.lightSurface,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
                border: Border.all(color: TalaColors.goldPrimary.withOpacity(0.35)),
              ),
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: Colors.grey.withOpacity(0.4),
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      ar ? 'تعديل المستخدم والصلاحيات' : 'Edit User & Roles',
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 14),
                    if (err != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Text(err!, style: const TextStyle(color: TalaColors.danger, fontSize: 12.5)),
                      ),
                    TextField(
                      controller: nameCtrl,
                      decoration: InputDecoration(labelText: ar ? 'الاسم (إنجليزي)' : 'Full Name (EN)'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: nameArCtrl,
                      decoration: InputDecoration(labelText: ar ? 'الاسم (عربي)' : 'Full Name (AR)'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: phoneCtrl,
                      keyboardType: TextInputType.phone,
                      decoration: InputDecoration(labelText: ar ? 'الجوال' : 'Phone'),
                    ),
                    if (!isSelf) ...[
                      const SizedBox(height: 14),
                      Text(
                        ar ? 'الأدوار الممنوحة' : 'Assigned Roles',
                        style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: _assignableRoles.map((r) {
                          final code = r['code'].toString();
                          final active = selectedRoles.contains(code);
                          return FilterChip(
                            label: Text(ar ? (r['nameAr'] ?? r['name']).toString() : (r['name'] ?? code).toString()),
                            selected: active,
                            selectedColor: TalaColors.goldPrimary.withOpacity(0.24),
                            onSelected: (v) {
                              setSheetState(() {
                                if (v) {
                                  selectedRoles.add(code);
                                } else {
                                  selectedRoles.remove(code);
                                }
                              });
                            },
                          );
                        }).toList(),
                      ),
                    ],
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (!isSelf && selectedRoles.isEmpty) {
                                setSheetState(() => err = ar ? 'اختر دوراً واحداً على الأقل' : 'Select at least one role');
                                return;
                              }
                              setSheetState(() {
                                saving = true;
                                err = null;
                              });
                              try {
                                final id = user['id'].toString();
                                await c.api.updateUser(
                                  id,
                                  fullName: nameCtrl.text,
                                  fullNameAr: nameArCtrl.text,
                                  phone: phoneCtrl.text,
                                );
                                if (!isSelf) {
                                  await c.api.updateUserRoles(id, selectedRoles.toList());
                                }
                                await c.refreshTeam(search: _searchCtrl.text, silent: true);
                                if (ctx.mounted) Navigator.pop(ctx);
                                _showSnack(ar ? 'تم تحديث البيانات والصلاحيات' : 'User updated');
                              } catch (e) {
                                setSheetState(() {
                                  err = e.toString();
                                  saving = false;
                                });
                              }
                            },
                      child: Text(saving ? (ar ? 'جاري الحفظ...' : 'Saving...') : (ar ? 'حفظ التغييرات' : 'Save Changes')),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  void _openShiftActivitySheet(Map<String, dynamic> user) {
    final c = widget.controller;
    final ar = c.isArabic;
    final userId = user['id'].toString();
    final userName = ar
        ? (user['fullNameAr'] ?? user['fullName'] ?? '').toString()
        : (user['fullName'] ?? '').toString();

    Map<String, dynamic>? data;
    String? err;
    bool loading = true;
    bool started = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          Future<void> load([String? shiftId]) async {
            setSheetState(() {
              loading = true;
              err = null;
            });
            try {
              final res = await c.api.getUserShiftActivity(userId, shiftId: shiftId);
              if (ctx.mounted) {
                setSheetState(() {
                  data = res;
                  loading = false;
                });
              }
            } catch (e) {
              if (ctx.mounted) {
                setSheetState(() {
                  err = e.toString();
                  loading = false;
                });
              }
            }
          }

          if (!started) {
            started = true;
            Future.microtask(() => load());
          }

          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          final summary = (data?['summary'] as Map?) ?? {};
          final activities = (data?['activities'] as List?) ?? [];
          final shifts = (data?['shifts'] as List?) ?? [];
          final activeShift = data?['shift'] as Map?;

          return DraggableScrollableSheet(
            initialChildSize: 0.78,
            minChildSize: 0.5,
            maxChildSize: 0.94,
            builder: (_, scrollCtrl) => Container(
              decoration: BoxDecoration(
                color: isDark ? TalaColors.darkCanvas : TalaColors.lightCanvas,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
                border: Border.all(color: TalaColors.goldPrimary.withOpacity(0.35)),
              ),
              padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 42,
                      height: 4,
                      decoration: BoxDecoration(
                        color: Colors.grey.withOpacity(0.4),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    ar ? 'عمليات الوردية — $userName' : 'Shift Operations — $userName',
                    style: TextStyle(
                      fontSize: 16.5,
                      fontWeight: FontWeight.w800,
                      color: isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent,
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (loading)
                    const Expanded(child: Center(child: CircularProgressIndicator()))
                  else if (err != null)
                    Expanded(
                      child: Center(
                        child: Text(err!, style: const TextStyle(color: TalaColors.danger)),
                      ),
                    )
                  else ...[
                    if (shifts.isNotEmpty)
                      DropdownButtonFormField<String>(
                        value: activeShift?['id']?.toString(),
                        decoration: InputDecoration(
                          labelText: ar ? 'الوردية' : 'Cash Shift',
                          isDense: true,
                        ),
                        items: shifts.map((s) {
                          final m = s as Map;
                          final reg = ar ? (m['registerNameAr'] ?? m['registerName']) : m['registerName'];
                          final dt = DateTime.tryParse((m['openedAt'] ?? '').toString())?.toLocal();
                          final timeLabel = dt != null
                              ? '${dt.month}/${dt.day} ${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}'
                              : '';
                          return DropdownMenuItem<String>(
                            value: m['id'].toString(),
                            child: Text('$reg • $timeLabel (${m['status']})', overflow: TextOverflow.ellipsis),
                          );
                        }).toList(),
                        onChanged: (val) {
                          if (val != null) load(val);
                        },
                      ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TalaGlassCard(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(ar ? 'العمليات' : 'Actions', style: const TextStyle(fontSize: 11)),
                                const SizedBox(height: 4),
                                Text(
                                  '${summary['totalActions'] ?? 0}',
                                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TalaGlassCard(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(ar ? 'الفواتير' : 'Invoices', style: const TextStyle(fontSize: 11)),
                                const SizedBox(height: 4),
                                Text(
                                  '${summary['invoicesCount'] ?? 0}',
                                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TalaGlassCard(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(ar ? 'المبيعات' : 'Sales', style: const TextStyle(fontSize: 11)),
                                const SizedBox(height: 4),
                                Text(
                                  c.formatMoney((summary['invoicesTotal'] as num?) ?? 0),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w800,
                                    color: TalaColors.success,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Expanded(
                      child: activities.isEmpty
                          ? Center(
                              child: Text(
                                ar ? 'لا توجد عمليات مسجلة في هذه الوردية' : 'No operations recorded in this shift',
                                style: TextStyle(
                                  color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                                ),
                              ),
                            )
                          : ListView.separated(
                              controller: scrollCtrl,
                              itemCount: activities.length,
                              separatorBuilder: (_, __) => const SizedBox(height: 8),
                              itemBuilder: (_, idx) {
                                final act = activities[idx] as Map;
                                final created = DateTime.tryParse((act['createdAt'] ?? '').toString())?.toLocal();
                                final timeStr = created != null
                                    ? '${created.hour.toString().padLeft(2, '0')}:${created.minute.toString().padLeft(2, '0')}'
                                    : '';
                                return TalaGlassCard(
                                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                                  child: Row(
                                    children: [
                                      Container(
                                        width: 34,
                                        height: 34,
                                        decoration: BoxDecoration(
                                          color: TalaColors.goldPrimary.withOpacity(0.14),
                                          borderRadius: BorderRadius.circular(10),
                                        ),
                                        child: const Icon(
                                          Icons.history_edu_rounded,
                                          size: 18,
                                          color: TalaColors.goldPrimary,
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              (act['action'] ?? '').toString(),
                                              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                                            ),
                                            Text(
                                              (act['entityType'] ?? '').toString(),
                                              style: TextStyle(
                                                fontSize: 11.5,
                                                color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Text(
                                        timeStr,
                                        style: TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w600,
                                          color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                                        ),
                                      ),
                                    ],
                                  ),
                                );
                              },
                            ),
                    ),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final currentUserId = c.currentUser?['id']?.toString();

    return RefreshIndicator(
      color: TalaColors.goldPrimary,
      onRefresh: () => c.refreshTeam(search: _searchCtrl.text),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 110),
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      ar ? 'إدارة الفريق والمستخدمين' : 'Team & Users Control',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: isDark ? TalaColors.darkTextPrimary : TalaColors.lightTextPrimary,
                        shadows: talaEngravedShadows(isDark),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      ar ? 'إضافة، تعديل، حظر، حذف ومراقبة عمليات الوردية' : 'Add, edit, block, delete & inspect shift operations',
                      style: TextStyle(
                        fontSize: 11.5,
                        color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                      ),
                    ),
                  ],
                ),
              ),
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: TalaColors.goldPrimary,
                  foregroundColor: const Color(0xFF14110B),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                onPressed: _openCreateUserSheet,
                icon: const Icon(Icons.person_add_alt_1_rounded, size: 17),
                label: Text(ar ? 'إضافة' : 'Add'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _searchCtrl,
            onSubmitted: (val) => c.refreshTeam(search: val),
            decoration: InputDecoration(
              hintText: ar ? 'ابحث بالاسم أو البريد...' : 'Search by name or email...',
              prefixIcon: const Icon(Icons.search_rounded),
              suffixIcon: _searchCtrl.text.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear_rounded),
                      onPressed: () {
                        _searchCtrl.clear();
                        c.refreshTeam();
                      },
                    )
                  : null,
            ),
          ),
          const SizedBox(height: 14),
          if (c.loadingTeam && c.teamUsers.isEmpty)
            const Padding(
              padding: EdgeInsets.all(32),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (c.teamUsers.isEmpty)
            TalaGlassCard(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Text(ar ? 'لا يوجد مستخدمون' : 'No users found'),
                ),
              ),
            )
          else
            ...c.teamUsers.map((u) {
              final isSelf = u['id']?.toString() == currentUserId;
              final active = u['isActive'] == true;
              final name = ar
                  ? (u['fullNameAr'] ?? u['fullName'] ?? '').toString()
                  : (u['fullName'] ?? '').toString();
              final email = (u['email'] ?? '').toString();
              final roles = (u['roles'] as List?) ?? [];

              return Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: TalaGlassCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          CircleAvatar(
                            radius: 20,
                            backgroundColor: TalaColors.goldPrimary.withOpacity(0.18),
                            child: Text(
                              name.isNotEmpty ? name.characters.first.toUpperCase() : '?',
                              style: const TextStyle(
                                color: TalaColors.goldPrimary,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  name,
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5),
                                ),
                                Text(
                                  email,
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    color: isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          TalaStatusPill(
                            label: active ? (ar ? 'نشط' : 'Active') : (ar ? 'محظور' : 'Blocked'),
                            color: active ? TalaColors.success : TalaColors.danger,
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: roles.map((r) {
                          final rm = r as Map;
                          return Container(
                            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                            decoration: BoxDecoration(
                              color: TalaColors.goldPrimary.withOpacity(0.12),
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(color: TalaColors.goldPrimary.withOpacity(0.3)),
                            ),
                            child: Text(
                              ar ? (rm['nameAr'] ?? rm['name'] ?? '').toString() : (rm['name'] ?? '').toString(),
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent,
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: TalaColors.goldPrimary,
                              side: BorderSide(color: TalaColors.goldPrimary.withOpacity(0.45)),
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                              visualDensity: VisualDensity.compact,
                            ),
                            onPressed: () => _openShiftActivitySheet(u),
                            icon: const Icon(Icons.fact_check_rounded, size: 15),
                            label: Text(ar ? 'عمليات الوردية' : 'Shift Ops', style: const TextStyle(fontSize: 12)),
                          ),
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                              visualDensity: VisualDensity.compact,
                            ),
                            onPressed: () => _openEditUserSheet(u),
                            icon: const Icon(Icons.edit_rounded, size: 15),
                            label: Text(ar ? 'تعديل' : 'Edit', style: const TextStyle(fontSize: 12)),
                          ),
                          if (!isSelf) ...[
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                foregroundColor: active ? TalaColors.warning : TalaColors.success,
                                side: BorderSide(
                                  color: (active ? TalaColors.warning : TalaColors.success).withOpacity(0.45),
                                ),
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                visualDensity: VisualDensity.compact,
                              ),
                              onPressed: () => _toggleStatus(u),
                              icon: Icon(active ? Icons.block_rounded : Icons.check_circle_outline_rounded, size: 15),
                              label: Text(
                                active ? (ar ? 'حظر' : 'Block') : (ar ? 'تفعيل' : 'Unblock'),
                                style: const TextStyle(fontSize: 12),
                              ),
                            ),
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                foregroundColor: TalaColors.danger,
                                side: BorderSide(color: TalaColors.danger.withOpacity(0.45)),
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                visualDensity: VisualDensity.compact,
                              ),
                              onPressed: () => _confirmDelete(u),
                              icon: const Icon(Icons.delete_outline_rounded, size: 15),
                              label: Text(ar ? 'حذف' : 'Delete', style: const TextStyle(fontSize: 12)),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}
