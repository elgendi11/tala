import React, { useEffect, useState } from 'react';
import { AppProvider, StoreFiscalMeta, useApp } from './context/AppContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiRequest } from './services/apiClient';
import { Sidebar } from './components/layout/Sidebar';
import { TopNav } from './components/layout/TopNav';
import { LuxuryIntroSplash } from './components/brand/LuxuryIntroSplash';
import { LoginModule } from './modules/LoginModule';
import { DashboardModule } from './modules/DashboardModule';
import { PosModule } from './modules/PosModule';
import { ProductsModule } from './modules/ProductsModule';
import { InventoryModule } from './modules/InventoryModule';
import { CustomersModule } from './modules/CustomersModule';
import { SuppliersModule } from './modules/SuppliersModule';
import { PurchasesModule } from './modules/PurchasesModule';
import { ExpensesModule } from './modules/ExpensesModule';
import { RevenueModule } from './modules/RevenueModule';
import { ReportsModule } from './modules/ReportsModule';
import { ChatModule } from './modules/ChatModule';
import { UsersModule } from './modules/UsersModule';
import { RolesModule } from './modules/RolesModule';
import { SettingsModule } from './modules/SettingsModule';
import { DesignSystemModule } from './modules/DesignSystemModule';
import { WebsiteManagementModule } from './modules/WebsiteManagementModule';
import { EmptyState } from './components/ui/Feedback';

const MODULE_PERMISSION_MAP: Record<string, string | string[] | undefined> = {
  dashboard: 'dashboard:view',
  pos: 'pos:view',
  products: 'products:view',
  inventory: 'inventory:view',
  customers: 'customers:view',
  suppliers: 'suppliers:view',
  purchases: 'purchases:view',
  expenses: 'expenses:view',
  revenue: ['revenue:view', 'revenues:view'],
  reports: ['financial_reports:view', 'reports:view'],
  users: 'users:view',
  roles: 'users:view',
  settings: 'settings:view',
  'design-system': 'settings:view',
  website: 'website:view',
};

const ErpWorkspace: React.FC = () => {
  const { activeModule, setActiveModule, sidebarCollapsed, lang, applyStoreSettings } = useApp();
  const { hasPermission, user } = useAuth();

  useEffect(() => {
    if (!user) return;
    const reqPerm = MODULE_PERMISSION_MAP[activeModule];
    const allowed = !reqPerm
      ? true
      : Array.isArray(reqPerm)
      ? reqPerm.some((p) => hasPermission(p))
      : hasPermission(reqPerm);
    if (!allowed) {
      setActiveModule('dashboard');
    }
  }, [user, activeModule, hasPermission, setActiveModule]);

  useEffect(() => {
    if (!user?.storeId) return;
    let active = true;
    apiRequest<StoreFiscalMeta>('/v1/settings/fiscal')
      .then((meta) => {
        if (active) applyStoreSettings(meta, true);
      })
      .catch(() => {
        // Keep defaults if settings fetch is unavailable
      });
    return () => {
      active = false;
    };
  }, [user?.storeId, applyStoreSettings]);

  const renderModule = () => {
    const requiredPerm = MODULE_PERMISSION_MAP[activeModule];
    const allowed = !requiredPerm
      ? true
      : Array.isArray(requiredPerm)
      ? requiredPerm.some((p) => hasPermission(p))
      : hasPermission(requiredPerm);
    if (!allowed) {
      return (
        <div className="glass-panel">
          <EmptyState
            title={lang === 'ar' ? 'غير مصرح بالوصول' : 'Unauthorized Access'}
            description={
              lang === 'ar'
                ? 'ليس لديك الصلاحية الكافية لعرض هذه الوحدة.'
                : 'You do not have the required permission to view this module.'
            }
          />
        </div>
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return <DashboardModule />;
      case 'pos':
        return <PosModule />;
      case 'products':
        return <ProductsModule />;
      case 'inventory':
        return <InventoryModule />;
      case 'customers':
        return <CustomersModule />;
      case 'suppliers':
        return <SuppliersModule />;
      case 'purchases':
        return <PurchasesModule />;
      case 'expenses':
        return <ExpensesModule />;
      case 'revenue':
        return <RevenueModule />;
      case 'reports':
        return <ReportsModule />;
      case 'chat':
        return <ChatModule />;
      case 'users':
        return <UsersModule />;
      case 'roles':
        return <RolesModule />;
      case 'settings':
        return <SettingsModule />;
      case 'design-system':
        return <DesignSystemModule />;
      case 'website':
        return <WebsiteManagementModule />;
    }
  };

  return (
    <div className={`erp-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar />
      <div className="erp-main">
        <TopNav />
        <main className="erp-content">{renderModule()}</main>
      </div>
    </div>
  );
};

const AuthGate: React.FC = () => {
  const { isAuthenticated, isLoading, justLoggedIn, acknowledgeLoginIntro, user } = useAuth();
  const { lang } = useApp();
  const [openingDone, setOpeningDone] = useState(false);

  const showOpeningSplash = !openingDone && !justLoggedIn;
  const showLoginUnlockSplash = isAuthenticated && justLoggedIn;

  return (
    <>
      {!isLoading && (isAuthenticated ? <ErpWorkspace /> : <LoginModule />)}

      {showOpeningSplash && (
        <LuxuryIntroSplash
          key="opening"
          mode="opening"
          holdUntilReady={isLoading}
          onComplete={() => setOpeningDone(true)}
        />
      )}

      {showLoginUnlockSplash && (
        <LuxuryIntroSplash
          key="login-unlock"
          mode="login-unlock"
          userName={lang === 'ar' ? user?.fullNameAr || user?.fullName : user?.fullName}
          onComplete={() => {
            setOpeningDone(true);
            acknowledgeLoginIntro();
          }}
        />
      )}
    </>
  );
};

export function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </AppProvider>
  );
}

export default App;
