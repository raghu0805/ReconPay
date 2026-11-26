import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { PaymentSuccessScreen } from '@/src/components/PaymentSuccessScreen';
import { SolvencyWarningCard } from '@/src/components/SolvencyWarningCard';
import { UpiPinSheet } from '@/src/components/UpiPinSheet';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { ApiError, createIdempotencyKey, reconpayApi } from '@/src/lib/api';
import { formatDateTime, formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { SolvencyPreview, SplitDetail } from '@/src/types/api';

type SplitPinAction =
  | { kind: 'pay'; due: number; idempotencyKey: string }
  | {
      kind: 'reduce';
      newTotal: number;
      refundOwed: number;
      recipientName: string;
      recipientSummary: string;
      idempotencyKey: string;
    }
  | {
      kind: 'delete';
      refundOwed: number;
      recipientName: string;
      recipientSummary: string;
      idempotencyKey: string;
    };

interface SplitCelebrationReceipt {
  variant: 'payment' | 'refund';
  recipientName: string;
  subtitleLabel?: string;
  amount: number;
  balance: number;
  txGroupId: string;
  note?: string;
}

export default function SplitDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, token, apiBaseUrl, setBalanceLocally } = useAuth();
  const { splits, refreshAll, showToast } = useReconPay();

  const [split, setSplit] = useState<SplitDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [increaseInput, setIncreaseInput] = useState('');
  const [reduceInput, setReduceInput] = useState('');
  const [reduceCustomInputs, setReduceCustomInputs] = useState<Record<string, string>>({});
  const [increaseCustomInputs, setIncreaseCustomInputs] = useState<Record<string, string>>({});
  const [solvencyPreview, setSolvencyPreview] = useState<SolvencyPreview | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [pinAction, setPinAction] = useState<SplitPinAction | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SplitCelebrationReceipt | null>(null);

  const loadSplit = useCallback(async () => {
    if (!token || !id) return;
    try {
      const data = await reconpayApi.getSplit(apiBaseUrl, token, String(id));
      setSplit(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, id, token]);

  useEffect(() => {
    void loadSplit();
  }, [loadSplit]);

  // Also reflect live context refreshes triggered by WebSocket events
  useEffect(() => {
    const updated = splits.find((s) => s.id === id);
    if (updated) {
      setSplit(updated);
    }
  }, [id, splits]);

  if (loading || !split || !user) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.googleBlue} />
      </View>
    );
  }

  const isCreator = split.creatorId === user.id;
  const meParticipant = split.participants.find((p) => p.userId === user.id);
  const canPay =
    split.status === 'ACTIVE' &&
    meParticipant !== undefined &&
    !meParticipant.isCreator &&
    meParticipant.amountDue > 0;
  const canModify = isCreator && split.status !== 'DELETED';

  const buildCustomShareMap = (inputs: Record<string, string>) => {
    if (split.splitType !== 'CUSTOM') return undefined;
    const out: Record<string, number> = {};
    for (const p of split.participants) {
      if (!p.isCreator || split.includeCreator) {
        const val = Number(inputs[p.userId] ?? p.shareAmount);
        out[p.userId] = Number.isFinite(val) ? Number(val.toFixed(2)) : 0;
      }
    }
    return out;
  };

  const handleIncrease = async () => {
    if (!token) return;
    setActionError(null);
    const nextTotal = Number(increaseInput);
    if (!Number.isFinite(nextTotal) || nextTotal <= split.totalAmount) {
      setActionError(`Enter a total greater than ${formatInr(split.totalAmount)}`);
      return;
    }
    setBusyAction(true);
    try {
      const updated = await reconpayApi.increaseSplit(
        apiBaseUrl,
        token,
        split.id,
        {
          newTotalAmount: Number(nextTotal.toFixed(2)),
          customShares: buildCustomShareMap(increaseCustomInputs),
        },
        createIdempotencyKey()
      );
      setSplit(updated);
      setIncreaseInput('');
      setSolvencyPreview(null);
      await refreshAll();
      showToast({
        title: `Split updated to v${updated.version}`,
        body: 'Participants notified for remaining delta only (no auto-debit).',
        tone: 'info',
        splitId: updated.id,
      });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to increase split');
    } finally {
      setBusyAction(false);
    }
  };

  const handlePreviewReduce = async () => {
    if (!token) return;
    setActionError(null);
    const nextTotal = Number(reduceInput);
    if (!Number.isFinite(nextTotal) || nextTotal <= 0 || nextTotal >= split.totalAmount) {
      setActionError(`Enter a total strictly less than ${formatInr(split.totalAmount)}`);
      return;
    }
    setBusyAction(true);
    try {
      const preview = await reconpayApi.previewReduceSplit(apiBaseUrl, token, split.id, {
        newTotalAmount: Number(nextTotal.toFixed(2)),
        customShares: buildCustomShareMap(reduceCustomInputs),
      });
      setSolvencyPreview(preview);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to preview reduction');
    } finally {
      setBusyAction(false);
    }
  };

  const handlePreviewDelete = async () => {
    if (!token) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const preview = await reconpayApi.previewDeleteSplit(apiBaseUrl, token, split.id);
      setSolvencyPreview(preview);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to preview deletion');
    } finally {
      setBusyAction(false);
    }
  };

  const handlePinSubmit = async (pin: string) => {
    if (!token || !pinAction) return;
    setPinSubmitting(true);
    setPinError(null);
    try {
      let updated: SplitDetail;
      if (pinAction.kind === 'pay') {
        updated = await reconpayApi.paySplit(
          apiBaseUrl,
          token,
          split.id,
          pin,
          pinAction.idempotencyKey
        );
      } else if (pinAction.kind === 'reduce') {
        updated = await reconpayApi.reduceSplit(
          apiBaseUrl,
          token,
          split.id,
          {
            newTotalAmount: pinAction.newTotal,
            customShares: buildCustomShareMap(reduceCustomInputs),
            pin,
          },
          pinAction.idempotencyKey
        );
        setReduceInput('');
        setSolvencyPreview(null);
      } else {
        updated = await reconpayApi.deleteSplit(
          apiBaseUrl,
          token,
          split.id,
          pin,
          pinAction.idempotencyKey
        );
        setSolvencyPreview(null);
      }
      setSplit(updated);
      setPinAction(null);
      if (pinAction.kind === 'pay') {
        const nextBalance = Number(Math.max(0, user.balance - pinAction.due).toFixed(2));
        setBalanceLocally(nextBalance);
        setReceipt({
          variant: 'payment',
          recipientName: updated.creatorName,
          subtitleLabel: `Paid to ${updated.creatorName}`,
          amount: pinAction.due,
          balance: nextBalance,
          txGroupId: updated.id,
          note: `${updated.title} • v${updated.version} split share`,
        });
      } else if (pinAction.refundOwed > 0) {
        const nextBalance = Number(Math.max(0, user.balance - pinAction.refundOwed).toFixed(2));
        setBalanceLocally(nextBalance);
        setReceipt({
          variant: 'refund',
          recipientName: pinAction.recipientName,
          subtitleLabel: pinAction.recipientSummary,
          amount: pinAction.refundOwed,
          balance: nextBalance,
          txGroupId: updated.id,
          note:
            pinAction.kind === 'reduce'
              ? `${updated.title} • Reduced to v${updated.version}`
              : `${updated.title} • Split cancelled & refunded`,
        });
      } else {
        showToast({
          title:
            pinAction.kind === 'reduce' ? `Reduced to v${updated.version}` : 'Split deleted',
          body: updated.title,
          tone: 'info',
          splitId: updated.id,
        });
      }
      await refreshAll();
    } catch (err) {
      setPinError(err instanceof ApiError ? err.message : 'Action failed');
    } finally {
      setPinSubmitting(false);
    }
  };

  if (receipt) {
    return (
      <PaymentSuccessScreen
        variant={receipt.variant}
        recipientName={receipt.recipientName}
        subtitleLabel={receipt.subtitleLabel}
        amount={receipt.amount}
        txGroupId={receipt.txGroupId}
        balance={receipt.balance}
        note={receipt.note}
        onDone={() => setReceipt(null)}
      />
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={styles.scroll}
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadSplit();
            }}
            tintColor={Colors.googleBlue}
          />
        }
      >
        {/* Hero Summary Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.heroTitleCol}>
              <View style={styles.titleRow}>
                <Text style={styles.title} testID="split-detail-title">
                  {split.title}
                </Text>
                <View style={styles.versionBadge}>
                  <Text style={styles.versionText} testID="split-detail-version">
                    {`v${split.version}`}
                  </Text>
                </View>
              </View>
              <Text style={styles.subText}>
                {`Created by ${split.creatorName} (${split.creatorUpiId})`}
              </Text>
            </View>
            <View style={styles.statusBadge}>
              <Text style={styles.statusText} testID="split-detail-status">
                {split.status}
              </Text>
            </View>
          </View>

          <View style={styles.totalRow}>
            <View>
              <Text style={styles.totalCaption}>Total Split Amount</Text>
              <Text style={styles.totalValue} testID="split-detail-total">
                {formatInr(split.totalAmount)}
              </Text>
            </View>
            <View style={styles.typePill}>
              <Text style={styles.typeText}>{split.splitType}</Text>
            </View>
          </View>

          {(() => {
            const collected = split.participants.reduce((sum, p) => sum + p.amountPaid, 0);
            const pct =
              split.totalAmount > 0
                ? Math.min(100, Math.round((collected / split.totalAmount) * 100))
                : 0;
            const barColor =
              split.status === 'DELETED'
                ? Colors.debitRed
                : split.status === 'SETTLED' || pct >= 100
                  ? Colors.creditGreen
                  : Colors.googleBlue;
            return (
              <View style={styles.progressSection} testID="split-progress-bar">
                <View style={styles.progressLabels}>
                  <Text style={styles.progressLeft}>
                    {`Collected ${formatInr(collected)} of ${formatInr(split.totalAmount)}`}
                  </Text>
                  <Text style={[styles.progressPct, { color: barColor }]}>
                    {split.status === 'DELETED' ? 'Cancelled' : `${pct}% settled`}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${pct}%`, backgroundColor: barColor },
                    ]}
                  />
                </View>
              </View>
            );
          })()}

          {canPay && meParticipant ? (
            <Pressable
              testID="split-pay-due-btn"
              onPress={() => {
                setPinError(null);
                setPinAction({
                  kind: 'pay',
                  due: meParticipant.amountDue,
                  idempotencyKey: createIdempotencyKey(),
                });
              }}
              style={({ pressed }) => [styles.payBtn, pressed ? styles.payBtnPressed : null]}
            >
              <AppIcon name="shield-check" size={18} color={Colors.white} />
              <Text style={styles.payBtnText}>
                {meParticipant.status === 'PARTIAL_PENDING'
                  ? `Pay Remaining Delta ${formatInr(meParticipant.amountDue)}`
                  : `Pay Your Share ${formatInr(meParticipant.amountDue)}`}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Participants Checklist */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Participants</Text>
          {split.participants.map((p) => (
            <View key={p.id} style={styles.participantRow} testID={`participant-row-${p.userId}`}>
              <AvatarBadge
                name={p.name}
                color={p.avatarColor}
                size={38}
                showCreatorDot={p.isCreator}
              />
              <View style={styles.participantMeta}>
                <Text style={styles.participantName}>
                  {p.name}
                  {p.userId === user.id ? ' (You)' : ''}
                </Text>
                <Text style={styles.participantSub}>
                  {`Share ${formatInr(p.shareAmount)} • Paid ${formatInr(p.amountPaid)}`}
                </Text>
              </View>
              <View style={styles.participantRight}>
                <Text
                  style={[
                    styles.participantStatus,
                    {
                      color:
                        p.status === 'PAID' || p.status === 'REFUNDED'
                          ? Colors.creditGreen
                          : p.status === 'PARTIAL_PENDING'
                            ? Colors.pendingAmber
                            : p.status === 'CANCELLED'
                              ? Colors.debitRed
                              : Colors.googleBlue,
                    },
                  ]}
                  testID={`participant-status-${p.userId}`}
                >
                  {p.status}
                </Text>
                {p.amountDue > 0 ? (
                  <Text style={styles.dueText}>{`Due ${formatInr(p.amountDue)}`}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>

        {/* Creator Reconciliation Controls */}
        {canModify ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Reconcile Split (Creator Controls)</Text>
            <Text style={styles.ruleHint}>
              Increases ask paid friends only for the extra difference. Reductions and deletions pass a Solvency Gate and require your UPI PIN.
            </Text>

            {/* Increase */}
            <View style={styles.subPanel}>
              <Text style={styles.subPanelTitle}>Increase Split (Consent-First)</Text>
              <View style={styles.inlineRow}>
                <TextInput
                  testID="increase-total-input"
                  value={increaseInput}
                  onChangeText={setIncreaseInput}
                  keyboardType="decimal-pad"
                  placeholder={`> ${split.totalAmount}`}
                  style={styles.inlineInput}
                />
                <Pressable
                  testID="increase-submit-btn"
                  disabled={busyAction}
                  onPress={handleIncrease}
                  style={styles.secondaryActionBtn}
                >
                  <Text style={styles.secondaryActionText}>Increase</Text>
                </Pressable>
              </View>
              {split.splitType === 'CUSTOM' ? (
                <View style={styles.customGrid}>
                  {split.participants
                    .filter((p) => !p.isCreator || split.includeCreator)
                    .map((p) => (
                      <View key={p.userId} style={styles.customMiniRow}>
                        <Text style={styles.customMiniName}>{p.name}</Text>
                        <TextInput
                          value={increaseCustomInputs[p.userId] ?? String(p.shareAmount)}
                          onChangeText={(txt) =>
                            setIncreaseCustomInputs((prev) => ({ ...prev, [p.userId]: txt }))
                          }
                          keyboardType="decimal-pad"
                          style={styles.customMiniInput}
                        />
                      </View>
                    ))}
                </View>
              ) : null}
            </View>

            {/* Reduce */}
            <View style={styles.subPanel}>
              <Text style={styles.subPanelTitle}>Reduce Split (Solvency + PIN Gate)</Text>
              <View style={styles.inlineRow}>
                <TextInput
                  testID="reduce-total-input"
                  value={reduceInput}
                  onChangeText={(txt) => {
                    setReduceInput(txt);
                    setSolvencyPreview(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder={`< ${split.totalAmount}`}
                  style={styles.inlineInput}
                />
                <Pressable
                  testID="reduce-preview-btn"
                  disabled={busyAction}
                  onPress={handlePreviewReduce}
                  style={styles.secondaryActionBtn}
                >
                  <Text style={styles.secondaryActionText}>Check Solvency</Text>
                </Pressable>
              </View>
              {split.splitType === 'CUSTOM' ? (
                <View style={styles.customGrid}>
                  {split.participants
                    .filter((p) => !p.isCreator || split.includeCreator)
                    .map((p) => (
                      <View key={p.userId} style={styles.customMiniRow}>
                        <Text style={styles.customMiniName}>{p.name}</Text>
                        <TextInput
                          value={reduceCustomInputs[p.userId] ?? String(p.shareAmount)}
                          onChangeText={(txt) =>
                            setReduceCustomInputs((prev) => ({ ...prev, [p.userId]: txt }))
                          }
                          keyboardType="decimal-pad"
                          style={styles.customMiniInput}
                        />
                      </View>
                    ))}
                </View>
              ) : null}
            </View>

            {/* Delete */}
            <Pressable
              testID="delete-preview-btn"
              disabled={busyAction}
              onPress={handlePreviewDelete}
              style={styles.dangerOutlineBtn}
            >
              <AppIcon name="trash" size={16} color={Colors.debitRed} />
              <Text style={styles.dangerOutlineText}>Delete Split & Refund Paid Friends</Text>
            </Pressable>

            {actionError ? (
              <Text style={styles.errorText} testID="reconcile-error-text">
                {actionError}
              </Text>
            ) : null}

            {solvencyPreview ? (
              <View style={styles.previewContainer}>
                <SolvencyWarningCard preview={solvencyPreview} />
                {solvencyPreview.isSolvent ? (
                  <Pressable
                    testID="confirm-solvency-pin-btn"
                    onPress={() => {
                      setPinError(null);
                      const items = solvencyPreview.refundItems;
                      const recipientName =
                        items.length === 1
                          ? items[0].name
                          : `${items.length} participants`;
                      const recipientSummary =
                        items.length === 0
                          ? `No paid refunds due`
                          : items.length === 1
                            ? `Refunded to ${items[0].name}`
                            : `Refunded to ${items.map((i) => i.name).join(', ')}`;
                      if (solvencyPreview.action === 'REDUCE') {
                        setPinAction({
                          kind: 'reduce',
                          newTotal: solvencyPreview.proposedTotal,
                          refundOwed: solvencyPreview.totalRefundOwed,
                          recipientName,
                          recipientSummary,
                          idempotencyKey: createIdempotencyKey(),
                        });
                      } else {
                        setPinAction({
                          kind: 'delete',
                          refundOwed: solvencyPreview.totalRefundOwed,
                          recipientName,
                          recipientSummary,
                          idempotencyKey: createIdempotencyKey(),
                        });
                      }
                    }}
                    style={[
                      styles.payBtn,
                      solvencyPreview.action === 'DELETE' ? styles.deleteConfirmBtn : null,
                    ]}
                  >
                    <Text style={styles.payBtnText}>
                      {solvencyPreview.action === 'REDUCE'
                        ? `Enter PIN & Refund ${formatInr(solvencyPreview.totalRefundOwed)}`
                        : `Enter PIN to Delete & Refund ${formatInr(solvencyPreview.totalRefundOwed)}`}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Version Reconciliation Timeline */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Reconciliation Version Timeline</Text>
          <View style={styles.timeline}>
            {split.revisions.map((rev, idx) => (
              <View key={rev.id} style={styles.timelineItem}>
                <View style={styles.timelineTrack}>
                  <View
                    style={[
                      styles.timelineDot,
                      {
                        backgroundColor:
                          rev.action === 'DELETE'
                            ? Colors.debitRed
                            : rev.action === 'REDUCE'
                              ? Colors.creditGreen
                              : rev.action === 'INCREASE'
                                ? Colors.pendingAmber
                                : Colors.googleBlue,
                      },
                    ]}
                  />
                  {idx < split.revisions.length - 1 ? <View style={styles.timelineLine} /> : null}
                </View>
                <View style={styles.timelineBody}>
                  <Text style={styles.timelineHeader}>
                    {`v${rev.version} • ${rev.action} (${formatInr(rev.newTotal)})`}
                  </Text>
                  {rev.summary ? (
                    <Text style={styles.timelineSummary}>{rev.summary}</Text>
                  ) : null}
                  <Text style={styles.timelineDate}>{formatDateTime(rev.createdAt)}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      <UpiPinSheet
        visible={pinAction !== null}
        title={
          pinAction?.kind === 'pay'
            ? `Pay ${split.title}`
            : pinAction?.kind === 'reduce'
              ? `Authorize Split Reduction Refund`
              : `Authorize Split Deletion Refund`
        }
        subtitle={
          pinAction?.kind === 'pay'
            ? `To ${split.creatorName}`
            : `Refunds debited from ${user.name}`
        }
        amount={
          pinAction?.kind === 'pay'
            ? pinAction.due
            : pinAction?.refundOwed
        }
        bankLabel={user.bankLabel}
        errorMessage={pinError}
        submitting={pinSubmitting}
        onClose={() => {
          if (!pinSubmitting) setPinAction(null);
        }}
        onSubmitPin={handlePinSubmit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.canvas,
  },
  scroll: {
    flex: 1,
  },
  container: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  heroCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 14,
    boxShadow: Shadows.card,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroTitleCol: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
    flexShrink: 1,
  },
  versionBadge: {
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  versionText: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.googleBlue,
  },
  subText: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  statusBadge: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceMuted,
  },
  totalCaption: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  totalValue: {
    fontSize: 26,
    fontWeight: '800',
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  typePill: {
    backgroundColor: Colors.canvas,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  typeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  progressSection: {
    gap: 6,
  },
  progressLabels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressLeft: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  progressPct: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: Colors.surfaceMuted,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  payBtn: {
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    boxShadow: Shadows.elevated,
  },
  payBtnPressed: {
    backgroundColor: Colors.googleBlueDark,
  },
  deleteConfirmBtn: {
    backgroundColor: Colors.debitRed,
  },
  payBtnText: {
    color: Colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    boxShadow: Shadows.card,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  ruleHint: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 17,
  },
  participantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  participantMeta: {
    flex: 1,
    gap: 2,
  },
  participantName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  participantSub: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  participantRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  participantStatus: {
    fontSize: 11,
    fontWeight: '800',
  },
  dueText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  subPanel: {
    backgroundColor: Colors.canvas,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 8,
  },
  subPanelTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 8,
  },
  inlineInput: {
    flex: 1,
    height: 42,
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surface,
    paddingHorizontal: 12,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  secondaryActionBtn: {
    height: 42,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlueTint,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.googleBlue,
  },
  customGrid: {
    gap: 6,
    paddingTop: 4,
  },
  customMiniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  customMiniName: {
    flex: 1,
    fontSize: 12,
    color: Colors.textSecondary,
  },
  customMiniInput: {
    width: 90,
    height: 36,
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surface,
    paddingHorizontal: 8,
    textAlign: 'right',
    fontSize: 13,
  },
  dangerOutlineBtn: {
    height: 44,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: '#F6AEA9',
    backgroundColor: Colors.debitRedBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dangerOutlineText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.debitRed,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.debitRed,
  },
  previewContainer: {
    gap: 10,
  },
  timeline: {
    gap: 4,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: 12,
  },
  timelineTrack: {
    alignItems: 'center',
    width: 16,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    backgroundColor: Colors.border,
    marginTop: 4,
  },
  timelineBody: {
    flex: 1,
    paddingBottom: 14,
    gap: 2,
  },
  timelineHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  timelineSummary: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  timelineDate: {
    fontSize: 11,
    color: Colors.textTertiary,
  },
});
