import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

interface UpiPinSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  amount?: number;
  bankLabel?: string;
  errorMessage?: string | null;
  submitting?: boolean;
  onClose: () => void;
  onSubmitPin: (pin: string) => void | Promise<void>;
}

const KEYPAD_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['CLR', '0', 'DEL'],
];

export function UpiPinSheet({
  visible,
  title,
  subtitle,
  amount,
  bankLabel = 'HDFC •••• 4821',
  errorMessage,
  submitting = false,
  onClose,
  onSubmitPin,
}: UpiPinSheetProps) {
  const [pin, setPin] = useState('');
  const shakeOffset = useRef(new Animated.Value(0)).current;
  const dotScales = useRef([0, 1, 2, 3].map(() => new Animated.Value(1))).current;
  const prevLen = useRef(0);

  useEffect(() => {
    if (!visible) {
      setPin('');
      prevLen.current = 0;
    }
  }, [visible]);

  useEffect(() => {
    const nextLen = pin.length;
    if (nextLen > prevLen.current && nextLen >= 1 && nextLen <= 4) {
      const target = dotScales[nextLen - 1];
      target.setValue(0.75);
      Animated.spring(target, {
        toValue: 1,
        tension: 180,
        friction: 6,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    }
    prevLen.current = nextLen;
  }, [dotScales, pin.length]);

  useEffect(() => {
    if (errorMessage) {
      setPin('');
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      Animated.sequence([
        Animated.timing(shakeOffset, { toValue: -10, duration: 55, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(shakeOffset, { toValue: 10, duration: 55, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(shakeOffset, { toValue: -8, duration: 55, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(shakeOffset, { toValue: 8, duration: 55, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(shakeOffset, { toValue: 0, duration: 55, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
      ]).start();
    }
  }, [errorMessage, shakeOffset]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (submitting) return;
      if (/^[0-9]$/.test(e.key)) {
        setPin((prev) => (prev.length < 4 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'Enter') {
        setPin((prev) => {
          if (prev.length === 4) {
            void onSubmitPin(prev);
          }
          return prev;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onSubmitPin, submitting, visible]);

  const handleKeyPress = (key: string) => {
    if (submitting) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    if (key === 'CLR') {
      setPin('');
      return;
    }
    if (key === 'DEL') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    setPin((prev) => (prev.length < 4 ? prev + key : prev));
  };

  const handleConfirm = () => {
    if (pin.length !== 4 || submitting) return;
    void onSubmitPin(pin);
  };

  if (!visible) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerBar}>
            <View style={styles.bankBlock}>
              <View style={styles.upiBadge}>
                <Text style={styles.upiBadgeText}>UPI</Text>
              </View>
              <View style={styles.headerMeta}>
                <Text style={styles.bankText}>{bankLabel}</Text>
                <Text style={styles.titleText} numberOfLines={1}>
                  {title}
                </Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close PIN sheet"
              testID="pin-close-btn"
              onPress={onClose}
              style={styles.closeBtn}
            >
              <AppIcon name="close" size={20} color={Colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>
                {subtitle ? subtitle : 'RECONPAY VERIFICATION'}
              </Text>
              {amount !== undefined && amount > 0 ? (
                <Text style={styles.summaryAmount}>{formatInr(amount)}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.pinPromptSection}>
            <Text style={styles.pinHeading}>
              {submitting ? 'PROCESSING SECURE PAYMENT...' : 'ENTER 4-DIGIT UPI PIN'}
            </Text>
            <Animated.View
              style={[styles.dotsRow, { transform: [{ translateX: shakeOffset }] }]}
              testID="pin-dots"
            >
              {[0, 1, 2, 3].map((idx) => {
                const filled = idx < pin.length;
                return (
                  <Animated.View
                    key={idx}
                    style={[
                      styles.dotBox,
                      filled ? styles.dotBoxActive : null,
                      errorMessage ? styles.dotBoxError : null,
                      { transform: [{ scale: dotScales[idx] }] },
                    ]}
                  >
                    <View
                      style={[
                        styles.dotInner,
                        filled ? styles.dotInnerFilled : null,
                      ]}
                    />
                  </Animated.View>
                );
              })}
            </Animated.View>
            {errorMessage ? (
              <Text style={styles.errorText} testID="pin-error-text">
                {errorMessage}
              </Text>
            ) : (
              <Text style={styles.helperText}>
                Verified via BCrypt before ledger execution
              </Text>
            )}
          </View>

          <View style={styles.keypad}>
            {KEYPAD_ROWS.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.keypadRow}>
                {row.map((key) => {
                  const isAction = key === 'CLR' || key === 'DEL';
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="button"
                      accessibilityLabel={`PIN key ${key}`}
                      testID={`pin-key-${key}`}
                      onPress={() => handleKeyPress(key)}
                      style={({ pressed }) => [
                        styles.keyButton,
                        isAction ? styles.keyButtonMuted : null,
                        pressed ? styles.keyButtonPressed : null,
                      ]}
                    >
                      {key === 'DEL' ? (
                        <AppIcon
                          name="backspace"
                          size={22}
                          color={Colors.textPrimary}
                        />
                      ) : (
                        <Text
                          style={[
                            styles.keyText,
                            isAction ? styles.keyActionText : null,
                          ]}
                        >
                          {key}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Confirm PIN"
            testID="pin-confirm-btn"
            disabled={pin.length !== 4 || submitting}
            onPress={handleConfirm}
            style={({ pressed }) => [
              styles.confirmBtn,
              pin.length !== 4 || submitting ? styles.confirmBtnDisabled : null,
              pressed && pin.length === 4 ? styles.confirmBtnPressed : null,
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <View style={styles.confirmRow}>
                <AppIcon name="check-circle" size={20} color={Colors.white} />
                <Text style={styles.confirmText}>
                  {amount !== undefined && amount > 0
                    ? `Confirm & Pay ${formatInr(amount)}`
                    : 'Verify PIN'}
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderCurve: 'continuous',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 26,
    gap: 14,
    boxShadow: Shadows.floating,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bankBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  upiBadge: {
    backgroundColor: Colors.googleBlueTint,
    borderRadius: 8,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  upiBadgeText: {
    color: Colors.googleBlue,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  headerMeta: {
    flex: 1,
    gap: 2,
  },
  bankText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  titleText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceMuted,
  },
  summaryCard: {
    backgroundColor: Colors.canvas,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  summaryAmount: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  pinPromptSection: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  pinHeading: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: Colors.textSecondary,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 14,
  },
  dotBox: {
    width: 48,
    height: 52,
    borderRadius: Radii.sm,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotBoxActive: {
    borderColor: Colors.googleBlue,
    backgroundColor: Colors.googleBlueTint,
  },
  dotBoxError: {
    borderColor: Colors.debitRed,
    backgroundColor: Colors.debitRedBg,
  },
  dotInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'transparent',
  },
  dotInnerFilled: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.googleBlue,
  },
  helperText: {
    fontSize: 12,
    color: Colors.textTertiary,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.debitRed,
    textAlign: 'center',
  },
  keypad: {
    gap: 8,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 8,
  },
  keyButton: {
    flex: 1,
    height: 52,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    backgroundColor: Colors.canvas,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyButtonMuted: {
    backgroundColor: Colors.surfaceMuted,
  },
  keyButtonPressed: {
    backgroundColor: Colors.googleBlueTint,
    borderColor: Colors.googleBlue,
  },
  keyText: {
    fontSize: 22,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  keyActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
    letterSpacing: 0.6,
  },
  confirmBtn: {
    height: 52,
    borderRadius: Radii.pill,
    borderCurve: 'continuous',
    backgroundColor: Colors.googleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: Shadows.elevated,
  },
  confirmBtnDisabled: {
    backgroundColor: Colors.borderStrong,
    boxShadow: 'none',
  },
  confirmBtnPressed: {
    backgroundColor: Colors.googleBlueDark,
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  confirmText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
