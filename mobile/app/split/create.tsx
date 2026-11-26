import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { AvatarBadge } from '@/src/components/AvatarBadge';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { ApiError, createIdempotencyKey, reconpayApi } from '@/src/lib/api';
import { formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { SplitType } from '@/src/types/api';

export default function CreateSplitScreen() {
  const { user, token, apiBaseUrl } = useAuth();
  const { contacts, refreshAll, showToast } = useReconPay();

  const [title, setTitle] = useState('');
  const [totalInput, setTotalInput] = useState('');
  const [note, setNote] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('EQUAL');
  const [includeCreator, setIncludeCreator] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customSharesText, setCustomSharesText] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalAmount = Number(totalInput);
  const activeMembers = useMemo(() => {
    if (!user) return [];
    const friends = contacts.filter((c) => selectedIds.includes(c.id));
    if (includeCreator) {
      return [
        ...friends,
        {
          id: user.id,
          name: `${user.name} (You)`,
          phone: user.phone,
          upiId: user.upiId,
          avatarColor: user.avatarColor,
        },
      ];
    }
    return friends;
  }, [contacts, includeCreator, selectedIds, user]);

  const equalPerPerson =
    Number.isFinite(totalAmount) && totalAmount > 0 && activeMembers.length > 0
      ? totalAmount / activeMembers.length
      : 0;

  const customAllocated = useMemo(() => {
    return activeMembers.reduce((acc, m) => {
      const val = Number(customSharesText[m.id] ?? '0');
      return Number.isFinite(val) && val > 0 ? acc + val : acc;
    }, 0);
  }, [activeMembers, customSharesText]);

  if (!user) return null;

  const toggleFriend = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreate = async () => {
    setError(null);
    if (!token) return;
    if (!title.trim()) {
      setError('Enter a split title (e.g. Dinner, Shop / Food)');
      return;
    }
    if (!Number.isFinite(totalAmount) || totalAmount < 1) {
      setError('Enter a valid total amount (minimum ₹1.00)');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one friend to split with');
      return;
    }

    let customShares: Record<string, number> | undefined;
    if (splitType === 'CUSTOM') {
      customShares = {};
      let sum = 0;
      for (const m of activeMembers) {
        const val = Number(customSharesText[m.id] ?? '0');
        if (!Number.isFinite(val) || val < 0) {
          setError(`Enter a valid share for ${m.name}`);
          return;
        }
        const rounded = Number(val.toFixed(2));
        customShares[m.id] = rounded;
        sum += rounded;
      }
      if (Math.abs(sum - totalAmount) > 0.01) {
        setError(
          `Custom shares (${formatInr(sum)}) must equal total (${formatInr(totalAmount)})`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const created = await reconpayApi.createSplit(
        apiBaseUrl,
        token,
        {
          title: title.trim(),
          note: note.trim() || undefined,
          splitType,
          includeCreator,
          totalAmount: Number(totalAmount.toFixed(2)),
          participantIds: selectedIds,
          customShares,
        },
        createIdempotencyKey()
      );
      await refreshAll();
      showToast({
        title: `Split "${created.title}" created`,
        body: `Sent v1 requests totaling ${formatInr(created.totalAmount)}`,
        tone: 'success',
        splitId: created.id,
      });
      router.replace(`/split/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create split');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={styles.scroll}
      contentContainerStyle={styles.container}
    >
      <View style={styles.card}>
        <Text style={styles.label}>Split Title</Text>
        <TextInput
          testID="split-title-input"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Shop / Food or Dinner"
          placeholderTextColor={Colors.textTertiary}
          style={styles.input}
        />
        <View style={styles.presetRow}>
          {['Dinner', 'Cab / Fuel', 'Groceries', 'Coffee', 'Movie'].map((preset) => (
            <Pressable
              key={preset}
              testID={`split-preset-${preset}`}
              onPress={() => setTitle(preset)}
              style={[
                styles.presetChip,
                title === preset ? styles.presetChipActive : null,
              ]}
            >
              <Text
                style={[
                  styles.presetText,
                  title === preset ? styles.presetTextActive : null,
                ]}
              >
                {preset}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Total Bill Amount (₹)</Text>
        <TextInput
          testID="split-total-input"
          value={totalInput}
          onChangeText={setTotalInput}
          keyboardType="decimal-pad"
          placeholder="400"
          placeholderTextColor={Colors.textTertiary}
          style={styles.input}
        />

        <Text style={styles.label}>Note (Optional)</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="e.g. Swiggy order or café bill"
          placeholderTextColor={Colors.textTertiary}
          style={styles.input}
        />
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>Split Mode</Text>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Include me</Text>
            <Switch
              testID="split-include-creator"
              value={includeCreator}
              onValueChange={setIncludeCreator}
              trackColor={{ false: Colors.borderStrong, true: Colors.googleBlueSoft }}
              thumbColor={includeCreator ? Colors.googleBlue : Colors.surface}
            />
          </View>
        </View>

        <View style={styles.segmented}>
          {(['EQUAL', 'CUSTOM'] as const).map((mode) => (
            <Pressable
              key={mode}
              testID={`split-mode-${mode}`}
              onPress={() => setSplitType(mode)}
              style={[
                styles.segmentBtn,
                splitType === mode ? styles.segmentActive : null,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  splitType === mode ? styles.segmentTextActive : null,
                ]}
              >
                {mode === 'EQUAL' ? 'Equal Split' : 'Custom / Exact'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.rowBetween}>
          <Text style={styles.label}>Select Friends ({selectedIds.length} selected)</Text>
          {contacts.length > 0 ? (
            <Pressable
              testID="split-select-all-btn"
              onPress={() => {
                if (selectedIds.length === contacts.length) {
                  setSelectedIds([]);
                } else {
                  setSelectedIds(contacts.map((c) => c.id));
                }
              }}
            >
              <Text style={styles.selectAllText}>
                {selectedIds.length === contacts.length ? 'Clear all' : 'Select all'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.friendsList}>
          {contacts.map((friend) => {
            const checked = selectedIds.includes(friend.id);
            return (
              <Pressable
                key={friend.id}
                testID={`split-friend-${friend.phone}`}
                onPress={() => toggleFriend(friend.id)}
                style={[
                  styles.friendRow,
                  checked ? styles.friendRowSelected : null,
                ]}
              >
                <AvatarBadge name={friend.name} color={friend.avatarColor} size={36} />
                <View style={styles.friendMeta}>
                  <Text style={styles.friendName}>{friend.name}</Text>
                  <Text style={styles.friendUpi}>{friend.upiId}</Text>
                </View>
                <AppIcon
                  name={checked ? 'checkbox-checked' : 'checkbox-unchecked'}
                  size={22}
                  color={checked ? Colors.googleBlue : Colors.textTertiary}
                />
              </Pressable>
            );
          })}
        </View>

        {splitType === 'EQUAL' && activeMembers.length > 0 && equalPerPerson > 0 ? (
          <View style={styles.previewStrip} testID="split-equal-preview">
            <Text style={styles.previewText}>
              {`${activeMembers.length} people • ~${formatInr(equalPerPerson)} each`}
            </Text>
          </View>
        ) : null}

        {splitType === 'CUSTOM' && activeMembers.length > 0 ? (
          <View style={styles.customBox}>
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Enter Exact Shares (₹)</Text>
              {Number.isFinite(totalAmount) && totalAmount > 0 ? (
                <Text
                  style={[
                    styles.allocationHint,
                    {
                      color:
                        Math.abs(customAllocated - totalAmount) <= 0.01
                          ? Colors.creditGreen
                          : Colors.pendingAmber,
                    },
                  ]}
                >
                  {Math.abs(customAllocated - totalAmount) <= 0.01
                    ? 'Exact total matched'
                    : `${formatInr(customAllocated)} / ${formatInr(totalAmount)}`}
                </Text>
              ) : null}
            </View>
            {activeMembers.map((member) => (
              <View key={member.id} style={styles.customRow}>
                <Text style={styles.customName} numberOfLines={1}>
                  {member.name}
                </Text>
                <TextInput
                  testID={`custom-share-${member.id}`}
                  value={customSharesText[member.id] ?? ''}
                  onChangeText={(txt) =>
                    setCustomSharesText((prev) => ({ ...prev, [member.id]: txt }))
                  }
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  style={styles.customInput}
                />
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <Pressable
        testID="create-split-submit-btn"
        disabled={submitting}
        onPress={handleCreate}
        style={({ pressed }) => [styles.primaryBtn, pressed ? styles.primaryPressed : null]}
      >
        {submitting ? (
          <ActivityIndicator color={Colors.white} />
        ) : (
          <Text style={styles.primaryBtnText}>Send Split Requests (v1)</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  container: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 10,
    boxShadow: Shadows.card,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 2,
  },
  presetChip: {
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.canvas,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presetChipActive: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlue,
  },
  presetText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  presetTextActive: {
    color: Colors.googleBlue,
    fontWeight: '700',
  },
  selectAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.googleBlue,
  },
  allocationHint: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  input: {
    height: 46,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.canvas,
    paddingHorizontal: 14,
    fontSize: 15,
    color: Colors.textPrimary,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toggleLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.pill,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: Colors.surface,
    boxShadow: Shadows.card,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  segmentTextActive: {
    color: Colors.googleBlue,
    fontWeight: '700',
  },
  friendsList: {
    gap: 8,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.canvas,
  },
  friendRowSelected: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlue,
  },
  friendMeta: {
    flex: 1,
    gap: 2,
  },
  friendName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  friendUpi: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  previewStrip: {
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.md,
    padding: 10,
    alignItems: 'center',
  },
  previewText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.googleBlue,
  },
  customBox: {
    gap: 8,
    paddingTop: 6,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  customName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  customInput: {
    width: 110,
    height: 40,
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.canvas,
    paddingHorizontal: 10,
    textAlign: 'right',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  errorBox: {
    backgroundColor: Colors.debitRedBg,
    borderRadius: Radii.md,
    padding: 12,
  },
  errorText: {
    color: Colors.debitRed,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  primaryBtn: {
    height: 52,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: Shadows.elevated,
  },
  primaryPressed: {
    backgroundColor: Colors.googleBlueDark,
  },
  primaryBtnText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
