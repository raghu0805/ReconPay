import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { AvatarBadge } from '@/src/components/AvatarBadge';
import { formatInr } from '@/src/lib/format';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

interface ConfettiSpec {
  angleDeg: number;
  distance: number;
  size: number;
  color: string;
}

const CONFETTI_BURST: readonly ConfettiSpec[] = [
  { angleDeg: -155, distance: 78, size: 9, color: '#FBBC04' },
  { angleDeg: -118, distance: 86, size: 7, color: '#34A853' },
  { angleDeg: -62, distance: 86, size: 8, color: '#8AB4F8' },
  { angleDeg: -25, distance: 78, size: 9, color: '#EA4335' },
  { angleDeg: 28, distance: 74, size: 7, color: '#FBBC04' },
  { angleDeg: 152, distance: 74, size: 8, color: '#81C995' },
  { angleDeg: -90, distance: 92, size: 6, color: '#FFFFFF' },
  { angleDeg: 90, distance: 84, size: 6, color: '#FDE293' },
];

interface PaymentSuccessScreenProps {
  variant?: 'payment' | 'refund';
  recipientName: string;
  amount: number;
  txGroupId: string;
  balance: number;
  note?: string;
  subtitleLabel?: string;
  verifiedLabel?: string;
  referenceLabel?: string;
  screenTestID?: string;
  doneTestID?: string;
  onDone: () => void;
}

export function PaymentSuccessScreen({
  variant = 'payment',
  recipientName,
  amount,
  txGroupId,
  balance,
  note,
  subtitleLabel,
  verifiedLabel,
  referenceLabel,
  screenTestID,
  doneTestID,
  onDone,
}: PaymentSuccessScreenProps) {
  const badgeScale = useRef(new Animated.Value(0.25)).current;
  const badgeRotate = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const contentTranslateY = useRef(new Animated.Value(24)).current;
  const rippleOne = useRef(new Animated.Value(0)).current;
  const rippleTwo = useRef(new Animated.Value(0)).current;
  const confettiProgress = useRef(new Animated.Value(0)).current;

  const [displayAmount, setDisplayAmount] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    const entrance = Animated.parallel([
      Animated.spring(badgeScale, {
        toValue: 1,
        tension: 75,
        friction: 6,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(badgeRotate, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.back(1.6)),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.sequence([
        Animated.delay(140),
        Animated.spring(checkScale, {
          toValue: 1,
          tension: 110,
          friction: 7,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
      Animated.sequence([
        Animated.delay(120),
        Animated.timing(confettiProgress, {
          toValue: 1,
          duration: 720,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
      Animated.sequence([
        Animated.delay(180),
        Animated.parallel([
          Animated.timing(contentOpacity, {
            toValue: 1,
            duration: 360,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.spring(contentTranslateY, {
            toValue: 0,
            tension: 70,
            friction: 9,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]),
    ]);

    const pulseLoop = Animated.loop(
      Animated.stagger(550, [
        Animated.sequence([
          Animated.timing(rippleOne, {
            toValue: 1,
            duration: 1500,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(rippleOne, {
            toValue: 0,
            duration: 0,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.sequence([
          Animated.timing(rippleTwo, {
            toValue: 1,
            duration: 1500,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(rippleTwo, {
            toValue: 0,
            duration: 0,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ])
    );

    entrance.start();
    pulseLoop.start();

    // Smooth count-up of rupee amount over ~420ms
    let frameId = 0;
    const durationMs = 420;
    const startedAt = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayAmount(Number((amount * eased).toFixed(2)));
      if (t < 1 && typeof requestAnimationFrame === 'function') {
        frameId = requestAnimationFrame(tick);
      } else {
        setDisplayAmount(amount);
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      frameId = requestAnimationFrame(tick);
    } else {
      setDisplayAmount(amount);
    }

    return () => {
      entrance.stop();
      pulseLoop.stop();
      if (frameId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(frameId);
      }
    };
  }, [
    amount,
    badgeRotate,
    badgeScale,
    checkScale,
    confettiProgress,
    contentOpacity,
    contentTranslateY,
    rippleOne,
    rippleTwo,
  ]);

  const badgeSpin = badgeRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['-16deg', '0deg'],
  });

  const rippleOneScale = rippleOne.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.25],
  });
  const rippleOneOpacity = rippleOne.interpolate({
    inputRange: [0, 0.25, 1],
    outputRange: [0.45, 0.28, 0],
  });

  const rippleTwoScale = rippleTwo.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.25],
  });
  const rippleTwoOpacity = rippleTwo.interpolate({
    inputRange: [0, 0.25, 1],
    outputRange: [0.4, 0.24, 0],
  });

  const resolvedScreenTestID =
    screenTestID ?? (variant === 'refund' ? 'refund-success-screen' : 'p2p-success-screen');
  const resolvedDoneTestID =
    doneTestID ?? (variant === 'refund' ? 'refund-done-btn' : 'p2p-done-btn');
  const resolvedSubtitle =
    subtitleLabel ??
    (variant === 'refund' ? `Refunded to ${recipientName}` : `Paid to ${recipientName}`);
  const resolvedVerified =
    verifiedLabel ?? (variant === 'refund' ? 'UPI Refund Reconciled' : 'UPI Payment Verified');
  const resolvedReferenceLabel =
    referenceLabel ?? (variant === 'refund' ? 'Split Reference' : 'Transaction ID');

  return (
    <View style={styles.screen} testID={resolvedScreenTestID}>
      <View style={styles.stage} testID="payment-success-animation">
        <Animated.View
          pointerEvents="none"
          testID="payment-ripple-0"
          style={[
            styles.rippleRing,
            {
              opacity: rippleOneOpacity,
              transform: [{ scale: rippleOneScale }],
            },
          ]}
        />
        <Animated.View
          pointerEvents="none"
          testID="payment-ripple-1"
          style={[
            styles.rippleRing,
            {
              opacity: rippleTwoOpacity,
              transform: [{ scale: rippleTwoScale }],
            },
          ]}
        />

        {CONFETTI_BURST.map((spec, index) => {
          const rad = (spec.angleDeg * Math.PI) / 180;
          const targetX = Math.cos(rad) * spec.distance;
          const targetY = Math.sin(rad) * spec.distance;
          const translateX = confettiProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [0, targetX],
          });
          const translateY = confettiProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [0, targetY],
          });
          const dotOpacity = confettiProgress.interpolate({
            inputRange: [0, 0.2, 0.85, 1],
            outputRange: [0, 1, 0.9, 0],
          });
          const dotScale = confettiProgress.interpolate({
            inputRange: [0, 0.3, 1],
            outputRange: [0.3, 1.2, 0.7],
          });
          return (
            <Animated.View
              key={index}
              pointerEvents="none"
              testID={`payment-confetti-${index}`}
              style={[
                styles.confettiDot,
                {
                  width: spec.size,
                  height: spec.size,
                  borderRadius: spec.size / 2,
                  backgroundColor: spec.color,
                  opacity: dotOpacity,
                  transform: [{ translateX }, { translateY }, { scale: dotScale }],
                },
              ]}
            />
          );
        })}

        <Animated.View
          testID="payment-success-badge"
          style={[
            styles.badgeCircle,
            {
              transform: [{ scale: badgeScale }, { rotate: badgeSpin }],
            },
          ]}
        >
          <Animated.View style={{ transform: [{ scale: checkScale }] }}>
            <AppIcon name="check" size={44} color={Colors.white} />
          </Animated.View>
        </Animated.View>
      </View>

      <Animated.View
        style={[
          styles.detailsWrap,
          {
            opacity: contentOpacity,
            transform: [{ translateY: contentTranslateY }],
          },
        ]}
      >
        <Text style={styles.amountText} testID="payment-success-amount">
          {formatInr(displayAmount)}
        </Text>

        <View style={styles.recipientPill}>
          <AvatarBadge name={recipientName} color={Colors.googleBlueDark} size={28} />
          <Text style={styles.recipientTitle}>{resolvedSubtitle}</Text>
        </View>

        {note ? <Text style={styles.noteText}>{`“${note}”`}</Text> : null}

        <View style={styles.verifiedRow}>
          <AppIcon name="shield-check" size={14} color="#A8DAB5" />
          <Text style={styles.verifiedText}>{resolvedVerified}</Text>
        </View>

        <Text style={styles.metaText}>{`${resolvedReferenceLabel}: ${txGroupId}`}</Text>
        <Text style={styles.balanceText}>
          {`Updated Wallet Balance: ${formatInr(balance)}`}
        </Text>

        <Pressable
          testID={resolvedDoneTestID}
          accessibilityRole="button"
          onPress={onDone}
          style={({ pressed }) => [styles.doneBtn, pressed ? styles.donePressed : null]}
        >
          <Text style={styles.doneBtnText}>Done</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.googleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  stage: {
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  rippleRing: {
    position: 'absolute',
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.55)',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  confettiDot: {
    position: 'absolute',
  },
  badgeCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: Colors.creditGreen,
    borderWidth: 3,
    borderColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: Shadows.floating,
  },
  detailsWrap: {
    alignItems: 'center',
    gap: 10,
    maxWidth: 360,
    width: '100%',
  },
  amountText: {
    fontSize: 40,
    fontWeight: '800',
    color: Colors.white,
    fontVariant: ['tabular-nums'],
  },
  recipientPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: Radii.pill,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: 14,
  },
  recipientTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.white,
  },
  noteText: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.92)',
    fontStyle: 'italic',
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  verifiedText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D2F4DB',
  },
  metaText: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.78)',
    textAlign: 'center',
  },
  balanceText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.white,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  doneBtn: {
    marginTop: 18,
    backgroundColor: Colors.white,
    borderRadius: Radii.pill,
    paddingHorizontal: 40,
    paddingVertical: 13,
    boxShadow: Shadows.elevated,
  },
  donePressed: {
    opacity: 0.85,
  },
  doneBtnText: {
    color: Colors.googleBlue,
    fontSize: 15,
    fontWeight: '800',
  },
});
