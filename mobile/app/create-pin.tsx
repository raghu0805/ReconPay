import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { ApiError } from '@/src/lib/api';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

export default function CreatePinScreen() {
  const params = useLocalSearchParams<{
    mode?: string;
    setupToken?: string;
    phone?: string;
    name?: string;
  }>();

  const { completeRegistration, resetPin } = useAuth();
  const { showToast } = useReconPay();

  const mode = params.mode === 'reset' ? 'reset' : 'create';
  const setupToken = typeof params.setupToken === 'string' ? params.setupToken : '';
  const phone = typeof params.phone === 'string' ? params.phone : '';
  const name = typeof params.name === 'string' ? params.name : '';

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!setupToken) {
    return <Redirect href="/login" />;
  }

  const handleSubmitPin = async () => {
    setError(null);
    const cleanPin = pin.trim();
    const cleanConfirm = confirmPin.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setError('Enter a 4-digit numeric UPI PIN');
      return;
    }
    if (!/^\d{4}$/.test(cleanConfirm)) {
      setError('Confirm your 4-digit UPI PIN');
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setError('PIN and Confirm PIN do not match');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await resetPin({
          setupToken,
          pin: cleanPin,
          confirmPin: cleanConfirm,
        });
        showToast({
          title: 'UPI PIN updated',
          body: 'Your new 4-digit UPI PIN is now active.',
          tone: 'success',
        });
      } else {
        await completeRegistration({
          setupToken,
          pin: cleanPin,
          confirmPin: cleanConfirm,
        });
        showToast({
          title: 'Wallet created',
          body: 'Credited with ₹10,000.00 welcome balance.',
          tone: 'success',
        });
      }
      if (router.canDismiss()) {
        router.dismissAll();
      }
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save UPI PIN');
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
      <View style={styles.heroCard}>
        <View style={styles.iconCircle}>
          <AppIcon name="shield-check" size={28} color={Colors.googleBlue} />
        </View>
        <Text style={styles.title} testID="create-pin-title">
          {mode === 'reset' ? 'Create New UPI PIN' : 'Create Your UPI PIN'}
        </Text>
        <Text style={styles.subtitle}>
          {mode === 'reset'
            ? 'OTP verified. Set a fresh 4-digit UPI PIN for your wallet.'
            : 'OTP verified. Choose a 4-digit UPI PIN to protect your transfers & balance.'}
        </Text>

        {name || phone ? (
          <View style={styles.identityPill}>
            <AppIcon name="user" size={14} color={Colors.googleBlueDark} />
            <Text style={styles.identityText}>
              {[name, phone ? `+91 ${phone}` : ''].filter(Boolean).join(' • ')}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>
            {mode === 'reset' ? 'New 4-Digit UPI PIN' : 'Create 4-Digit UPI PIN'}
          </Text>
          <TextInput
            testID="create-pin-input"
            value={pin}
            onChangeText={setPin}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            placeholder="••••"
            placeholderTextColor={Colors.textTertiary}
            style={[styles.input, styles.pinInput]}
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Confirm 4-Digit UPI PIN</Text>
          <TextInput
            testID="confirm-pin-input"
            value={confirmPin}
            onChangeText={setConfirmPin}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            placeholder="••••"
            placeholderTextColor={Colors.textTertiary}
            style={[styles.input, styles.pinInput]}
          />
        </View>

        {/^\d{4}$/.test(pin.trim()) && /^\d{4}$/.test(confirmPin.trim()) ? (
          <View
            testID="pin-match-indicator"
            style={[
              styles.matchPill,
              pin.trim() === confirmPin.trim() ? styles.matchOk : styles.matchBad,
            ]}
          >
            <AppIcon
              name={pin.trim() === confirmPin.trim() ? 'check-circle' : 'alert-circle'}
              size={15}
              color={pin.trim() === confirmPin.trim() ? Colors.creditGreen : Colors.debitRed}
            />
            <Text
              style={[
                styles.matchText,
                {
                  color:
                    pin.trim() === confirmPin.trim() ? Colors.creditGreen : Colors.debitRed,
                },
              ]}
            >
              {pin.trim() === confirmPin.trim()
                ? '4-digit UPI PINs match'
                : 'PINs do not match'}
            </Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBox} testID="create-pin-error">
            <AppIcon name="alert-circle" size={16} color={Colors.debitRed} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          testID="create-pin-submit-btn"
          disabled={submitting}
          onPress={handleSubmitPin}
          style={({ pressed }) => [
            styles.primaryBtn,
            pressed ? styles.primaryBtnPressed : null,
          ]}
        >
          {submitting ? (
            <ActivityIndicator color={Colors.white} />
          ) : (
            <View style={styles.btnInner}>
              <AppIcon name="check" size={18} color={Colors.white} />
              <Text style={styles.primaryBtnText}>
                {mode === 'reset'
                  ? 'Save New UPI PIN & Enter Wallet'
                  : 'Create PIN & Open Wallet'}
              </Text>
            </View>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: Colors.canvas,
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
  heroCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 20,
    alignItems: 'center',
    gap: 8,
    boxShadow: Shadows.card,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  identityPill: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  identityText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.googleBlueDark,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 14,
    boxShadow: Shadows.card,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  input: {
    height: 48,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.canvas,
    paddingHorizontal: 14,
    fontSize: 18,
    color: Colors.textPrimary,
  },
  pinInput: {
    letterSpacing: 6,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  matchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  matchOk: {
    backgroundColor: Colors.creditGreenBg,
  },
  matchBad: {
    backgroundColor: Colors.debitRedBg,
  },
  matchText: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.debitRedBg,
    borderRadius: Radii.sm,
    padding: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.debitRed,
  },
  primaryBtn: {
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: Shadows.elevated,
  },
  primaryBtnPressed: {
    backgroundColor: Colors.googleBlueDark,
  },
  btnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
