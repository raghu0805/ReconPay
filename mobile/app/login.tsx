import { router, usePathname } from 'expo-router';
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
import { AvatarBadge } from '@/src/components/AvatarBadge';
import { OtpDeliveryBanner } from '@/src/components/OtpDeliveryBanner';
import { useAuth } from '@/src/context/AuthContext';
import { ApiError, DemoUserSummary, reconpayApi } from '@/src/lib/api';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { OtpPurpose, OtpRequestResponse } from '@/src/types/api';

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function LoginScreen() {
  const {
    user,
    apiBaseUrl,
    setApiBaseUrl,
    requestOtp,
    demoLogin,
    verifyOtpLogin,
    verifyRegisterOtp,
  } = useAuth();
  const pathname = usePathname();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [demoUsers, setDemoUsers] = useState<DemoUserSummary[]>([]);
  const [loadingDemos, setLoadingDemos] = useState(true);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [pin, setPin] = useState('');
  const [serverInput, setServerInput] = useState(apiBaseUrl);
  const [showServerConfig, setShowServerConfig] = useState(false);

  const [otpChallenge, setOtpChallenge] = useState<OtpRequestResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activePurpose: OtpPurpose = mode === 'login' ? 'LOGIN' : 'REGISTER';

  useEffect(() => {
    if (pathname === '/login' && user && !submitting) {
      if (router.canDismiss()) {
        router.dismissAll();
      }
      router.replace('/(tabs)');
    }
  }, [pathname, user, submitting]);

  useEffect(() => {
    setServerInput(apiBaseUrl);
    let active = true;
    setLoadingDemos(true);
    reconpayApi
      .getDemoUsers(apiBaseUrl)
      .then((list) => {
        if (active) setDemoUsers(list);
      })
      .catch(() => {
        if (active) setDemoUsers([]);
      })
      .finally(() => {
        if (active) setLoadingDemos(false);
      });
    return () => {
      active = false;
    };
  }, [apiBaseUrl]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const sendOtpForPhone = async (targetPhone: string, purpose: OtpPurpose) => {
    const cleaned = targetPhone.trim();
    if (!/^\d{10}$/.test(cleaned)) {
      setError('Enter a valid 10-digit mobile number');
      return;
    }
    setError(null);
    setRequestingOtp(true);
    try {
      const challenge = await requestOtp(cleaned, purpose);
      setOtpChallenge(challenge);
      setSecondsLeft(challenge.expiresInSeconds);
      setOtp('');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to send verification OTP from backend'
      );
    } finally {
      setRequestingOtp(false);
    }
  };

  const handlePhoneChange = (nextPhone: string) => {
    const prevMatched = demoUsers.some((d) => d.phone === phone.trim());
    const nextMatched = demoUsers.some((d) => d.phone === nextPhone.trim());
    setPhone(nextPhone);
    setError(null);
    if (otpChallenge && nextPhone.trim() !== otpChallenge.phone) {
      setOtpChallenge(null);
      setSecondsLeft(0);
      setOtp('');
    }
    if (prevMatched && !nextMatched && pin === '1234') {
      setPin('');
    }
  };

  const handleModeSwitch = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError(null);
    setOtpChallenge(null);
    setSecondsLeft(0);
    setOtp('');
    setPhone('');
    setPin('');
  };

  const cleanedPhone = phone.trim();
  const matchedDemo =
    mode === 'login'
      ? demoUsers.find((d) => d.phone === cleanedPhone) ?? null
      : null;
  const isDemoLogin = matchedDemo !== null;

  const handleSubmit = async () => {
    setError(null);
    if (mode === 'login' && isDemoLogin) {
      if (!/^\d{4}$/.test(pin.trim())) {
        setError('Enter your 4-digit UPI PIN');
        return;
      }
      setSubmitting(true);
      try {
        await demoLogin(cleanedPhone, pin.trim());
        if (router.canDismiss()) {
          router.dismissAll();
        }
        router.replace('/(tabs)');
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to sign in to demo wallet'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!otpChallenge) {
      setError('Request and enter your 6-digit OTP first');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit verification OTP');
      return;
    }
    if (mode === 'login' && !/^\d{4}$/.test(pin.trim())) {
      setError('Enter your 4-digit UPI PIN');
      return;
    }
    if (mode === 'register' && name.trim().length < 2) {
      setError('Enter your full name to register');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await verifyOtpLogin(cleanedPhone, otp.trim(), pin.trim());
        if (router.canDismiss()) {
          router.dismissAll();
        }
        router.replace('/(tabs)');
      } else {
        const setup = await verifyRegisterOtp({
          name: name.trim(),
          phone: cleanedPhone,
          otp: otp.trim(),
        });
        router.push({
          pathname: '/create-pin',
          params: {
            mode: 'create',
            setupToken: setup.setupToken,
            phone: setup.phone,
            name: setup.name,
          },
        });
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to verify OTP with ReconPay backend'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemoLogin = async (demo: DemoUserSummary) => {
    setMode('login');
    setPhone(demo.phone);
    setPin('1234');
    setOtpChallenge(null);
    setSecondsLeft(0);
    setOtp('');
    setError(null);
    setSubmitting(true);
    try {
      await demoLogin(demo.phone, '1234');
      if (router.canDismiss()) {
        router.dismissAll();
      }
      router.replace('/(tabs)');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INVALID_PIN') {
        setPin('');
        setError(
          `PIN was changed for ${demo.name}. Enter your updated 4-digit UPI PIN above to sign in.`
        );
      } else {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to sign in to demo wallet'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveServerUrl = async () => {
    await setApiBaseUrl(serverInput);
    setShowServerConfig(false);
  };

  const hasValidChallenge =
    otpChallenge !== null &&
    otpChallenge.phone === phone.trim() &&
    otpChallenge.purpose === activePurpose;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={styles.scroll}
      contentContainerStyle={styles.container}
    >
      <View style={styles.brandHeader}>
        <View style={styles.brandIcon}>
          <AppIcon name="wallet" size={28} color={Colors.white} />
        </View>
        <Text style={styles.brandTitle} testID="brand-title">
          ReconPay
        </Text>
        <Text style={styles.brandSub}>
          GPay-style payments with OTP security & instant demo wallets
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.segmented}>
          <Pressable
            testID="tab-signin"
            onPress={() => handleModeSwitch('login')}
            style={[styles.segmentBtn, mode === 'login' ? styles.segmentActive : null]}
          >
            <Text
              style={[
                styles.segmentText,
                mode === 'login' ? styles.segmentTextActive : null,
              ]}
            >
              Sign In
            </Text>
          </Pressable>
          <Pressable
            testID="tab-register"
            onPress={() => handleModeSwitch('register')}
            style={[styles.segmentBtn, mode === 'register' ? styles.segmentActive : null]}
          >
            <Text
              style={[
                styles.segmentText,
                mode === 'register' ? styles.segmentTextActive : null,
              ]}
            >
              Register Wallet
            </Text>
          </Pressable>
        </View>

        {mode === 'register' ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Full Name</Text>
            <TextInput
              testID="input-name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Rohan Verma"
              placeholderTextColor={Colors.textTertiary}
              style={styles.input}
            />
          </View>
        ) : null}

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>10-Digit Mobile Number</Text>
          <View style={styles.phoneRow}>
            <View style={styles.countryPrefix}>
              <Text style={styles.countryPrefixText}>+91</Text>
            </View>
            <TextInput
              testID="input-phone"
              value={phone}
              onChangeText={handlePhoneChange}
              keyboardType="phone-pad"
              maxLength={10}
              placeholder="Enter 10-digit mobile number"
              placeholderTextColor={Colors.textTertiary}
              style={[styles.input, styles.phoneInput]}
            />
          </View>
        </View>

        {isDemoLogin && matchedDemo ? (
          <>
            <View style={styles.smsBanner} testID="demo-bypass-banner">
              <View style={styles.smsIconWrap}>
                <AppIcon name="shield-check" size={18} color={Colors.creditGreen} />
              </View>
              <View style={styles.smsBody}>
                <Text style={styles.smsTitle}>
                  Demo wallet ({matchedDemo.name}) • No OTP needed
                </Text>
                <Text style={styles.smsMessage}>
                  OTP authentication is removed for demo accounts. Enter your 4-digit UPI PIN (default 1234).
                </Text>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.fieldLabel}>4-Digit UPI PIN</Text>
              </View>
              <TextInput
                testID="input-pin"
                value={pin}
                onChangeText={setPin}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={4}
                placeholder="1234"
                placeholderTextColor={Colors.textTertiary}
                style={styles.input}
              />
            </View>

            <Pressable
              testID="auth-submit-btn"
              disabled={submitting}
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed ? styles.primaryBtnPressed : null,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={Colors.white} />
              ) : (
                <View style={styles.btnInner}>
                  <AppIcon name="shield-check" size={18} color={Colors.white} />
                  <Text style={styles.primaryBtnText}>Sign In to Demo Wallet</Text>
                </View>
              )}
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              testID="request-otp-btn"
              disabled={requestingOtp || submitting}
              onPress={() => sendOtpForPhone(phone, activePurpose)}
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
                      : mode === 'login'
                        ? 'Get Verification OTP'
                        : 'Send Registration OTP'}
                  </Text>
                </View>
              )}
            </Pressable>

            {hasValidChallenge && otpChallenge ? (
              <>
                <OtpDeliveryBanner
                  testID="otp-sent-banner"
                  phone={otpChallenge.phone}
                  deliveryChannel={otpChallenge.deliveryChannel}
                  purposeLabel={mode === 'register' ? 'Registration OTP' : 'Sign-in OTP'}
                />

                <View style={styles.fieldGroup}>
                  <View style={styles.labelRow}>
                    <Text style={styles.fieldLabel}>6-Digit OTP from Message</Text>
                    <Text style={styles.expiryHint}>
                      {secondsLeft > 0 ? `Expires in ${formatCountdown(secondsLeft)}` : 'Expired'}
                    </Text>
                  </View>
                  <TextInput
                    testID="input-otp"
                    value={otp}
                    onChangeText={setOtp}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder="••••••"
                    placeholderTextColor={Colors.textTertiary}
                    style={[styles.input, styles.otpInput]}
                  />
                </View>

                {mode === 'login' ? (
                  <View style={styles.fieldGroup}>
                    <View style={styles.labelRow}>
                      <Text style={styles.fieldLabel}>4-Digit UPI PIN</Text>
                    </View>
                    <TextInput
                      testID="input-pin"
                      value={pin}
                      onChangeText={setPin}
                      keyboardType="number-pad"
                      secureTextEntry
                      maxLength={4}
                      placeholder="1234"
                      placeholderTextColor={Colors.textTertiary}
                      style={styles.input}
                    />
                  </View>
                ) : null}

                <Pressable
                  testID="auth-submit-btn"
                  disabled={submitting}
                  onPress={handleSubmit}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed ? styles.primaryBtnPressed : null,
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color={Colors.white} />
                  ) : (
                    <View style={styles.btnInner}>
                      <AppIcon
                        name={mode === 'login' ? 'shield-check' : 'arrow-forward'}
                        size={18}
                        color={Colors.white}
                      />
                      <Text style={styles.primaryBtnText}>
                        {mode === 'login'
                          ? 'Verify OTP & Enter Wallet'
                          : 'Verify OTP & Continue'}
                      </Text>
                    </View>
                  )}
                </Pressable>
              </>
            ) : (
              <View style={styles.otpHintRow}>
                <AppIcon name="shield-check" size={15} color={Colors.textSecondary} />
                <Text style={styles.otpHintText}>
                  {mode === 'login'
                    ? 'Step 1: Request OTP • Step 2: Enter OTP & UPI PIN to unlock wallet'
                    : 'Step 1: Request OTP • Step 2: Verify OTP to create your UPI PIN'}
                </Text>
              </View>
            )}
          </>
        )}

        {mode === 'login' ? (
          <Pressable
            testID="forgot-pin-link"
            onPress={() =>
              router.push({
                pathname: '/forgot-pin',
                params: /^\d{10}$/.test(phone.trim()) ? { phone: phone.trim() } : {},
              })
            }
            style={({ pressed }) => [
              styles.forgotPinRow,
              pressed ? styles.pressed : null,
            ]}
          >
            <AppIcon name="lock" size={14} color={Colors.googleBlue} />
            <Text style={styles.forgotPinText}>Forgot UPI PIN? Reset with OTP</Text>
          </Pressable>
        ) : null}

        {error ? (
          <View style={styles.errorBox} testID="auth-error">
            <AppIcon name="alert-circle" size={16} color={Colors.debitRed} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.demoHeader}>
          <Text style={styles.demoTitle}>Quick Demo Wallets (No OTP Required)</Text>
          <Text style={styles.demoHint}>
            Tap any demo wallet for instant sign-in without OTP (default PIN: 1234)
          </Text>
        </View>

        {loadingDemos ? (
          <ActivityIndicator color={Colors.googleBlue} />
        ) : demoUsers.length === 0 ? (
          <Text style={styles.emptyDemos}>
            Backend not reachable at {apiBaseUrl}. Ensure Java backend is running on port 8080.
          </Text>
        ) : (
          <View style={styles.demoGrid}>
            {demoUsers.map((demo) => {
              const isSelected = isDemoLogin && demo.phone === cleanedPhone;
              return (
                <Pressable
                  key={demo.id}
                  testID={`demo-login-${demo.phone}`}
                  disabled={requestingOtp || submitting}
                  onPress={() => handleQuickDemoLogin(demo)}
                  style={({ pressed }) => [
                    styles.demoChip,
                    isSelected ? styles.demoChipActive : null,
                    pressed ? styles.demoChipPressed : null,
                  ]}
                >
                  <AvatarBadge name={demo.name} color={demo.avatarColor} size={38} />
                  <View style={styles.demoInfo}>
                    <Text style={styles.demoName} numberOfLines={1}>
                      {demo.name}
                    </Text>
                    <Text style={styles.demoUpi} numberOfLines={1}>
                      {`${demo.upiId} • ${demo.phone}`}
                    </Text>
                  </View>
                  <AppIcon name="arrow-forward" size={16} color={Colors.googleBlue} />
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      <Pressable
        onPress={() => setShowServerConfig((prev) => !prev)}
        style={styles.serverToggle}
      >
        <AppIcon name="server" size={14} color={Colors.textSecondary} />
        <Text style={styles.serverToggleText}>API Server: {apiBaseUrl}</Text>
      </Pressable>

      {showServerConfig ? (
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Java Backend URL</Text>
          <TextInput
            value={serverInput}
            onChangeText={setServerInput}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="http://localhost:8080"
            style={styles.input}
          />
          <Pressable onPress={handleSaveServerUrl} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>Save Server URL</Text>
          </Pressable>
        </View>
      ) : null}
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
    paddingTop: 40,
    paddingBottom: 40,
    gap: 16,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  brandHeader: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  brandIcon: {
    width: 58,
    height: 58,
    borderRadius: 20,
    borderCurve: 'continuous',
    backgroundColor: Colors.googleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: Shadows.elevated,
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.4,
  },
  brandSub: {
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
  segmented: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.pill,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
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
  forgotPinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  forgotPinText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.googleBlue,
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
  otpHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.canvas,
    borderRadius: Radii.sm,
    padding: 10,
  },
  otpHintText: {
    flex: 1,
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '500',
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
  demoHeader: {
    gap: 2,
  },
  demoTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  demoHint: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  emptyDemos: {
    fontSize: 13,
    color: Colors.debitRed,
  },
  demoGrid: {
    gap: 8,
  },
  demoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.canvas,
  },
  demoChipActive: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlue,
  },
  demoChipPressed: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlue,
  },
  demoInfo: {
    flex: 1,
    gap: 1,
  },
  demoName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  demoUpi: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  serverToggleText: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  secondaryBtn: {
    height: 42,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: Colors.googleBlue,
    fontWeight: '700',
    fontSize: 14,
  },
  pressed: {
    opacity: 0.78,
  },
});
