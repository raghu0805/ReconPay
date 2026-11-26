import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type {
  ApiEnvelope,
  AuthResponse,
  BalanceResponse,
  ContactUser,
  LedgerEntry,
  NotificationItem,
  OtpPurpose,
  OtpRequestResponse,
  OtpSetupTokenResponse,
  PaymentMethod,
  SolvencyPreview,
  SplitDetail,
  SplitType,
  TransferTrustStatusInfo,
  UserProfile,
  VerificationRequestItem,
} from '@/src/types/api';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function resolveDefaultApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.replace(/\/+$/, '');
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const saved = window.localStorage?.getItem('reconpay.api.baseUrl');
    if (saved && saved.trim().length > 0) {
      return saved.replace(/\/+$/, '');
    }
    if (window.location.protocol === 'https:') {
      return window.location.origin;
    }
    const host = window.location.hostname || 'localhost';
    return `http://${host}:8080`;
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host) {
      return `http://${host}:8080`;
    }
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8080';
  }
  return 'http://localhost:8080';
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ft-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

async function request<T>(
  baseUrl: string,
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
    idempotencyKey?: string;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  let parsed: ApiEnvelope<T> | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as ApiEnvelope<T>;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok || !parsed?.success) {
    const errCode = parsed?.error?.code ?? `HTTP_${response.status}`;
    const errMsg =
      parsed?.error?.message ??
      parsed?.message ??
      `Request failed (${response.status})`;
    const details =
      parsed?.error?.details && typeof parsed.error.details === 'object'
        ? (parsed.error.details as Record<string, unknown>)
        : undefined;
    throw new ApiError(response.status, errCode, errMsg, details);
  }

  return parsed.data;
}

export interface DemoUserSummary {
  id: string;
  name: string;
  phone: string;
  upiId: string;
  bankLabel: string;
  avatarColor: string;
}

export const reconpayApi = {
  getDemoUsers(baseUrl: string) {
    return request<DemoUserSummary[]>(baseUrl, '/auth/demo-users');
  },

  requestOtp(baseUrl: string, phone: string, purpose: OtpPurpose) {
    return request<OtpRequestResponse>(baseUrl, '/auth/otp/request', {
      method: 'POST',
      body: { phone, purpose },
    });
  },

  demoLogin(baseUrl: string, phone: string, pin: string) {
    return request<AuthResponse>(baseUrl, '/auth/demo-login', {
      method: 'POST',
      body: { phone, pin },
    });
  },

  verifyOtpLogin(baseUrl: string, phone: string, otp: string, pin: string) {
    return request<AuthResponse>(baseUrl, '/auth/otp/verify-login', {
      method: 'POST',
      body: { phone, otp, pin },
    });
  },

  verifyRegisterOtp(
    baseUrl: string,
    payload: { name: string; phone: string; otp: string }
  ) {
    return request<OtpSetupTokenResponse>(baseUrl, '/auth/register/verify-otp', {
      method: 'POST',
      body: payload,
    });
  },

  register(
    baseUrl: string,
    payload: { setupToken: string; pin: string; confirmPin: string; bankLabel?: string }
  ) {
    return request<AuthResponse>(baseUrl, '/auth/register', {
      method: 'POST',
      body: payload,
    });
  },

  verifyResetPinOtp(
    baseUrl: string,
    payload: { phone: string; otp: string }
  ) {
    return request<OtpSetupTokenResponse>(baseUrl, '/auth/forgot-pin/verify-otp', {
      method: 'POST',
      body: payload,
    });
  },

  resetPin(
    baseUrl: string,
    payload: { setupToken: string; pin: string; confirmPin: string }
  ) {
    return request<AuthResponse>(baseUrl, '/auth/forgot-pin/reset', {
      method: 'POST',
      body: payload,
    });
  },

  logout(baseUrl: string, token: string) {
    return request<{ loggedOutAt: string }>(baseUrl, '/auth/logout', {
      method: 'POST',
      token,
    });
  },

  me(baseUrl: string, token: string) {
    return request<UserProfile>(baseUrl, '/wallet/me', { token });
  },

  contacts(baseUrl: string, token: string, query?: string) {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return request<ContactUser[]>(baseUrl, `/users/contacts${qs}`, { token });
  },

  checkBalance(baseUrl: string, token: string, pin: string) {
    return request<BalanceResponse>(baseUrl, '/wallet/balance-check', {
      method: 'POST',
      token,
      body: { pin },
    });
  },

  ledger(baseUrl: string, token: string) {
    return request<LedgerEntry[]>(baseUrl, '/wallet/ledger', { token });
  },

  p2pTransfer(
    baseUrl: string,
    token: string,
    payload: {
      recipientIdentifier: string;
      amount: number;
      pin: string;
      note?: string;
      paymentMethod?: PaymentMethod;
    },
    idempotencyKey = createIdempotencyKey()
  ) {
    return request<{
      txGroupId: string;
      balance: number;
      recipientName: string;
      amount: number;
      trustStatus?: string;
      paymentMethod?: PaymentMethod;
    }>(baseUrl, '/transfers/p2p', {
      method: 'POST',
      token,
      body: payload,
      idempotencyKey,
    });
  },

  getTransferTrustStatus(baseUrl: string, token: string, recipientIdentifier: string) {
    return request<TransferTrustStatusInfo>(
      baseUrl,
      `/transfers/trust/status?recipientIdentifier=${encodeURIComponent(recipientIdentifier)}`,
      { token }
    );
  },

  listVerificationRequests(baseUrl: string, token: string) {
    return request<VerificationRequestItem[]>(baseUrl, '/transfers/trust/requests', {
      token,
    });
  },

  verifySender(baseUrl: string, token: string, senderId: string) {
    return request<VerificationRequestItem>(
      baseUrl,
      `/transfers/trust/${encodeURIComponent(senderId)}/verify`,
      { method: 'POST', token }
    );
  },

  rejectSender(baseUrl: string, token: string, senderId: string) {
    return request<VerificationRequestItem>(
      baseUrl,
      `/transfers/trust/${encodeURIComponent(senderId)}/reject`,
      { method: 'POST', token }
    );
  },

  listSplits(baseUrl: string, token: string) {
    return request<SplitDetail[]>(baseUrl, '/splits', { token });
  },

  getSplit(baseUrl: string, token: string, splitId: string) {
    return request<SplitDetail>(baseUrl, `/splits/${encodeURIComponent(splitId)}`, { token });
  },

  createSplit(
    baseUrl: string,
    token: string,
    payload: {
      title: string;
      note?: string;
      splitType: SplitType;
      includeCreator: boolean;
      totalAmount: number;
      participantIds: string[];
      customShares?: Record<string, number>;
    },
    idempotencyKey = createIdempotencyKey()
  ) {
    return request<SplitDetail>(baseUrl, '/splits', {
      method: 'POST',
      token,
      body: payload,
      idempotencyKey,
    });
  },

  paySplit(
    baseUrl: string,
    token: string,
    splitId: string,
    pin: string,
    idempotencyKey = createIdempotencyKey()
  ) {
    return request<SplitDetail>(baseUrl, `/splits/${encodeURIComponent(splitId)}/pay`, {
      method: 'POST',
      token,
      body: { pin },
      idempotencyKey,
    });
  },

  increaseSplit(
    baseUrl: string,
    token: string,
    splitId: string,
    payload: { newTotalAmount: number; customShares?: Record<string, number>; note?: string },
    idempotencyKey = createIdempotencyKey()
  ) {
    return request<SplitDetail>(baseUrl, `/splits/${encodeURIComponent(splitId)}/increase`, {
      method: 'POST',
      token,
      body: payload,
      idempotencyKey,
    });
  },

  previewReduceSplit(
    baseUrl: string,
    token: string,
    splitId: string,
    payload: { newTotalAmount: number; customShares?: Record<string, number> }
  ) {
    return request<SolvencyPreview>(
      baseUrl,
      `/splits/${encodeURIComponent(splitId)}/reduce/preview`,
      {
        method: 'POST',
        token,
        body: payload,
      }
    );
  },

  reduceSplit(
    baseUrl: string,
    token: string,
    splitId: string,
    payload: {
      newTotalAmount: number;
      customShares?: Record<string, number>;
      pin: string;
      note?: string;
    },
    idempotencyKey = createIdempotencyKey()
  ) {
    return request<SplitDetail>(baseUrl, `/splits/${encodeURIComponent(splitId)}/reduce`, {
      method: 'POST',
      token,
      body: payload,
      idempotencyKey,
    });
  },

  previewDeleteSplit(baseUrl: string, token: string, splitId: string) {
    return request<SolvencyPreview>(
      baseUrl,
      `/splits/${encodeURIComponent(splitId)}/delete-preview`,
      { token }
    );
  },

  deleteSplit(
    baseUrl: string,
    token: string,
    splitId: string,
    pin: string,
    idempotencyKey = createIdempotencyKey()
  ) {
    return request<SplitDetail>(baseUrl, `/splits/${encodeURIComponent(splitId)}/delete`, {
      method: 'POST',
      token,
      body: { pin },
      idempotencyKey,
    });
  },

  listNotifications(baseUrl: string, token: string) {
    return request<NotificationItem[]>(baseUrl, '/notifications', { token });
  },

  markNotificationRead(baseUrl: string, token: string, notificationId: string) {
    return request<NotificationItem>(
      baseUrl,
      `/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'PATCH', token }
    );
  },

  markAllNotificationsRead(baseUrl: string, token: string) {
    return request<{ updated: number }>(baseUrl, '/notifications/read-all', {
      method: 'POST',
      token,
    });
  },
};
