import { router } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { AvatarBadge } from '@/src/components/AvatarBadge';
import { useReconPay } from '@/src/context/ReconPayContext';
import { formatDateTime } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

export default function NotificationsScreen() {
  const {
    notifications,
    verificationRequests,
    unreadCount,
    isRefreshing,
    refreshAll,
    markNotificationRead,
    markAllNotificationsRead,
    verifySender,
    rejectSender,
  } = useReconPay();

  const [busySenderId, setBusySenderId] = useState<string | null>(null);
  const pendingVerifications = verificationRequests.filter(
    (r) => r.status === 'PENDING_VERIFICATION'
  );

  const handleVerify = async (senderId: string) => {
    setBusySenderId(senderId);
    try {
      await verifySender(senderId);
    } finally {
      setBusySenderId(null);
    }
  };

  const handleReject = async (senderId: string) => {
    setBusySenderId(senderId);
    try {
      await rejectSender(senderId);
    } finally {
      setBusySenderId(null);
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.subtitle}>Real-time WebSocket activity feed</Text>
        </View>
        {unreadCount > 0 ? (
          <Pressable
            onPress={() => markAllNotificationsRead().catch(() => {})}
            style={styles.markAllBtn}
          >
            <Text style={styles.markAllText}>Mark all read</Text>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListHeaderComponent={
          pendingVerifications.length > 0 ? (
            <View style={styles.verifySection}>
              <Text style={styles.verifyHeading}>First-Time Sender Verification</Text>
              {pendingVerifications.map((req) => {
                const disabled = busySenderId === req.senderId;
                return (
                  <View
                    key={req.id}
                    testID={`notif-verify-card-${req.senderPhone}`}
                    style={styles.verifyCard}
                  >
                    <View style={styles.verifyTop}>
                      <AvatarBadge
                        name={req.senderName}
                        color={req.senderAvatarColor}
                        size={38}
                      />
                      <View style={styles.verifyTextCol}>
                        <Text style={styles.verifyTitle}>
                          {`${req.senderName} sent ₹1.00 trial payment`}
                        </Text>
                        <Text style={styles.verifySub}>
                          {`${req.senderUpiId} • Confirm authentic to unlock large manual transfers`}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.verifyActions}>
                      <Pressable
                        testID={`notif-verify-btn-${req.senderPhone}`}
                        disabled={disabled}
                        onPress={() => void handleVerify(req.senderId)}
                        style={({ pressed }) => [styles.verifyBtn, pressed ? styles.pressed : null]}
                      >
                        <AppIcon name="shield-check" size={14} color={Colors.white} />
                        <Text style={styles.verifyBtnText}>Verify Authentic</Text>
                      </Pressable>
                      <Pressable
                        testID={`notif-reject-btn-${req.senderPhone}`}
                        disabled={disabled}
                        onPress={() => void handleReject(req.senderId)}
                        style={({ pressed }) => [styles.rejectBtn, pressed ? styles.pressed : null]}
                      >
                        <Text style={styles.rejectBtnText}>Decline</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => refreshAll().catch(() => {})}
            tintColor={Colors.googleBlue}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              if (!item.isRead) {
                markNotificationRead(item.id).catch(() => {});
              }
              if (item.splitId) {
                router.push(`/split/${item.splitId}`);
              }
            }}
            style={[styles.card, !item.isRead ? styles.cardUnread : null]}
          >
            <View style={styles.iconWrap}>
              <AppIcon
                name={
                  item.type.includes('REFUND') || item.type.includes('RECEIVED')
                    ? 'wallet'
                    : item.type.includes('VERIFY')
                      ? 'shield-check'
                      : 'bell'
                }
                size={18}
                color={
                  item.type === 'FIRST_PAY_VERIFY_REQ'
                    ? Colors.pendingAmber
                    : item.type === 'SENDER_VERIFIED'
                      ? Colors.creditGreen
                      : Colors.googleBlue
                }
              />
            </View>
            <View style={styles.textCol}>
              <View style={styles.titleRow}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                {!item.isRead ? <View style={styles.unreadDot} /> : null}
              </View>
              <Text style={styles.cardBody}>{item.message}</Text>
              <Text style={styles.cardTime}>{formatDateTime(item.createdAt)}</Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <View style={styles.emptyIconCircle}>
              <AppIcon name="bell" size={24} color={Colors.googleBlue} />
            </View>
            <Text style={styles.emptyTitle}>All caught up</Text>
            <Text style={styles.emptyText}>
              Payment alerts, sender verifications, split requests, and refund confirmations appear here in real time.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.canvas,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  markAllBtn: {
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  markAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.googleBlue,
  },
  listContent: {
    padding: 16,
    paddingTop: 4,
    paddingBottom: 32,
  },
  verifySection: {
    gap: 8,
    marginBottom: 14,
  },
  verifyHeading: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.pendingAmber,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  verifyCard: {
    backgroundColor: Colors.pendingAmberBg,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: '#F3D299',
    padding: 14,
    gap: 12,
    boxShadow: Shadows.card,
  },
  verifyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  verifyTextCol: {
    flex: 1,
    gap: 2,
  },
  verifyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  verifySub: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 17,
  },
  verifyActions: {
    flexDirection: 'row',
    gap: 8,
  },
  verifyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: Radii.pill,
    backgroundColor: Colors.creditGreen,
  },
  verifyBtnText: {
    color: Colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  rejectBtn: {
    paddingHorizontal: 16,
    height: 38,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtnText: {
    color: Colors.debitRed,
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: Colors.surface,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
  },
  cardUnread: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlueSoft,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.googleBlue,
  },
  cardBody: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  cardTime: {
    fontSize: 11,
    color: Colors.textTertiary,
  },
  emptyBox: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  emptyText: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
