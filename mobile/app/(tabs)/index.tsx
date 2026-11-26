import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { AvatarBadge } from '@/src/components/AvatarBadge';
import { LedgerRow } from '@/src/components/LedgerRow';
import { TransactionDetailModal } from '@/src/components/TransactionDetailModal';
import { UpiPinSheet } from '@/src/components/UpiPinSheet';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { ApiError, createIdempotencyKey, reconpayApi } from '@/src/lib/api';
import { formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { LedgerEntry, SplitDetail } from '@/src/types/api';

type PinAction = {
  kind: 'paySplit';
  split: SplitDetail;
  due: number;
  idempotencyKey: string;
};

export default function HomeDashboardScreen() {
  const { user, token, apiBaseUrl } = useAuth();
  const {
    contacts,
    splits,
    ledger,
    verificationRequests,
    unreadCount,
    wsConnected,
    isRefreshing,
    refreshAll,
    showToast,
    verifySender,
    rejectSender,
  } = useReconPay();

  const [searchQuery, setSearchQuery] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [selectedTx, setSelectedTx] = useState<LedgerEntry | null>(null);
  const [pinAction, setPinAction] = useState<PinAction | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [verifyingSenderId, setVerifyingSenderId] = useState<string | null>(null);

  const splitPulse = useMemo(() => {
    if (!user) return { youOwe: 0, owedToYou: 0 };
    let youOwe = 0;
    let owedToYou = 0;
    for (const split of splits) {
      if (split.status !== 'ACTIVE') continue;
      if (split.creatorId === user.id) {
        for (const p of split.participants) {
          if (!p.isCreator && p.amountDue > 0) owedToYou += p.amountDue;
        }
      } else {
        const me = split.participants.find((p) => p.userId === user.id);
        if (me && me.amountDue > 0) youOwe += me.amountDue;
      }
    }
    return { youOwe, owedToYou };
  }, [splits, user]);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.upiId.toLowerCase().includes(q)
    );
  }, [contacts, searchQuery]);

  const pendingActionSplits = useMemo(() => {
    if (!user) return [];
    return splits
      .filter((split) => split.status === 'ACTIVE')
      .map((split) => {
        const me = split.participants.find((p) => p.userId === user.id);
        return { split, me };
      })
      .filter((item) => item.me && !item.me.isCreator && item.me.amountDue > 0);
  }, [splits, user]);

  const pendingVerificationRequests = useMemo(
    () => verificationRequests.filter((item) => item.status === 'PENDING_VERIFICATION'),
    [verificationRequests]
  );

  const recentLedger = useMemo(() => ledger.slice(0, 4), [ledger]);

  if (!user) return null;

  const handleTrustAction = async (
    senderId: string,
    action: 'verify' | 'reject'
  ) => {
    setVerifyingSenderId(senderId);
    try {
      if (action === 'verify') {
        await verifySender(senderId);
      } else {
        await rejectSender(senderId);
      }
    } catch (err) {
      showToast({
        title: 'Action failed',
        body: err instanceof ApiError ? err.message : 'Unable to update sender verification',
        tone: 'warning',
      });
    } finally {
      setVerifyingSenderId(null);
    }
  };

  const openPaySplitPin = (split: SplitDetail, due: number) => {
    setPinError(null);
    setPinAction({
      kind: 'paySplit',
      split,
      due,
      idempotencyKey: createIdempotencyKey(),
    });
  };

  const handleCopyUpi = async () => {
    try {
      await Clipboard.setStringAsync(user.upiId);
      setCopiedUpi(true);
      showToast({ title: 'UPI ID copied', body: user.upiId, tone: 'info' });
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Clipboard API may be restricted in non-secure web contexts
    }
  };

  const handlePinSubmit = async (pin: string) => {
    if (!token || !pinAction) return;
    setPinSubmitting(true);
    setPinError(null);
    try {
      await reconpayApi.paySplit(
        apiBaseUrl,
        token,
        pinAction.split.id,
        pin,
        pinAction.idempotencyKey
      );
      setPinAction(null);
      showToast({
        title: 'Split paid',
        body: `Paid ${formatInr(pinAction.due)} for ${pinAction.split.title}`,
        tone: 'success',
        splitId: pinAction.split.id,
      });
      await refreshAll();
    } catch (err) {
      setPinError(err instanceof ApiError ? err.message : 'Verification failed');
    } finally {
      setPinSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={styles.scroll}
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => refreshAll().catch(() => {})}
            tintColor={Colors.googleBlue}
          />
        }
      >
        {/* Polished GPay Blue Hero Header */}
        <View style={styles.blueBanner} testID="home-blue-header">
          <View style={styles.topHeader}>
            <View style={styles.searchPill}>
              <AppIcon name="search" size={17} color={Colors.textSecondary} />
              <TextInput
                testID="home-search-input"
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Pay friends or @reconpay"
                placeholderTextColor={Colors.textTertiary}
                style={styles.searchInput}
              />
              {searchQuery.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  testID="home-search-clear"
                  onPress={() => setSearchQuery('')}
                >
                  <AppIcon name="close" size={15} color={Colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              testID="home-bell-btn"
              onPress={() => router.push('/(tabs)/notifications')}
              style={({ pressed }) => [
                styles.iconPillBtn,
                pressed ? styles.actionPressed : null,
              ]}
            >
              <AppIcon name="bell" size={19} color={Colors.white} />
              {unreadCount > 0 ? (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>{unreadCount}</Text>
                </View>
              ) : null}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Account & Security"
              testID="home-profile-btn"
              onPress={() => router.push('/profile')}
              style={({ pressed }) => [
                styles.profilePill,
                pressed ? styles.actionPressed : null,
              ]}
            >
              <AvatarBadge name={user.name} color={user.avatarColor} size={32} />
            </Pressable>
          </View>

          <View style={styles.identityStrip}>
            <View style={styles.identityLeft}>
              <Text style={styles.brandKicker} testID="home-brand-label">
                ReconPay
              </Text>
              <Text style={styles.greeting} testID="home-user-name">
                {user.name}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy UPI ID"
                onPress={handleCopyUpi}
                style={styles.upiChip}
              >
                <Text style={styles.upiSubtitle} testID="home-user-upi">
                  {`${user.upiId} • ${user.bankLabel}`}
                </Text>
                <AppIcon
                  name={copiedUpi ? 'check' : 'copy'}
                  size={13}
                  color={Colors.googleBlueTint}
                />
              </Pressable>
            </View>

            <View
              testID="ws-status-pill"
              style={[
                styles.wsBadge,
                {
                  backgroundColor: wsConnected
                    ? Colors.creditGreenBg
                    : Colors.pendingAmberBg,
                },
              ]}
            >
              <View
                style={[
                  styles.wsDot,
                  {
                    backgroundColor: wsConnected
                      ? Colors.creditGreen
                      : Colors.pendingAmber,
                  },
                ]}
              />
              <Text
                style={[
                  styles.wsLabel,
                  { color: wsConnected ? Colors.creditGreen : Colors.pendingAmber },
                ]}
              >
                {wsConnected ? 'Live Sync' : 'Connecting'}
              </Text>
            </View>
          </View>
        </View>

        {/* GPay Quick Actions & Bank Balance Card */}
        <View style={styles.heroCard}>
          <View style={styles.quickGrid}>
            <Pressable
              testID="action-scan-pay"
              accessibilityRole="button"
              onPress={() => router.push('/scan')}
              style={({ pressed }) => [styles.actionTile, pressed ? styles.actionPressed : null]}
            >
              <View style={styles.actionCircle}>
                <AppIcon name="qr-scan" size={20} color={Colors.googleBlue} />
              </View>
              <Text style={styles.actionLabel}>Scan &amp; Pay</Text>
            </Pressable>

            <Pressable
              testID="action-pay-phone"
              accessibilityRole="button"
              onPress={() => router.push('/pay')}
              style={({ pressed }) => [styles.actionTile, pressed ? styles.actionPressed : null]}
            >
              <View style={styles.actionCircle}>
                <AppIcon name="send" size={20} color={Colors.googleBlue} />
              </View>
              <Text style={styles.actionLabel}>Pay Phone / UPI</Text>
            </Pressable>

            <Pressable
              testID="action-new-split"
              accessibilityRole="button"
              onPress={() => router.push('/split/create')}
              style={({ pressed }) => [styles.actionTile, pressed ? styles.actionPressed : null]}
            >
              <View style={styles.actionCircle}>
                <AppIcon name="splits" size={20} color={Colors.googleBlue} />
              </View>
              <Text style={styles.actionLabel}>New Split</Text>
            </Pressable>

            <Pressable
              testID="action-check-balance"
              accessibilityRole="button"
              onPress={() => router.push('/balance')}
              style={({ pressed }) => [styles.actionTile, pressed ? styles.actionPressed : null]}
            >
              <View style={styles.actionCircle}>
                <AppIcon name="shield-check" size={20} color={Colors.googleBlue} />
              </View>
              <Text style={styles.actionLabel}>Check Balance</Text>
            </Pressable>
          </View>

          <Pressable
            testID="home-check-balance-row"
            accessibilityRole="button"
            onPress={() => router.push('/balance')}
            style={({ pressed }) => [styles.bankLinkRow, pressed ? styles.actionPressed : null]}
          >
            <View style={styles.bankLinkLeft}>
              <View style={styles.bankLinkIcon}>
                <AppIcon name="wallet" size={16} color={Colors.googleBlue} />
              </View>
              <View>
                <Text style={styles.bankLinkTitle}>Check bank balance</Text>
                <Text style={styles.bankLinkSub}>{user.bankLabel}</Text>
              </View>
            </View>
            <AppIcon name="chevron-right" size={18} color={Colors.googleBlue} />
          </Pressable>

          {splitPulse.youOwe > 0 || splitPulse.owedToYou > 0 ? (
            <Pressable
              testID="home-split-summary"
              accessibilityRole="button"
              onPress={() => router.push('/(tabs)/splits')}
              style={styles.splitPulseRow}
            >
              <View style={styles.splitPulseLeft}>
                <AppIcon name="splits" size={15} color={Colors.googleBlue} />
                <Text style={styles.splitPulseText}>
                  {splitPulse.youOwe > 0
                    ? `You owe ${formatInr(splitPulse.youOwe)}`
                    : 'All caught up on your dues'}
                  {splitPulse.owedToYou > 0
                    ? ` • Friends owe ${formatInr(splitPulse.owedToYou)}`
                    : ''}
                </Text>
              </View>
              <AppIcon name="chevron-right" size={16} color={Colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        {/* First-Time Sender Verification Requests */}
        {pendingVerificationRequests.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Verify First-Time Senders</Text>
              <Text style={styles.sectionBadge}>{pendingVerificationRequests.length}</Text>
            </View>
            <View style={styles.bannerList}>
              {pendingVerificationRequests.map((req) => {
                const busy = verifyingSenderId === req.senderId;
                return (
                  <View
                    key={req.id}
                    testID={`verify-banner-${req.senderPhone}`}
                    style={[styles.pendingBanner, styles.pendingBannerAmber]}
                  >
                    <AvatarBadge name={req.senderName} color={req.senderAvatarColor} size={38} />
                    <View style={styles.pendingBannerText}>
                      <Text style={styles.pendingBannerTitle} numberOfLines={1}>
                        {`${req.senderName} sent ₹1.00 trial`}
                      </Text>
                      <Text style={styles.pendingBannerSub} numberOfLines={1}>
                        {`${req.senderPhone} • Approve to unlock full payments`}
                      </Text>
                    </View>
                    <View style={styles.verifyActionGroup}>
                      <Pressable
                        testID={`verify-sender-btn-${req.senderPhone}`}
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => handleTrustAction(req.senderId, 'verify')}
                        style={styles.verifyApproveBtn}
                      >
                        <Text style={styles.verifyApproveText}>
                          {busy ? '...' : 'Verify'}
                        </Text>
                      </Pressable>
                      <Pressable
                        testID={`reject-sender-btn-${req.senderPhone}`}
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => handleTrustAction(req.senderId, 'reject')}
                        style={styles.verifyRejectBtn}
                      >
                        <Text style={styles.verifyRejectText}>Block</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Pending Split Requests Banner */}
        {pendingActionSplits.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Pending Split Requests</Text>
              <Text style={styles.sectionBadge}>{pendingActionSplits.length}</Text>
            </View>
            <View style={styles.bannerList}>
              {pendingActionSplits.map(({ split, me }) => {
                if (!me) return null;
                const isDelta = me.status === 'PARTIAL_PENDING';
                return (
                  <View
                    key={split.id}
                    testID={`pending-banner-${split.id}`}
                    style={[
                      styles.pendingBanner,
                      isDelta ? styles.pendingBannerAmber : null,
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push(`/split/${split.id}`)}
                      style={styles.pendingBannerText}
                    >
                      <Text style={styles.pendingBannerTitle} numberOfLines={1}>
                        {isDelta
                          ? `${split.creatorName} updated ${split.title}: Pay ${formatInr(me.amountDue)} more`
                          : `${split.creatorName} split "${split.title}" (v${split.version})`}
                      </Text>
                      <Text style={styles.pendingBannerSub}>
                        {isDelta
                          ? `Already paid ${formatInr(me.amountPaid)} of ${formatInr(me.shareAmount)}`
                          : `Your share: ${formatInr(me.shareAmount)}`}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      testID={`quick-pay-split-${split.id}`}
                      onPress={() => openPaySplitPin(split, me.amountDue)}
                      style={styles.payNowBtn}
                    >
                      <Text style={styles.payNowText}>{`Pay ${formatInr(me.amountDue)}`}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* GPay People Grid */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>People</Text>
            <Text style={styles.sectionSub}>Tap to pay or transfer</Text>
          </View>
          {filteredContacts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No matching contacts found.</Text>
              {/^(?:\d{10}|.+@.+)$/.test(searchQuery.trim()) ? (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/pay',
                      params: { recipient: searchQuery.trim() },
                    })
                  }
                  style={styles.directPayPill}
                >
                  <AppIcon name="send" size={14} color={Colors.white} />
                  <Text style={styles.directPayText}>
                    {`Pay ${searchQuery.trim()}`}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.peopleGrid}>
              {filteredContacts.map((person) => (
                <Pressable
                  key={person.id}
                  testID={`person-avatar-${person.phone}`}
                  onPress={() =>
                    router.push({
                      pathname: '/pay',
                      params: { recipient: person.upiId, name: person.name },
                    })
                  }
                  style={({ pressed }) => [
                    styles.personItem,
                    pressed ? styles.actionPressed : null,
                  ]}
                >
                  <AvatarBadge name={person.name} color={person.avatarColor} size={52} />
                  <Text style={styles.personName} numberOfLines={1}>
                    {person.name.split(' ')[0]}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Recent Ledger Activity */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Transactions</Text>
            <Pressable onPress={() => router.push('/(tabs)/history')}>
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          </View>
          {recentLedger.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No transactions recorded yet.</Text>
            </View>
          ) : (
            <View style={styles.ledgerList}>
              {recentLedger.map((entry) => (
                <LedgerRow
                  key={entry.id}
                  entry={entry}
                  onPress={() => setSelectedTx(entry)}
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <UpiPinSheet
        visible={pinAction !== null}
        title={pinAction ? `Pay ${pinAction.split.title}` : ''}
        subtitle={
          pinAction
            ? `To ${pinAction.split.creatorName} (${pinAction.split.creatorUpiId})`
            : ''
        }
        amount={pinAction ? pinAction.due : undefined}
        bankLabel={user.bankLabel}
        errorMessage={pinError}
        submitting={pinSubmitting}
        onClose={() => {
          if (!pinSubmitting) setPinAction(null);
        }}
        onSubmitPin={handlePinSubmit}
      />

      <TransactionDetailModal
        entry={selectedTx}
        onClose={() => setSelectedTx(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  scroll: {
    flex: 1,
  },
  container: {
    padding: 16,
    paddingTop: 24,
    paddingBottom: 36,
    gap: 16,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  blueBanner: {
    backgroundColor: Colors.googleBlue,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    paddingHorizontal: 18,
    paddingTop: 28,
    paddingBottom: 24,
    minHeight: 190,
    justifyContent: 'space-between',
    gap: 20,
    boxShadow: Shadows.elevated,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchPill: {
    flex: 1,
    height: 42,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: Colors.textPrimary,
  },
  iconPillBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.debitRed,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Colors.white,
  },
  bellBadgeText: {
    color: Colors.white,
    fontSize: 10,
    fontWeight: '800',
  },
  profilePill: {
    padding: 2,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.75)',
    backgroundColor: Colors.surface,
  },
  identityStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  identityLeft: {
    flex: 1,
    gap: 3,
  },
  brandKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: Colors.googleBlueSoft,
  },
  greeting: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.white,
  },
  upiChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  upiSubtitle: {
    fontSize: 12,
    color: Colors.googleBlueTint,
    fontWeight: '600',
  },
  wsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  wsDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  wsLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  heroCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 16,
    boxShadow: Shadows.card,
  },
  quickGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  actionTile: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderRadius: Radii.md,
  },
  actionPressed: {
    opacity: 0.72,
  },
  actionCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  bankLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.canvas,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bankLinkLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bankLinkIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bankLinkTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  bankLinkSub: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  splitPulseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  splitPulseLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  splitPulseText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.googleBlueDark,
    fontVariant: ['tabular-nums'],
  },
  directPayPill: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.googleBlue,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  directPayText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  section: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  sectionSub: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  sectionBadge: {
    backgroundColor: Colors.googleBlue,
    color: Colors.white,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  seeAll: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.googleBlue,
  },
  bannerList: {
    gap: 8,
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.googleBlueSoft,
    padding: 12,
  },
  pendingBannerAmber: {
    backgroundColor: Colors.pendingAmberBg,
    borderColor: '#FAD26B',
  },
  pendingBannerText: {
    flex: 1,
    gap: 2,
  },
  pendingBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  pendingBannerSub: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  payNowBtn: {
    backgroundColor: Colors.googleBlue,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  payNowText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  verifyActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  verifyApproveBtn: {
    backgroundColor: Colors.creditGreen,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  verifyApproveText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  verifyRejectBtn: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.debitRed,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  verifyRejectText: {
    color: Colors.debitRed,
    fontSize: 12,
    fontWeight: '700',
  },
  peopleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    boxShadow: Shadows.card,
  },
  personItem: {
    width: '21%',
    minWidth: 68,
    alignItems: 'center',
    gap: 6,
  },
  personName: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  ledgerList: {
    gap: 8,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
});
