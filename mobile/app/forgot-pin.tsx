import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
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
import { OtpDeliveryBanner } from '@/src/components/OtpDeliveryBanner';
import { useAuth } from '@/src/context/AuthContext';
import { ApiError } from '@/src/lib/api';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { OtpRequestResponse } from '@/src/types/api';

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function ForgotPinScreen() {
  const params = useLocalSearchParams<{ phone?: string }>();
  const { user, requestOtp, verifyResetPinOtp } = useAuth();

  const initialPhone =
    typeof params.phone === 'string' && params.phone.trim()
      ? params.phone.trim()
      : user?.phone ?? '';

  const [phone, setPhone] = useState(initialPhone);
  const [otp, setOtp] = useState('');
  const [otpChallenge, setOtpChallenge] = useState<OtpRequestResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const handlePhoneChange = (nextPhone: string) => {
    setPhone(nextPhone);
    if (otpChallenge && nextPhone.trim() !== otpChallenge.phone) {
      setOtpChallenge(null);
      setSecondsLeft(0);
      setOtp('');
    }
  };

  const handleRequestResetOtp = async () => {
    const cleaned = phone.trim();
    if (!/^\d{10}$/.test(cleaned)) {
      setError('Enter your registered 10-digit mobile number');
      return;
    }
    setError(null);
    setRequestingOtp(true);
    try {
      const challenge = await requestOtp(cleaned, 'RESET_PIN');
      setOtpChallenge(challenge);
      setSecondsLeft(challenge.expiresInSeconds);
      setOtp('');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to send reset PIN OTP right now'
      );
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError(null);
    const cleanedPhone = phone.trim();
    const cleanedOtp = otp.trim();
    if (!otpChallenge || otpChallenge.phone !== cleanedPhone) {
      setError('Request a 6-digit reset OTP first');
      return;
    }
    if (!/^\d{6}$/.test(cleanedOtp)) {
      setError('Enter the 6-digit verification OTP');
      return;
    }

    setVerifying(true);
    try {
      const setup = await verifyResetPinOtp({ phone: cleanedPhone, otp: cleanedOtp });
      router.push({
        pathname: '/create-pin',
        params: {
          mode: 'reset',
          setupToken: setup.setupToken,
          phone: setup.phone,
          name: setup.name,
        },
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to verify reset OTP');
    } finally {
      setVerifying(false);
    }
  };

  const hasValidChallenge = otpChallenge !== null && otpChallenge.phone === phone.trim();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={styles.scroll}
      contentContainerStyle={styles.container}
    >
      <View style={styles.heroCard}>
        <View style={styles.iconCircle}>
          <AppIcon name="lock" size={26} color={Colors.googleBlue} />
        </View>
        <Text style={styles.title}>Reset UPI PIN</Text>
        <Text style={styles.subtitle}>
          Verify your registered mobile number via OTP to set a new 4-digit UPI PIN.
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>10-Digit Mobile Number</Text>
          <View style={styles.phoneRow}>
            <View style={styles.countryPrefix}>
              <Text style={styles.countryPrefixText}>+91</Text>
            </View>
            <TextInput
              testID="forgot-phone-input"
              value={phone}
              onChangeText={handlePhoneChange}
              keyboardType="phone-pad"
              maxLength={10}
              placeholder="9876543215"
              placeholderTextColor={Colors.textTertiary}
              style={[styles.input, styles.phoneInput]}
            />
          </View>
        </View>

        <Pressable
          testID="forgot-request-otp-btn"
          disabled={requestingOtp || verifying}
          onPress={handleRequestResetOtp}
          style={({ pressed }) => [
            hasValidChallenge ? styles.secondaryOtpBtn : styles.primaryBtn,
            pressed ? styles.pressed : null,
          ]}
        >
          {requestingOtp ? (
            <ActivityIndicator color={hasValidChallenge ? Colors.googleBlue : Colors.white} />
          ) : (
            <View style={styles.btnInner}>
              <AppIcon
                name="sms"
                size={17}
                color={hasValidChallenge ? Colors.googleBlue : Colors.white}
              />
              <Text
                style={
                  hasValidChallenge ? styles.secondaryOtpBtnText : styles.primaryBtnText
                }
              >
                {hasValidChallenge
                  ? secondsLeft > 0
                    ? `Resend OTP (${formatCountdown(secondsLeft)})`
                    : 'Resend Expired OTP'
                  : 'Send Reset OTP'}
              </Text>
            </View>
          )}
        </Pressable>

        {hasValidChallenge && otpChallenge ? (
          <>
            <OtpDeliveryBanner
              testID="forgot-otp-sent-banner"
              phone={otpChallenge.phone}
              deliveryChannel={otpChallenge.deliveryChannel}
              purposeLabel="Reset PIN"
            />

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.fieldLabel}>6-Digit Reset OTP</Text>
                <Text style={styles.expiryHint}>
                  {secondsLeft > 0 ? `Expires in ${formatCountdown(secondsLeft)}` : 'Expired'}
                </Text>
              </View>
              <TextInput
                testID="forgot-otp-input"
                value={otp}
                onChangeText={setOtp}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="••••••"
                placeholderTextColor={Colors.textTertiary}
                style={[styles.input, styles.otpInput]}
              />
            </View>

            <Pressable
              testID="forgot-verify-btn"
              disabled={verifying}
              onPress={handleVerifyOtp}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed ? styles.primaryBtnPressed : null,
              ]}
            >
              {verifying ? (
                <ActivityIndicator color={Colors.white} />
              ) : (
                <View style={styles.btnInner}>
                  <AppIcon name="arrow-forward" size={18} color={Colors.white} />
                  <Text style={styles.primaryBtnText}>Verify OTP & Continue</Text>
                </View>
              )}
            </Pressable>
          </>
        ) : null}

        {error ? (
          <View style={styles.errorBox} testID="forgot-error">
            <AppIcon name="alert-circle" size={16} color={Colors.debitRed} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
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
    width: 54,
    height: 54,
    borderRadius: 27,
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
  fieldGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  expiryHint: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.googleBlue,
    fontVariant: ['tabular-nums'],
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countryPrefix: {
    height: 46,
    paddingHorizontal: 12,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countryPrefixText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textSecondary,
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
  phoneInput: {
    flex: 1,
  },
  otpInput: {
    letterSpacing: 4,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  smsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.creditGreenBg,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: '#B7DFC2',
    padding: 12,
  },
  smsIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smsBody: {
    flex: 1,
    gap: 2,
  },
  smsTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.creditGreen,
  },
  smsMessage: {
    fontSize: 12,
    fontWeight: '500',
    color: Colors.textPrimary,
    lineHeight: 17,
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
  secondaryOtpBtn: {
    height: 44,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlueTint,
    borderWidth: 1,
    borderColor: Colors.googleBlueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryOtpBtnText: {
    color: Colors.googleBlue,
    fontSize: 14,
    fontWeight: '700',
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
  pressed: {
    opacity: 0.78,
  },
});
