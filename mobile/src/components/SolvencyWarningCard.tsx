import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { formatInr } from '@/src/lib/format';
import { Colors, Radii } from '@/src/theme/tokens';
import type { SolvencyPreview } from '@/src/types/api';

export function SolvencyWarningCard({ preview }: { preview: SolvencyPreview }) {
  const solvent = preview.isSolvent;

  return (
    <View
      testID="solvency-preview-card"
      style={[
        styles.card,
        solvent ? styles.cardSolvent : styles.cardBlocked,
      ]}
    >
      <View style={styles.header}>
        <AppIcon
          name={solvent ? 'shield-check' : 'warning'}
          size={20}
          color={solvent ? Colors.creditGreen : Colors.debitRed}
        />
        <Text
          style={[
            styles.title,
            { color: solvent ? Colors.creditGreen : Colors.debitRed },
          ]}
        >
          {solvent
            ? `Solvency Check Passed • Refund ${formatInr(preview.totalRefundOwed)}`
            : `Insufficient balance: you need ${formatInr(preview.shortfall)} more to refund ${preview.refundItems.length} friend(s)`}
        </Text>
      </View>

      <View style={styles.metricsRow}>
        <Text style={styles.metricText}>
          {`Your balance: ${formatInr(preview.creatorBalance)}`}
        </Text>
        <Text style={styles.metricText}>
          {`Refund required: ${formatInr(preview.totalRefundOwed)}`}
        </Text>
      </View>

      {preview.refundItems.length > 0 ? (
        <View style={styles.breakdown}>
          {preview.refundItems.map((item) => (
            <View key={item.userId} style={styles.breakdownRow}>
              <Text style={styles.friendName}>{item.name}</Text>
              <Text style={styles.refundAmount}>
                {`Refund ${formatInr(item.refundAmount)}`}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.noRefundNote}>
          No friends have paid above the new share yet, so no wallet refund is required.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  cardSolvent: {
    backgroundColor: Colors.creditGreenBg,
    borderColor: '#A8DAB5',
  },
  cardBlocked: {
    backgroundColor: Colors.debitRedBg,
    borderColor: '#F6AEA9',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  metricText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  breakdown: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
    paddingTop: 8,
    gap: 4,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  friendName: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  refundAmount: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  noRefundNote: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
});
