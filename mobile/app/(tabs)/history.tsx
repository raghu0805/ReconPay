import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { LedgerRow } from '@/src/components/LedgerRow';
import { TransactionDetailModal } from '@/src/components/TransactionDetailModal';
import { useReconPay } from '@/src/context/ReconPayContext';
import { formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { LedgerEntry } from '@/src/types/api';

type HistoryFilter = 'ALL' | 'CREDIT' | 'DEBIT' | 'SPLITS';

export default function HistoryScreen() {
  const { ledger, isRefreshing, refreshAll } = useReconPay();
  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<LedgerEntry | null>(null);

  const totals = useMemo(() => {
    let incoming = 0;
    let outgoing = 0;
    for (const item of ledger) {
      if (item.category === 'WALLET_INIT') continue;
      if (item.entryType === 'CREDIT') {
        incoming += item.amount;
      } else {
        outgoing += item.amount;
      }
    }
    return { incoming, outgoing };
  }, [ledger]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ledger.filter((item) => {
      if (filter === 'CREDIT' && item.entryType !== 'CREDIT') return false;
      if (filter === 'DEBIT' && item.entryType !== 'DEBIT') return false;
      if (
        filter === 'SPLITS' &&
        item.category !== 'SPLIT_PAY' &&
        item.category !== 'SPLIT_REFUND' &&
        item.category !== 'SPLIT_DELETE_REFUND'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (item.counterpartyName ?? '').toLowerCase().includes(q) ||
        (item.note ?? '').toLowerCase().includes(q) ||
        item.txGroupId.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [filter, ledger, searchQuery]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Transaction History</Text>
        <Text style={styles.subtitle}>
          Tap any transaction for receipt details & audit ID
        </Text>
      </View>

      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, styles.summaryCredit]}>
          <Text style={styles.summaryLabel}>Received</Text>
          <Text style={[styles.summaryValue, { color: Colors.creditGreen }]}>
            {`+${formatInr(totals.incoming)}`}
          </Text>
        </View>
        <View style={[styles.summaryCard, styles.summaryDebit]}>
          <Text style={styles.summaryLabel}>Spent / Refunded</Text>
          <Text style={[styles.summaryValue, { color: Colors.textPrimary }]}>
            {`-${formatInr(totals.outgoing)}`}
          </Text>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchPill}>
          <AppIcon name="search" size={16} color={Colors.textSecondary} />
          <TextInput
            testID="history-search-input"
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search friend, note, or transaction ID"
            placeholderTextColor={Colors.textTertiary}
            style={styles.searchInput}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setSearchQuery('')}
            >
              <AppIcon name="close" size={16} color={Colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.filterRow}>
        {(
          [
            ['ALL', 'All'],
            ['CREDIT', 'Received'],
            ['DEBIT', 'Paid'],
            ['SPLITS', 'Splits'],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            testID={`history-filter-${key}`}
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
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => refreshAll().catch(() => {})}
            tintColor={Colors.googleBlue}
          />
        }
        renderItem={({ item }) => (
          <LedgerRow entry={item} onPress={() => setSelectedEntry(item)} />
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <View style={styles.emptyIconCircle}>
              <AppIcon name="receipt" size={24} color={Colors.googleBlue} />
            </View>
            <Text style={styles.emptyTitle}>No transactions found</Text>
            <Text style={styles.emptyText}>
              Try switching filters or clearing your search query.
            </Text>
          </View>
        }
      />

      <TransactionDetailModal
        entry={selectedEntry}
        onClose={() => setSelectedEntry(null)}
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
  summaryCredit: {
    borderLeftWidth: 3,
    borderLeftColor: Colors.creditGreen,
  },
  summaryDebit: {
    borderLeftWidth: 3,
    borderLeftColor: Colors.googleBlue,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  summaryValue: {
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchPill: {
    height: 40,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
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
    paddingBottom: 32,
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
});
