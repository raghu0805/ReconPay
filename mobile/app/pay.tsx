import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { AvatarBadge } from '@/src/components/AvatarBadge';
import { PaymentSuccessScreen } from '@/src/components/PaymentSuccessScreen';
import { UpiPinSheet } from '@/src/components/UpiPinSheet';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { ApiError, createIdempotencyKey, reconpayApi } from '@/src/lib/api';
import { formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';
import type { PaymentMethod, TransferTrustStatusInfo } from '@/src/types/api';

export default function PayScreen() {
  const params = useLocalSearchParams<{
    recipient?: string;
    name?: string;
    via?: string;
    amount?: string;
    note?: string;
  }>();
  const { user, token, apiBaseUrl, setBalanceLocally } = useAuth();
  const { contacts, refreshAll, trustVersion } = useReconPay();

  const [recipientIdentifier, setRecipientIdentifier] = useState(
    typeof params.recipient === 'string' ? params.recipient : ''
  );
  const [isScanPay, setIsScanPay] = useState(params.via === 'SCAN_PAY');
  const [amountInput, setAmountInput] = useState(
    typeof params.amount === 'string' ? params.amount : ''
  );
  const [note, setNote] = useState(typeof params.note === 'string' ? params.note : '');
  const [formError, setFormError] = useState<string | null>(null);

  const [trustInfo, setTrustInfo] = useState<TransferTrustStatusInfo | null>(null);
  const [loadingTrust, setLoadingTrust] = useState(false);

  const [pinOpen, setPinOpen] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [intentKey, setIntentKey] = useState(() => createIdempotencyKey());
  const [receipt, setReceipt] = useState<{
    txGroupId: string;
    recipientName: string;
    amount: number;
    balance: number;
    note?: string;
    paymentMethod?: PaymentMethod;
  } | null>(null);

  const chipScale = useRef(new Animated.Value(0.95)).current;
  const ctaScale = useRef(new Animated.Value(1)).current;
  const useNativeDriver = Platform.OS !== 'web';

  useEffect(() => {
    if (typeof params.recipient === 'string' && params.recipient) {
      setRecipientIdentifier(params.recipient);
      setIsScanPay(params.via === 'SCAN_PAY');
    }
    if (typeof params.amount === 'string' && params.amount) {
      setAmountInput(params.amount);
    }
    if (typeof params.note === 'string' && params.note) {
      setNote(params.note);
    }
  }, [params.amount, params.note, params.recipient, params.via]);

  useEffect(() => {
    if (!recipientIdentifier.trim()) return;
    chipScale.setValue(0.92);
    Animated.spring(chipScale, {
      toValue: 1,
      tension: 120,
      friction: 8,
      useNativeDriver,
    }).start();
  }, [chipScale, recipientIdentifier, useNativeDriver]);

  const cleanedRecipient = recipientIdentifier.trim();
  const isResolvableIdentifier =
    /^\d{10}$/.test(cleanedRecipient) ||
    (cleanedRecipient.includes('@') && cleanedRecipient.length >= 4);

  useEffect(() => {
    if (!token || isScanPay || !isResolvableIdentifier) {
      setTrustInfo(null);
      setLoadingTrust(false);
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      setLoadingTrust(true);
      reconpayApi
        .getTransferTrustStatus(apiBaseUrl, token, cleanedRecipient)
        .then((info) => {
          if (active) setTrustInfo(info);
        })
        .catch(() => {
          if (active) setTrustInfo(null);
        })
        .finally(() => {
          if (active) setLoadingTrust(false);
        });
    }, 120);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [apiBaseUrl, cleanedRecipient, isResolvableIdentifier, isScanPay, token, trustVersion]);

  if (!user) return null;

  const parsedAmount = Number(amountInput);
  const matchedContact = contacts.find(
    (c) =>
      c.upiId.toLowerCase() === cleanedRecipient.toLowerCase() ||
      c.phone === cleanedRecipient
  );

  const handleSelectManualRecipient = (value: string) => {
    setFormError(null);
    setIsScanPay(false);
    setRecipientIdentifier(value);
  };

  const handleOpenPin = () => {
    setFormError(null);
    if (!cleanedRecipient) {
      setFormError('Select a friend or enter a phone / @reconpay ID');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 1) {
      setFormError('Enter an amount of at least ₹1.00');
      return;
    }
    if (!isScanPay && trustInfo) {
      if (trustInfo.trustStatus === 'NONE' && parsedAmount > 1) {
        setFormError(
          `First payment to ${trustInfo.recipientName} by phone/UPI is capped at ₹1.00. Send ₹1.00 for verification or use Scan & Pay.`
        );
        return;
      }
      if (trustInfo.trustStatus === 'PENDING_VERIFICATION') {
        setFormError(
          `Waiting for ${trustInfo.recipientName} to verify your ₹1.00 trial transfer before larger amounts unlock, or use Scan & Pay.`
        );
        return;
      }
      if (trustInfo.trustStatus === 'REJECTED') {
        setFormError(
          `${trustInfo.recipientName} declined manual transfers. Use Scan & Pay instead.`
        );
        return;
      }
    }
    setPinError(null);
    setIntentKey(createIdempotencyKey());
    setPinOpen(true);
  };

  const handleConfirmPin = async (pin: string) => {
    if (!token) return;
    setSubmitting(true);
    setPinError(null);
    try {
      const paymentMethod: PaymentMethod = isScanPay ? 'SCAN_PAY' : 'MANUAL';
      const res = await reconpayApi.p2pTransfer(
        apiBaseUrl,
        token,
        {
          recipientIdentifier: cleanedRecipient,
          amount: Number(parsedAmount.toFixed(2)),
          pin,
          note: note.trim() || undefined,
          paymentMethod,
        },
        intentKey
      );
      setBalanceLocally(res.balance);
      setPinOpen(false);
      setReceipt({
        ...res,
        note: note.trim() || undefined,
        paymentMethod: res.paymentMethod ?? paymentMethod,
      });
      await refreshAll();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'FIRST_TIME_TRUST_LIMIT' ||
          err.code === 'RECEIVER_VERIFICATION_PENDING' ||
          err.code === 'SENDER_NOT_VERIFIED')
      ) {
        setPinOpen(false);
        setFormError(err.message);
      } else {
        setPinError(err instanceof ApiError ? err.message : 'Transfer failed');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (receipt) {
    return (
      <PaymentSuccessScreen
        recipientName={receipt.recipientName}
        amount={receipt.amount}
        txGroupId={receipt.txGroupId}
        balance={receipt.balance}
        note={receipt.note}
        verifiedLabel={
          receipt.paymentMethod === 'SCAN_PAY'
            ? 'UPI QR Payment Verified'
            : receipt.amount === 1
              ? '₹1.00 Trial Sent • Verification Requested'
              : 'UPI Payment Verified'
        }
        onDone={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/(tabs)');
          }
        }}
      />
    );
  }

  const presetAmounts =
    !isScanPay && trustInfo?.trustStatus === 'NONE'
      ? [1, 100, 200, 500, 1000]
      : [100, 200, 500, 1000];

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={styles.scroll}
      contentContainerStyle={styles.container}
    >
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.label}>Select Friend</Text>
          <Pressable
            testID="pay-open-scan-btn"
            onPress={() => router.replace('/scan')}
            style={({ pressed }) => [styles.scanShortcut, pressed ? styles.pressed : null]}
          >
            <AppIcon name="qr-scan" size={14} color={Colors.googleBlue} />
            <Text style={styles.scanShortcutText}>Scan &amp; Pay QR</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {contacts.map((c) => {
            const selected =
              cleanedRecipient.toLowerCase() === c.upiId.toLowerCase() ||
              cleanedRecipient === c.phone;
            return (
              <Animated.View
                key={c.id}
                style={selected ? { transform: [{ scale: chipScale }] } : undefined}
              >
                <Pressable
                  testID={`pay-contact-${c.phone}`}
                  onPress={() => handleSelectManualRecipient(c.upiId)}
                  style={[styles.contactChip, selected ? styles.contactChipSelected : null]}
                >
                  <AvatarBadge name={c.name} color={c.avatarColor} size={28} />
                  <Text
                    style={[
                      styles.contactChipName,
                      selected ? styles.contactChipNameSelected : null,
                    ]}
                  >
                    {c.name.split(' ')[0]}
                  </Text>
                </Pressable>
              </Animated.View>
            );
          })}
        </ScrollView>

        <Text style={styles.label}>Phone Number or @reconpay ID</Text>
        <View style={styles.inputRow}>
          <TextInput
            testID="pay-recipient-input"
            value={recipientIdentifier}
            onChangeText={handleSelectManualRecipient}
            autoCapitalize="none"
            placeholder="e.g. eswar@reconpay or 9876543216"
            placeholderTextColor={Colors.textTertiary}
            style={styles.inputInline}
          />
          {recipientIdentifier.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear recipient"
              onPress={() => handleSelectManualRecipient('')}
            >
              <AppIcon name="close" size={16} color={Colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        {matchedContact ? (
          <View style={styles.verifiedRecipient} testID="pay-verified-recipient">
            <AvatarBadge name={matchedContact.name} color={matchedContact.avatarColor} size={32} />
            <View style={styles.verifiedRecipientInfo}>
              <Text style={styles.verifiedRecipientName}>{matchedContact.name}</Text>
              <Text style={styles.verifiedRecipientUpi}>
                {`Banking name: ${matchedContact.name} • ${matchedContact.upiId}`}
              </Text>
            </View>
            <AppIcon name="shield-check" size={18} color={Colors.creditGreen} />
          </View>
        ) : null}

        {isScanPay ? (
          <View style={styles.scanModeBanner} testID="pay-scan-mode-badge">
            <AppIcon name="qr-scan" size={17} color={Colors.creditGreen} />
            <View style={styles.trustTextWrap}>
              <Text style={styles.scanModeTitle}>Scan &amp; Pay Mode Active</Text>
              <Text style={styles.scanModeSub}>
                Pay any amount directly via QR without ₹1 first-time limit
              </Text>
            </View>
          </View>
        ) : loadingTrust ? (
          <Text style={styles.trustLoading}>Checking first-time transfer verification status…</Text>
        ) : trustInfo ? (
          <View
            testID="pay-trust-banner"
            style={[
              styles.trustBanner,
              trustInfo.trustStatus === 'VERIFIED'
                ? styles.trustVerified
                : trustInfo.trustStatus === 'REJECTED'
                  ? styles.trustRejected
                  : styles.trustPending,
            ]}
          >
            <AppIcon
              name={
                trustInfo.trustStatus === 'VERIFIED'
                  ? 'shield-check'
                  : trustInfo.trustStatus === 'REJECTED'
                    ? 'alert-circle'
                    : 'lock'
              }
              size={18}
              color={
                trustInfo.trustStatus === 'VERIFIED'
                  ? Colors.creditGreen
                  : trustInfo.trustStatus === 'REJECTED'
                    ? Colors.debitRed
                    : Colors.pendingAmber
              }
            />
            <View style={styles.trustTextWrap}>
              <Text
                style={[
                  styles.trustTitle,
                  trustInfo.trustStatus === 'VERIFIED'
                    ? { color: Colors.creditGreen }
                    : trustInfo.trustStatus === 'REJECTED'
                      ? { color: Colors.debitRed }
                      : { color: Colors.pendingAmber },
                ]}
              >
                {trustInfo.trustStatus === 'NONE'
                  ? `First-time limit: ₹1.00 max to ${trustInfo.recipientName}`
                  : trustInfo.trustStatus === 'PENDING_VERIFICATION'
                    ? `Awaiting ${trustInfo.recipientName}'s authenticity approval`
                    : trustInfo.trustStatus === 'REJECTED'
                      ? `Blocked by ${trustInfo.recipientName}`
                      : `Verified authentic by ${trustInfo.recipientName}`}
              </Text>
              <Text style={styles.trustSub}>
                {trustInfo.trustStatus === 'NONE'
                  ? `Send ₹1.00 first. After ${trustInfo.recipientName} verifies you, higher amounts unlock (or use Scan & Pay).`
                  : trustInfo.trustStatus === 'PENDING_VERIFICATION'
                    ? `Your ₹1.00 trial transfer was delivered. Larger manual transfers unlock as soon as ${trustInfo.recipientName} approves.`
                    : trustInfo.trustStatus === 'REJECTED'
                      ? `${trustInfo.recipientName} declined manual transfers. Scan & Pay remains available.`
                      : 'Receiver verified you as authentic. Large amounts enabled.'}
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      <View style={styles.amountCard}>
        <Text style={styles.amountCaption}>You are sending</Text>
        <View style={styles.amountRow}>
          <Text style={styles.rupeePrefix}>₹</Text>
          <TextInput
            testID="pay-amount-input"
            value={amountInput}
            onChangeText={(txt) => {
              setFormError(null);
              setAmountInput(txt);
            }}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={Colors.textTertiary}
            style={styles.amountInput}
          />
        </View>
        <View style={styles.presetsRow}>
          {presetAmounts.map((preset) => (
            <Pressable
              key={preset}
              testID={`pay-preset-${preset}`}
              onPress={() => {
                setFormError(null);
                setAmountInput(String(preset));
              }}
              style={[
                styles.presetChip,
                parsedAmount === preset ? styles.presetChipActive : null,
              ]}
            >
              <Text
                style={[
                  styles.presetChipText,
                  parsedAmount === preset ? styles.presetChipTextActive : null,
                ]}
              >
                {`₹${preset}`}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          testID="pay-note-input"
          value={note}
          onChangeText={setNote}
          placeholder="Add a note (optional)"
          placeholderTextColor={Colors.textTertiary}
          style={styles.noteInput}
        />
      </View>

      {formError ? (
        <View style={styles.errorBox} testID="pay-error-box">
          <Text style={styles.errorText}>{formError}</Text>
        </View>
      ) : null}

      <Animated.View style={{ transform: [{ scale: ctaScale }] }}>
        <Pressable
          testID="pay-continue-btn"
          onPressIn={() => {
            Animated.spring(ctaScale, {
              toValue: 0.96,
              tension: 150,
              friction: 8,
              useNativeDriver,
            }).start();
          }}
          onPressOut={() => {
            Animated.spring(ctaScale, {
              toValue: 1,
              tension: 150,
              friction: 8,
              useNativeDriver,
            }).start();
          }}
          onPress={handleOpenPin}
          style={({ pressed }) => [styles.primaryBtn, pressed ? styles.primaryPressed : null]}
        >
          <Text style={styles.primaryBtnText}>
            {Number.isFinite(parsedAmount) && parsedAmount > 0
              ? `Proceed to Pay ${formatInr(parsedAmount)}`
              : 'Proceed to Enter PIN'}
          </Text>
        </Pressable>
      </Animated.View>

      <UpiPinSheet
        visible={pinOpen}
        title={isScanPay ? 'Confirm Scan & Pay' : 'Confirm P2P Transfer'}
        subtitle={`To ${cleanedRecipient}`}
        amount={Number.isFinite(parsedAmount) ? parsedAmount : 0}
        bankLabel={user.bankLabel}
        errorMessage={pinError}
        submitting={submitting}
        onClose={() => {
          if (!submitting) setPinOpen(false);
        }}
        onSubmitPin={handleConfirmPin}
      />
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
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  scanShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scanShortcutText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.googleBlue,
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 4,
  },
  contactChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.canvas,
    paddingVertical: 5,
    paddingLeft: 5,
    paddingRight: 12,
  },
  contactChipSelected: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlue,
  },
  contactChipName: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  contactChipNameSelected: {
    color: Colors.googleBlue,
    fontWeight: '700',
  },
  inputRow: {
    height: 46,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.canvas,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputInline: {
    flex: 1,
    fontSize: 14,
    color: Colors.textPrimary,
  },
  verifiedRecipient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.creditGreenBg,
    borderRadius: Radii.md,
    padding: 10,
  },
  verifiedRecipientInfo: {
    flex: 1,
    gap: 1,
  },
  verifiedRecipientName: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  verifiedRecipientUpi: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.creditGreen,
  },
  scanModeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.creditGreenBg,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: '#B7DFC2',
    padding: 10,
  },
  scanModeTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.creditGreen,
  },
  scanModeSub: {
    fontSize: 11,
    color: Colors.textPrimary,
  },
  trustLoading: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  trustBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 10,
  },
  trustPending: {
    backgroundColor: Colors.pendingAmberBg,
    borderColor: '#F3D299',
  },
  trustVerified: {
    backgroundColor: Colors.creditGreenBg,
    borderColor: '#B7DFC2',
  },
  trustRejected: {
    backgroundColor: Colors.debitRedBg,
    borderColor: '#F5B8B2',
  },
  trustTextWrap: {
    flex: 1,
    gap: 2,
  },
  trustTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  trustSub: {
    fontSize: 11,
    color: Colors.textPrimary,
    lineHeight: 16,
  },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  presetChip: {
    borderRadius: Radii.pill,
    backgroundColor: Colors.canvas,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  presetChipActive: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlue,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  presetChipTextActive: {
    color: Colors.googleBlue,
  },
  amountCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    boxShadow: Shadows.card,
  },
  amountCaption: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  rupeePrefix: {
    fontSize: 34,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  amountInput: {
    minWidth: 110,
    fontSize: 42,
    fontWeight: '800',
    color: Colors.textPrimary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  noteInput: {
    width: '100%',
    maxWidth: 260,
    height: 40,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: 16,
    textAlign: 'center',
    fontSize: 13,
    color: Colors.textPrimary,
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
  pressed: {
    opacity: 0.78,
  },
});
