import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { SplitCard } from '@/src/components/SplitCard';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

type SplitFilter = 'ALL' | 'DUE' | 'CREATED' | 'CLOSED';

export default function SplitsScreen() {
  const { user } = useAuth();
  const { splits, isRefreshing, refreshAll } = useReconPay();
  const [filter, setFilter] = useState<SplitFilter>('ALL');

  const splitMetrics = useMemo(() => {
    if (!user) return { youOwe: 0, owedToYou: 0, dueCount: 0, createdCount: 0 };
    let youOwe = 0;
    let owedToYou = 0;
    let dueCount = 0;
    let createdCount = 0;

    for (const split of splits) {
      if (split.creatorId === user.id) {
        createdCount += 1;
        if (split.status === 'ACTIVE') {
          for (const p of split.participants) {
            if (!p.isCreator && p.amountDue > 0) {
              owedToYou += p.amountDue;
            }
          }
        }
      } else if (split.status === 'ACTIVE') {
        const me = split.participants.find((p) => p.userId === user.id);
        if (me && me.amountDue > 0) {
          youOwe += me.amountDue;
          dueCount += 1;
        }
      }
    }
    return { youOwe, owedToYou, dueCount, createdCount };
  }, [splits, user]);

  const filteredSplits = useMemo(() => {
    if (!user) return [];
    return splits.filter((split) => {
      if (filter === 'DUE') {
        const me = split.participants.find((p) => p.userId === user.id);
        return split.status === 'ACTIVE' && !!me && !me.isCreator && me.amountDue > 0;
      }
      if (filter === 'CREATED') {
        return split.creatorId === user.id;
      }
      if (filter === 'CLOSED') {
        return split.status === 'SETTLED' || split.status === 'DELETED';
      }
      return true;
    });
  }, [filter, splits, user]);

  if (!user) return null;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Splits & Reconciliation</Text>
        <Text style={styles.subtitle}>
          Consent-first increases & solvency-checked refunds
        </Text>
      </View>

      <View style={styles.summaryRow}>
        <Pressable
          onPress={() => setFilter('DUE')}
          style={[styles.summaryCard, styles.summaryOwe]}
        >
          <Text style={styles.summaryLabel}>You Owe</Text>
          <Text
            style={[
              styles.summaryValue,
              { color: splitMetrics.youOwe > 0 ? Colors.pendingAmber : Colors.textPrimary },
            ]}
          >
            {formatInr(splitMetrics.youOwe)}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setFilter('CREATED')}
          style={[styles.summaryCard, styles.summaryOwed]}
        >
          <Text style={styles.summaryLabel}>Owed to You</Text>
          <Text style={[styles.summaryValue, { color: Colors.creditGreen }]}>
            {formatInr(splitMetrics.owedToYou)}
          </Text>
        </Pressable>
      </View>

      <View style={styles.filterRow}>
        {(
          [
            ['ALL', `All (${splits.length})`],
            ['DUE', `Due (${splitMetrics.dueCount})`],
            ['CREATED', `Created (${splitMetrics.createdCount})`],
            ['CLOSED', 'Closed'],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            testID={`split-filter-${key}`}
            onPress={() => setFilter(key)}
            style={[
              styles.filterChip,
              filter === key ? styles.filterChipActive : null,
            ]}
          >
            <Text
              style={[
                styles.filterText,
                filter === key ? styles.filterTextActive : null,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={filteredSplits}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => refreshAll().catch(() => {})}
            tintColor={Colors.googleBlue}
          />
        }
        renderItem={({ item }) => (
          <SplitCard
            split={item}
            currentUserId={user.id}
            onPress={() => router.push(`/split/${item.id}`)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <AppIcon name="splits" size={32} color={Colors.textTertiary} />
            <Text style={styles.emptyTitle}>No splits in this view</Text>
            <Text style={styles.emptySub}>
              Create a new group split to track shares and version revisions in real time.
            </Text>
          </View>
        }
      />

      <Pressable
        testID="fab-new-split"
        accessibilityRole="button"
        onPress={() => router.push('/split/create')}
        style={({ pressed }) => [styles.fab, pressed ? styles.fabPressed : null]}
      >
        <AppIcon name="plus" size={20} color={Colors.white} />
        <Text style={styles.fabText}>New Split</Text>
      </Pressable>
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
  header: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 10,
    gap: 2,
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
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
    boxShadow: Shadows.card,
  },
  summaryOwe: {
    borderLeftWidth: 3,
    borderLeftColor: Colors.pendingAmber,
  },
  summaryOwed: {
    borderLeftWidth: 3,
    borderLeftColor: Colors.creditGreen,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterChipActive: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlue,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  filterTextActive: {
    color: Colors.googleBlue,
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    paddingTop: 4,
    paddingBottom: 96,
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
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  emptySub: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.googleBlue,
    borderRadius: Radii.pill,
    paddingHorizontal: 18,
    paddingVertical: 13,
    boxShadow: Shadows.floating,
  },
  fabPressed: {
    backgroundColor: Colors.googleBlueDark,
  },
  fabText: {
    color: Colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
