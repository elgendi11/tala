import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  apiRequest,
  setAuthTokens,
  setSessionExpiredHandler,
} from '../services/apiClient';

export interface AuthUser {
  id: string;
  storeId: string;
  email: string;
  fullName: string;
  fullNameAr: string;
  roles: string[];
  permissions: string[];
}

interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  user: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  justLoggedIn: boolean;
  acknowledgeLoginIntro: () => void;
  sessionMessage: { en: string; ar: string } | null;
  clearSessionMessage: () => void;
  login: (email: string, password: string) => Promise<void>;
  quickLogin: (roleCode: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  hasPermission: (permissionCode: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [justLoggedIn, setJustLoggedIn] = useState(false);
  const [sessionMessage, setSessionMessage] = useState<{ en: string; ar: string } | null>(null);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setJustLoggedIn(false);
      setSessionMessage({
        en: 'Your session has expired. Please sign in again.',
        ar: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً.',
      });
    });

    // Attempt silent refresh via httpOnly cookie on boot
    apiRequest<AuthResponse>('/v1/auth/refresh', { method: 'POST', body: JSON.stringify({}) }, false)
      .then((res) => {
        setAuthTokens(res.accessToken, res.refreshToken);
        setUser(res.user);
      })
      .catch(() => {
        setAuthTokens(null, null);
        setUser(null);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setSessionMessage(null);
    const res = await apiRequest<AuthResponse>(
      '/v1/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      false
    );
    setAuthTokens(res.accessToken, res.refreshToken);
    setJustLoggedIn(true);
    setUser(res.user);
  }, []);

  const quickLogin = useCallback(async (roleCode: string) => {
    setSessionMessage(null);
    const res = await apiRequest<AuthResponse>(
      '/v1/auth/quick-login',
      {
        method: 'POST',
        body: JSON.stringify({ roleCode }),
      },
      false
    );
    setAuthTokens(res.accessToken, res.refreshToken);
    setJustLoggedIn(true);
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/v1/auth/logout', { method: 'POST', body: JSON.stringify({}) }, false);
    } finally {
      setAuthTokens(null, null);
      setJustLoggedIn(false);
      setUser(null);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await apiRequest('/v1/auth/logout-all', { method: 'POST' }, false);
    } finally {
      setAuthTokens(null, null);
      setJustLoggedIn(false);
      setUser(null);
    }
  }, []);

  const acknowledgeLoginIntro = useCallback(() => {
    setJustLoggedIn(false);
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await apiRequest('/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    setAuthTokens(null, null);
    setJustLoggedIn(false);
    setUser(null);
    setSessionMessage({
      en: 'Password updated. Please sign in with your new password.',
      ar: 'تم تحديث كلمة المرور، يرجى تسجيل الدخول بكلمة المرور الجديدة.',
    });
  }, []);

  const hasPermission = useCallback(
    (permissionCode: string) => {
      if (!user) return false;
      if (user.roles.includes('SUPER_ADMIN')) return true;
      const normalized = permissionCode.replace(/\./g, ':');
      return (
        user.permissions.includes(permissionCode) ||
        user.permissions.includes(normalized)
      );
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        justLoggedIn,
        acknowledgeLoginIntro,
        sessionMessage,
        clearSessionMessage: () => setSessionMessage(null),
        login,
        quickLogin,
        logout,
        logoutAll,
        changePassword,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

