import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { useReconPay } from '@/src/context/ReconPayContext';
import { formatDateTime, formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { LedgerEntry } from '@/src/types/api';

interface TransactionDetailModalProps {
  entry: LedgerEntry | null;
  onClose: () => void;
}

function humanCategory(category: LedgerEntry['category']): string {
  switch (category) {
    case 'WALLET_INIT':
      return 'Wallet Welcome Credit';
    case 'P2P':
      return 'Direct UPI Transfer';
    case 'SPLIT_PAY':
      return 'Split Share Settlement';
    case 'SPLIT_REFUND':
      return 'Split Reduction Refund';
    case 'SPLIT_DELETE_REFUND':
      return 'Cancelled Split Refund';
    default:
      return category;
  }
}

export function TransactionDetailModal({ entry, onClose }: TransactionDetailModalProps) {
  const { contacts, showToast } = useReconPay();
  const [copiedTx, setCopiedTx] = useState(false);

  if (!entry) return null;

  const isCredit = entry.entryType === 'CREDIT';
  const matchingContact = entry.counterpartyId
    ? contacts.find((c) => c.id === entry.counterpartyId)
    : undefined;

  const handleCopyTxId = async () => {
    try {
      await Clipboard.setStringAsync(entry.txGroupId);
      setCopiedTx(true);
      showToast({ title: 'Transaction ID copied', body: entry.txGroupId, tone: 'info' });
      setTimeout(() => setCopiedTx(false), 1800);
    } catch {
      // Clipboard may be restricted in non-HTTPS environments
    }
  };

  return (
    <Modal
      visible={entry !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={styles.sheet}
          testID="tx-detail-modal"
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.topBar}>
            <Text style={styles.topTitle}>Transaction Receipt</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close receipt"
              testID="tx-detail-close"
              onPress={onClose}
              style={styles.closeBtn}
            >
              <AppIcon name="close" size={18} color={Colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.amountBlock}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: isCredit ? Colors.creditGreenBg : Colors.debitRedBg },
              ]}
            >
              <AppIcon
                name={isCredit ? 'arrow-down-left' : 'arrow-up-right'}
                size={24}
                color={isCredit ? Colors.creditGreen : Colors.debitRed}
              />
            </View>
            <Text
              style={[
                styles.amountText,
                { color: isCredit ? Colors.creditGreen : Colors.textPrimary },
              ]}
            >
              {`${isCredit ? '+' : '-'}${formatInr(entry.amount)}`}
            </Text>
            <Text style={styles.counterparty}>
              {entry.counterpartyName
                ? `${isCredit ? 'From' : 'To'} ${entry.counterpartyName}`
                : humanCategory(entry.category)}
            </Text>
            <View style={styles.statusPill}>
              <AppIcon name="shield-check" size={13} color={Colors.creditGreen} />
              <Text style={styles.statusText}>Completed • Verified Ledger</Text>
            </View>
          </View>

          <View style={styles.metaCard}>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Category</Text>
              <Text style={styles.metaValue}>{humanCategory(entry.category)}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Time</Text>
              <Text style={styles.metaValue}>{formatDateTime(entry.createdAt)}</Text>
            </View>
            {entry.note ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Note</Text>
                <Text style={styles.metaValue}>{entry.note}</Text>
              </View>
            ) : null}
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Balance After</Text>
              <Text style={[styles.metaValue, styles.tabular]}>
                {formatInr(entry.balanceAfter)}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Transaction ID</Text>
              <Pressable onPress={handleCopyTxId} style={styles.txCopyBtn}>
                <Text style={styles.txIdText} numberOfLines={1}>
                  {entry.txGroupId.slice(0, 14)}...
                </Text>
                <AppIcon
                  name={copiedTx ? 'check' : 'copy'}
                  size={14}
                  color={copiedTx ? Colors.creditGreen : Colors.googleBlue}
                />
              </Pressable>
            </View>
          </View>

          <View style={styles.actionsRow}>
            {entry.referenceId ? (
              <Pressable
                testID="tx-detail-view-split"
                onPress={() => {
                  const splitId = entry.referenceId!;
                  onClose();
                  router.push(`/split/${splitId}`);
                }}
                style={({ pressed }) => [styles.primaryBtn, pressed ? styles.pressed : null]}
              >
                <AppIcon name="splits" size={16} color={Colors.white} />
                <Text style={styles.primaryBtnText}>View Linked Split</Text>
              </Pressable>
            ) : null}

            {entry.category === 'P2P' && matchingContact ? (
              <Pressable
                testID="tx-detail-pay-again"
                onPress={() => {
                  onClose();
                  router.push({
                    pathname: '/pay',
                    params: { recipient: matchingContact.upiId, name: matchingContact.name },
                  });
                }}
                style={({ pressed }) => [styles.primaryBtn, pressed ? styles.pressed : null]}
              >
                <AppIcon name="send" size={16} color={Colors.white} />
                <Text style={styles.primaryBtnText}>
                  {`Pay ${matchingContact.name.split(' ')[0]} Again`}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    padding: 20,
    gap: 16,
    boxShadow: Shadows.floating,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountBlock: {
    alignItems: 'center',
    gap: 6,
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountText: {
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  counterparty: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.creditGreenBg,
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.creditGreen,
  },
  metaCard: {
    backgroundColor: Colors.canvas,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 10,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  metaLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  metaValue: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  txCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  txIdText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.googleBlueDark,
  },
  actionsRow: {
    gap: 8,
  },
  primaryBtn: {
    height: 46,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: Colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
});
