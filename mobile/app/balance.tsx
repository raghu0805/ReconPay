import { Redirect, router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { UpiPinSheet } from '@/src/components/UpiPinSheet';
import { useAuth } from '@/src/context/AuthContext';
import { ApiError, reconpayApi } from '@/src/lib/api';
import { formatDateTime, formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { BalanceResponse } from '@/src/types/api';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export default function BalanceScreen() {
  const { user, token, apiBaseUrl, isLoading, setBalanceLocally } = useAuth();
  const [balanceData, setBalanceData] = useState<BalanceResponse | null>(null);
  const [pinVisible, setPinVisible] = useState(true);
  const [pinError, setPinError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const revealScale = useRef(new Animated.Value(0.92)).current;
  const revealOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!balanceData) return;
    revealScale.setValue(0.92);
    revealOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(revealScale, {
        toValue: 1,
        tension: 95,
        friction: 8,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(revealOpacity, {
        toValue: 1,
        duration: 240,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [balanceData, revealOpacity, revealScale]);

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.googleBlue} />
      </View>
    );
  }

  if (!user || !token) {
    return <Redirect href="/login" />;
  }

  const handlePinSubmit = async (pin: string) => {
    setSubmitting(true);
    setPinError(null);
    try {
      const res = await reconpayApi.checkBalance(apiBaseUrl, token, pin);
      setBalanceLocally(res.balance);
      setBalanceData(res);
      setPinVisible(false);
    } catch (err) {
      setPinError(err instanceof ApiError ? err.message : 'Unable to fetch balance');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={styles.scroll}
        contentContainerStyle={styles.container}
      >
        {balanceData ? (
          <Animated.View
            style={[
              styles.card,
              {
                opacity: revealOpacity,
                transform: [{ scale: revealScale }],
              },
            ]}
          >
            <View style={styles.statusPill}>
              <AppIcon name="shield-check" size={14} color={Colors.creditGreen} />
              <Text style={styles.statusText}>Bank balance fetched successfully</Text>
            </View>

            <View style={styles.bankRow}>
              <View style={styles.bankIconWrap}>
                <AppIcon name="wallet" size={22} color={Colors.googleBlue} />
              </View>
              <View style={styles.bankMeta}>
                <Text style={styles.bankTitle}>{balanceData.bankLabel}</Text>
                <Text style={styles.bankSub}>{`Savings Account • ${balanceData.upiId}`}</Text>
              </View>
            </View>

            <View style={styles.amountBlock}>
              <Text style={styles.amountLabel}>Available Balance</Text>
              <Text style={styles.amountValue} testID="balance-page-amount">
                {formatInr(balanceData.balance)}
              </Text>
              <Text style={styles.checkedAt}>
                {`Checked ${formatDateTime(balanceData.checkedAt)}`}
              </Text>
            </View>

            <Pressable
              testID="balance-refresh-btn"
              onPress={() => {
                setPinError(null);
                setPinVisible(true);
              }}
              style={({ pressed }) => [styles.secondaryBtn, pressed ? styles.pressed : null]}
            >
              <AppIcon name="lock" size={15} color={Colors.googleBlue} />
              <Text style={styles.secondaryBtnText}>Refresh Balance</Text>
            </Pressable>
          </Animated.View>
        ) : (
          <View style={styles.card}>
            <View style={styles.lockedIconWrap}>
              <AppIcon name="lock" size={28} color={Colors.googleBlue} />
            </View>
            <Text style={styles.lockedTitle}>UPI PIN Required</Text>
            <Text style={styles.lockedSub}>
              {`Enter your 4-digit UPI PIN to securely view ${user.bankLabel} balance.`}
            </Text>
            <Pressable
              testID="balance-enter-pin-btn"
              onPress={() => {
                setPinError(null);
                setPinVisible(true);
              }}
              style={({ pressed }) => [styles.primaryBtn, pressed ? styles.pressed : null]}
            >
              <Text style={styles.primaryBtnText}>Enter UPI PIN</Text>
            </Pressable>
          </View>
        )}

        <Pressable
          testID="balance-done-btn"
          accessibilityRole="button"
          onPress={() => {
            setPinVisible(false);
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(tabs)');
            }
          }}
          style={({ pressed }) => [styles.primaryBtn, pressed ? styles.pressed : null]}
        >
          <Text style={styles.primaryBtnText}>Back to Home</Text>
        </Pressable>
      </ScrollView>

      <UpiPinSheet
        visible={pinVisible}
        title="Check Bank Balance"
        subtitle={user.upiId}
        bankLabel={user.bankLabel}
        errorMessage={pinError}
        submitting={submitting}
        onClose={() => {
          if (!submitting) setPinVisible(false);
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
    padding: 20,
    paddingTop: 24,
    paddingBottom: 40,
    gap: 16,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    gap: 18,
    boxShadow: Shadows.card,
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.creditGreenBg,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.creditGreen,
  },
  bankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceMuted,
  },
  bankIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bankMeta: {
    flex: 1,
    gap: 2,
  },
  bankTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  bankSub: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  amountBlock: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  amountLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  amountValue: {
    fontSize: 38,
    fontWeight: '800',
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  checkedAt: {
    fontSize: 11,
    color: Colors.textTertiary,
  },
  lockedIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  lockedTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  lockedSub: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  secondaryBtn: {
    height: 44,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlueTint,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.googleBlue,
  },
  primaryBtn: {
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: Shadows.elevated,
  },
  primaryBtnText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
});
