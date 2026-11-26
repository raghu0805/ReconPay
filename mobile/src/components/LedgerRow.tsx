import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { formatDateTime, formatInr } from '@/src/lib/format';
import { Colors, Radii } from '@/src/theme/tokens';
import type { LedgerEntry } from '@/src/types/api';

function categoryLabel(entry: LedgerEntry): string {
  switch (entry.category) {
    case 'WALLET_INIT':
      return 'Opening Wallet Balance';
    case 'P2P':
      return entry.entryType === 'DEBIT'
        ? `Paid ${entry.counterpartyName ?? 'Contact'}`
        : `Received from ${entry.counterpartyName ?? 'Contact'}`;
    case 'SPLIT_PAY':
      return entry.entryType === 'DEBIT'
        ? `Split paid to ${entry.counterpartyName ?? 'Creator'}`
        : `Split share from ${entry.counterpartyName ?? 'Friend'}`;
    case 'SPLIT_REFUND':
      return entry.entryType === 'DEBIT'
        ? `Split refund sent to ${entry.counterpartyName ?? 'Friend'}`
        : `Split reduction refund from ${entry.counterpartyName ?? 'Creator'}`;
    case 'SPLIT_DELETE_REFUND':
      return entry.entryType === 'DEBIT'
        ? `Cancelled split refund to ${entry.counterpartyName ?? 'Friend'}`
        : `Cancelled split refund from ${entry.counterpartyName ?? 'Creator'}`;
    default:
      return entry.category;
  }
}

interface LedgerRowProps {
  entry: LedgerEntry;
  onPress?: () => void;
}

export function LedgerRow({ entry, onPress }: LedgerRowProps) {
  const isCredit = entry.entryType === 'CREDIT';

  const content = (
    <>
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: isCredit ? Colors.creditGreenBg : Colors.debitRedBg },
        ]}
      >
        <AppIcon
          name={isCredit ? 'arrow-down-left' : 'arrow-up-right'}
          size={18}
          color={isCredit ? Colors.creditGreen : Colors.debitRed}
        />
      </View>
      <View style={styles.infoCol}>
        <Text style={styles.title} numberOfLines={1}>
          {categoryLabel(entry)}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {entry.note ? `${entry.note} • ` : ''}
          {formatDateTime(entry.createdAt)}
        </Text>
      </View>
      <View style={styles.rightCol}>
        <Text
          style={[
            styles.amount,
            { color: isCredit ? Colors.creditGreen : Colors.textPrimary },
          ]}
        >
          {`${isCredit ? '+' : '-'}${formatInr(entry.amount)}`}
        </Text>
        <Text style={styles.balanceAfter}>{`Bal ${formatInr(entry.balanceAfter)}`}</Text>
      </View>
    </>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        testID={`ledger-row-${entry.id}`}
        style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View style={styles.row} testID={`ledger-row-${entry.id}`}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: Colors.surface,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rowPressed: {
    backgroundColor: Colors.canvas,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  sub: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  amount: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  balanceAfter: {
    fontSize: 11,
    color: Colors.textTertiary,
    fontVariant: ['tabular-nums'],
  },
});
