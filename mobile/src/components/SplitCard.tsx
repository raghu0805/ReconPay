import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { AvatarBadge } from '@/src/components/AvatarBadge';
import { formatInr, formatShortDate } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { ParticipantStatus, SplitDetail, SplitStatus } from '@/src/types/api';

interface SplitCardProps {
  split: SplitDetail;
  currentUserId: string;
  onPress: () => void;
}

function statusPillStyle(status: SplitStatus | ParticipantStatus) {
  switch (status) {
    case 'PAID':
    case 'SETTLED':
      return { bg: Colors.creditGreenBg, fg: Colors.creditGreen, label: status };
    case 'PARTIAL_PENDING':
      return { bg: Colors.pendingAmberBg, fg: Colors.pendingAmber, label: 'PAY DELTA' };
    case 'PENDING':
      return { bg: Colors.googleBlueTint, fg: Colors.googleBlue, label: 'PENDING' };
    case 'REFUNDED':
      return { bg: Colors.creditGreenBg, fg: Colors.creditGreen, label: 'REFUNDED' };
    case 'DELETED':
    case 'CANCELLED':
      return { bg: Colors.debitRedBg, fg: Colors.debitRed, label: status };
    default:
      return { bg: Colors.googleBlueTint, fg: Colors.googleBlue, label: status };
  }
}

export function SplitCard({ split, currentUserId, onPress }: SplitCardProps) {
  const meParticipant = split.participants.find((p) => p.userId === currentUserId);
  const isCreator = split.creatorId === currentUserId;
  const paidCount = split.participants.filter((p) => p.status === 'PAID').length;
  const totalCount = split.participants.length;
  const badge = statusPillStyle(
    meParticipant && !isCreator && split.status === 'ACTIVE'
      ? meParticipant.status
      : split.status
  );

  return (
    <Pressable
      testID={`split-card-${split.id}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed ? styles.cardPressed : null]}
    >
      <View style={styles.topRow}>
        <AvatarBadge
          name={split.creatorName}
          color={isCreator ? Colors.googleBlue : '#00897B'}
          size={42}
          showCreatorDot={isCreator}
        />
        <View style={styles.titleCol}>
          <View style={styles.titleLine}>
            <Text style={styles.title} numberOfLines={1}>
              {split.title}
            </Text>
            <View style={styles.versionTag}>
              <Text style={styles.versionText}>{`v${split.version}`}</Text>
            </View>
          </View>
          <Text style={styles.metaText} numberOfLines={1}>
            {isCreator ? 'Created by you' : `By ${split.creatorName}`} •{' '}
            {formatShortDate(split.updatedAt)}
          </Text>
        </View>
        <View style={styles.amountCol}>
          <Text style={styles.totalAmount}>{formatInr(split.totalAmount)}</Text>
          <View style={[styles.pill, { backgroundColor: badge.bg }]}>
            <Text style={[styles.pillText, { color: badge.fg }]}>{badge.label}</Text>
          </View>
        </View>
      </View>

      <View style={styles.bottomRow}>
        <Text style={styles.progressText}>
          {split.status === 'DELETED'
            ? 'Split cancelled & paid shares refunded'
            : `${paidCount} of ${totalCount} settled`}
        </Text>
        {meParticipant && meParticipant.amountDue > 0 && split.status === 'ACTIVE' ? (
          <View style={styles.dueChip}>
            <Text style={styles.dueChipText}>
              {`Pay ${formatInr(meParticipant.amountDue)}`}
            </Text>
            <AppIcon name="chevron-right" size={14} color={Colors.white} />
          </View>
        ) : (
          <AppIcon name="chevron-right" size={18} color={Colors.textTertiary} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 12,
    boxShadow: Shadows.card,
  },
  cardPressed: {
    backgroundColor: Colors.canvas,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  titleCol: {
    flex: 1,
    gap: 3,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
    flexShrink: 1,
  },
  versionTag: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  versionText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  metaText: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  amountCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  totalAmount: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  pill: {
    borderRadius: Radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceMuted,
  },
  progressText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  dueChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.googleBlue,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  dueChipText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
