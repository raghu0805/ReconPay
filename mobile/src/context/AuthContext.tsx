import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { reconpayApi, resolveDefaultApiBaseUrl } from '@/src/lib/api';
import {
  getStoredApiUrl,
  getStoredToken,
  setStoredApiUrl,
  setStoredToken,
} from '@/src/lib/storage';
import type {
  OtpPurpose,
  OtpRequestResponse,
  OtpSetupTokenResponse,
  UserProfile,
} from '@/src/types/api';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  apiBaseUrl: string;
  isLoading: boolean;
  setApiBaseUrl: (url: string) => Promise<void>;
  requestOtp: (phone: string, purpose: OtpPurpose) => Promise<OtpRequestResponse>;
  demoLogin: (phone: string, pin: string) => Promise<void>;
  verifyOtpLogin: (phone: string, otp: string, pin: string) => Promise<void>;
  verifyRegisterOtp: (payload: {
    name: string;
    phone: string;
    otp: string;
  }) => Promise<OtpSetupTokenResponse>;
  completeRegistration: (payload: {
    setupToken: string;
    pin: string;
    confirmPin: string;
    bankLabel?: string;
  }) => Promise<void>;
  verifyResetPinOtp: (payload: {
    phone: string;
    otp: string;
  }) => Promise<OtpSetupTokenResponse>;
  resetPin: (payload: {
    setupToken: string;
    pin: string;
    confirmPin: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  setBalanceLocally: (balance: number) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [apiBaseUrl, setApiBaseUrlState] = useState<string>(() => resolveDefaultApiBaseUrl());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedUrl, savedToken] = await Promise.all([
          getStoredApiUrl(),
          getStoredToken(),
        ]);
        const effectiveUrl = savedUrl || resolveDefaultApiBaseUrl();
        if (active) setApiBaseUrlState(effectiveUrl);

        if (savedToken) {
          const me = await reconpayApi.me(effectiveUrl, savedToken);
          if (active) {
            setToken(savedToken);
            setUser(me);
          }
        }
      } catch {
        await setStoredToken(null);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const setApiBaseUrl = useCallback(async (url: string) => {
    const cleaned = url.trim().replace(/\/+$/, '') || resolveDefaultApiBaseUrl();
    setApiBaseUrlState(cleaned);
    await setStoredApiUrl(cleaned);
  }, []);

  const requestOtp = useCallback(
    (phone: string, purpose: OtpPurpose) => {
      return reconpayApi.requestOtp(apiBaseUrl, phone, purpose);
    },
    [apiBaseUrl]
  );

  const applyAuthSession = useCallback(
    async (res: { token: string; user: UserProfile }) => {
      await setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
    },
    []
  );

  const demoLogin = useCallback(
    async (phone: string, pin: string) => {
      const res = await reconpayApi.demoLogin(apiBaseUrl, phone, pin);
      await applyAuthSession(res);
    },
    [apiBaseUrl, applyAuthSession]
  );

  const verifyOtpLogin = useCallback(
    async (phone: string, otp: string, pin: string) => {
      const res = await reconpayApi.verifyOtpLogin(apiBaseUrl, phone, otp, pin);
      await applyAuthSession(res);
    },
    [apiBaseUrl, applyAuthSession]
  );

  const verifyRegisterOtp = useCallback(
    (payload: { name: string; phone: string; otp: string }) => {
      return reconpayApi.verifyRegisterOtp(apiBaseUrl, payload);
    },
    [apiBaseUrl]
  );

  const completeRegistration = useCallback(
    async (payload: {
      setupToken: string;
      pin: string;
      confirmPin: string;
      bankLabel?: string;
    }) => {
      const res = await reconpayApi.register(apiBaseUrl, payload);
      await applyAuthSession(res);
    },
    [apiBaseUrl, applyAuthSession]
  );

  const verifyResetPinOtp = useCallback(
    (payload: { phone: string; otp: string }) => {
      return reconpayApi.verifyResetPinOtp(apiBaseUrl, payload);
    },
    [apiBaseUrl]
  );

  const resetPin = useCallback(
    async (payload: { setupToken: string; pin: string; confirmPin: string }) => {
      const res = await reconpayApi.resetPin(apiBaseUrl, payload);
      await applyAuthSession(res);
    },
    [apiBaseUrl, applyAuthSession]
  );

  const logout = useCallback(async () => {
    if (token) {
      reconpayApi.logout(apiBaseUrl, token).catch(() => {});
    }
    await setStoredToken(null);
    setToken(null);
    setUser(null);
  }, [apiBaseUrl, token]);

  const refreshMe = useCallback(async () => {
    if (!token) return;
    const me = await reconpayApi.me(apiBaseUrl, token);
    setUser(me);
  }, [apiBaseUrl, token]);

  const setBalanceLocally = useCallback((balance: number) => {
    setUser((prev) => (prev ? { ...prev, balance } : prev));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        apiBaseUrl,
        isLoading,
        setApiBaseUrl,
        requestOtp,
        demoLogin,
        verifyOtpLogin,
        verifyRegisterOtp,
        completeRegistration,
        verifyResetPinOtp,
        resetPin,
        logout,
        refreshMe,
        setBalanceLocally,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
