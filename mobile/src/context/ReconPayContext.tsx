import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/src/context/AuthContext';
import { reconpayApi } from '@/src/lib/api';
import { ReconPayWebSocketClient } from '@/src/lib/ws';
import type {
  ContactUser,
  LedgerEntry,
  NotificationItem,
  RealtimeEvent,
  SplitDetail,
  VerificationRequestItem,
} from '@/src/types/api';

export interface ToastMessage {
  id: string;
  notificationId?: string;
  title: string;
  body: string;
  tone: 'info' | 'success' | 'warning';
  splitId?: string;
  notificationType?: string;
}

interface ReconPayContextValue {
  contacts: ContactUser[];
  splits: SplitDetail[];
  ledger: LedgerEntry[];
  notifications: NotificationItem[];
  verificationRequests: VerificationRequestItem[];
  pendingVerificationCount: number;
  trustVersion: number;
  unreadCount: number;
  wsConnected: boolean;
  isRefreshing: boolean;
  toast: ToastMessage | null;
  toastQueueCount: number;
  dismissToast: () => void;
  showToast: (toast: Omit<ToastMessage, 'id'> & { id?: string }) => void;
  refreshAll: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  verifySender: (senderId: string) => Promise<void>;
  rejectSender: (senderId: string) => Promise<void>;
}

function resolveNotificationTone(item: NotificationItem): ToastMessage['tone'] {
  const upperType = item.type.toUpperCase();
  const lowerMsg = item.message.toLowerCase();
  if (
    upperType === 'P2P_RECEIVED' ||
    upperType === 'SPLIT_PAYMENT' ||
    upperType === 'SPLIT_SETTLED' ||
    upperType === 'SENDER_VERIFIED' ||
    lowerMsg.includes('refund')
  ) {
    return 'success';
  }
  if (
    upperType === 'SPLIT_INCREASED' ||
    upperType === 'FIRST_PAY_VERIFY_REQ' ||
    upperType === 'SENDER_REJECTED'
  ) {
    return 'warning';
  }
  return 'info';
}

function toastFromNotification(item: NotificationItem): Omit<ToastMessage, 'id'> & { id: string } {
  return {
    id: item.id,
    notificationId: item.id,
    title: item.title,
    body: item.message,
    tone: resolveNotificationTone(item),
    splitId: item.splitId ?? undefined,
    notificationType: item.type,
  };
}

const ReconPayContext = createContext<ReconPayContextValue | null>(null);

export function ReconPayProvider({ children }: { children: React.ReactNode }) {
  const { token, apiBaseUrl, user, refreshMe, setBalanceLocally } = useAuth();
  const [contacts, setContacts] = useState<ContactUser[]>([]);
  const [splits, setSplits] = useState<SplitDetail[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [verificationRequests, setVerificationRequests] = useState<VerificationRequestItem[]>([]);
  const [trustVersion, setTrustVersion] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastQueue, setToastQueue] = useState<ToastMessage[]>([]);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const initialSyncDoneRef = useRef(false);
  const wasWsConnectedRef = useRef(false);

  const dismissToast = useCallback(() => {
    setToastQueue((prev) => prev.slice(1));
  }, []);

  const showToast = useCallback((next: Omit<ToastMessage, 'id'> & { id?: string }) => {
    const toastId = next.id ?? `${Date.now()}-${Math.random()}`;
    setToastQueue((prev) => {
      const duplicate = prev.some(
        (t) =>
          (next.notificationId && t.notificationId === next.notificationId) ||
          t.id === toastId
      );
      if (duplicate) return prev;
      return [...prev, { ...next, id: toastId }];
    });
  }, []);

  const toast = toastQueue[0] ?? null;
  const activeToastId = toast?.id ?? null;

  useEffect(() => {
    if (!activeToastId) return;
    const timer = setTimeout(() => {
      setToastQueue((prev) => prev.slice(1));
    }, 5500);
    return () => clearTimeout(timer);
  }, [activeToastId]);

  const refreshAll = useCallback(async () => {
    if (!token) return;
    setIsRefreshing(true);
    try {
      const [contactsRes, splitsRes, ledgerRes, notifRes, trustReqRes] = await Promise.all([
        reconpayApi.contacts(apiBaseUrl, token),
        reconpayApi.listSplits(apiBaseUrl, token),
        reconpayApi.ledger(apiBaseUrl, token),
        reconpayApi.listNotifications(apiBaseUrl, token),
        reconpayApi.listVerificationRequests(apiBaseUrl, token),
      ]);
      setContacts(contactsRes);
      setSplits(splitsRes);
      setLedger(ledgerRes);
      setNotifications(notifRes);
      setVerificationRequests(trustReqRes);

      if (!initialSyncDoneRef.current) {
        notifRes.forEach((n) => seenNotifIdsRef.current.add(n.id));
        initialSyncDoneRef.current = true;
      } else {
        const unseenUnread = [...notifRes]
          .reverse()
          .filter((n) => !n.isRead && !seenNotifIdsRef.current.has(n.id));
        for (const item of unseenUnread) {
          seenNotifIdsRef.current.add(item.id);
          showToast(toastFromNotification(item));
        }
      }

      await refreshMe();
    } finally {
      setIsRefreshing(false);
    }
  }, [apiBaseUrl, refreshMe, showToast, token]);

  useEffect(() => {
    if (!token || !user) {
      setContacts([]);
      setSplits([]);
      setLedger([]);
      setNotifications([]);
      setVerificationRequests([]);
      setTrustVersion(0);
      setToastQueue([]);
      setWsConnected(false);
      seenNotifIdsRef.current.clear();
      initialSyncDoneRef.current = false;
      wasWsConnectedRef.current = false;
      return;
    }

    refreshAll().catch(() => {
      // Initial load failure will be shown on screen pull-to-refresh
    });

    const handleRealtimeEvent = (evt: RealtimeEvent) => {
      const p = evt.payload;
      if (evt.event === 'wallet:updated') {
        if (typeof p.newBalance === 'number') {
          setBalanceLocally(p.newBalance);
        }
        const entry = p.latestLedgerEntry as LedgerEntry | undefined;
        if (entry?.id) {
          setLedger((prev) => {
            const exists = prev.some((item) => item.id === entry.id);
            return exists ? prev : [entry, ...prev];
          });
        }
      } else if (evt.event === 'notification:created') {
        const notif = p as unknown as NotificationItem;
        if (notif?.id) {
          const alreadySeen = seenNotifIdsRef.current.has(notif.id);
          seenNotifIdsRef.current.add(notif.id);
          setNotifications((prev) =>
            prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]
          );
          if (!alreadySeen && !notif.isRead) {
            showToast(toastFromNotification(notif));
          }
        }
      } else if (evt.event === 'trust:updated') {
        setTrustVersion((v) => v + 1);
      }

      // Synchronize full split/notification/ledger state cleanly
      refreshAll().catch(() => {});
    };

    const client = new ReconPayWebSocketClient(
      apiBaseUrl,
      token,
      handleRealtimeEvent,
      setWsConnected
    );
    client.connect();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshAll().catch(() => {});
      }
    });

    return () => {
      sub.remove();
      client.disconnect();
    };
  }, [apiBaseUrl, refreshAll, setBalanceLocally, showToast, token, user?.id]);

  // Catch up any notifications sent while WebSocket was disconnected or reconnecting
  useEffect(() => {
    if (!token || !user) return;
    if (wsConnected) {
      if (wasWsConnectedRef.current) {
        refreshAll().catch(() => {});
      }
      wasWsConnectedRef.current = true;
      return;
    }
    const timer = setInterval(() => {
      refreshAll().catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [refreshAll, token, user?.id, wsConnected]);

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!token) return;
      const updated = await reconpayApi.markNotificationRead(apiBaseUrl, token, id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? updated : n)));
    },
    [apiBaseUrl, token]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!token) return;
    await reconpayApi.markAllNotificationsRead(apiBaseUrl, token);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, [apiBaseUrl, token]);

  const verifySender = useCallback(
    async (senderId: string) => {
      if (!token) return;
      const updated = await reconpayApi.verifySender(apiBaseUrl, token, senderId);
      setVerificationRequests((prev) =>
        prev.map((item) => (item.senderId === senderId ? updated : item))
      );
      setTrustVersion((v) => v + 1);
      showToast({
        title: `${updated.senderName} verified`,
        body: `${updated.senderName} can now send full amounts to you.`,
        tone: 'success',
      });
      await refreshAll();
    },
    [apiBaseUrl, refreshAll, showToast, token]
  );

  const rejectSender = useCallback(
    async (senderId: string) => {
      if (!token) return;
      const updated = await reconpayApi.rejectSender(apiBaseUrl, token, senderId);
      setVerificationRequests((prev) =>
        prev.map((item) => (item.senderId === senderId ? updated : item))
      );
      setTrustVersion((v) => v + 1);
      showToast({
        title: `Declined ${updated.senderName}`,
        body: 'Sender remains blocked from higher manual transfers.',
        tone: 'warning',
      });
      await refreshAll();
    },
    [apiBaseUrl, refreshAll, showToast, token]
  );

  const unreadCount = useMemo(
    () => notifications.reduce((acc, item) => (item.isRead ? acc : acc + 1), 0),
    [notifications]
  );

  const pendingVerificationCount = useMemo(
    () =>
      verificationRequests.filter((item) => item.status === 'PENDING_VERIFICATION').length,
    [verificationRequests]
  );

  return (
    <ReconPayContext.Provider
      value={{
        contacts,
        splits,
        ledger,
        notifications,
        verificationRequests,
        pendingVerificationCount,
        trustVersion,
        unreadCount,
        wsConnected,
        isRefreshing,
        toast,
        toastQueueCount: toastQueue.length,
        dismissToast,
        showToast,
        refreshAll,
        markNotificationRead,
        markAllNotificationsRead,
        verifySender,
        rejectSender,
      }}
    >
      {children}
    </ReconPayContext.Provider>
  );
}

export function useReconPay(): ReconPayContextValue {
  const ctx = useContext(ReconPayContext);
  if (!ctx) {
    throw new Error('useReconPay must be used inside ReconPayProvider');
  }
  return ctx;
}
