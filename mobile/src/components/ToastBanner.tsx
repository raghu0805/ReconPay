import { router } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, AppIconName } from '@/src/components/AppIcon';
import { useReconPay } from '@/src/context/ReconPayContext';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export function ToastBanner() {
  const { toast, toastQueueCount, dismissToast, markNotificationRead } = useReconPay();
  const translateY = useRef(new Animated.Value(-44)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (!toast) return;
    translateY.setValue(-44);
    opacity.setValue(0);
    scale.setValue(0.94);

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        tension: 95,
        friction: 8,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(scale, {
        toValue: 1,
        tension: 110,
        friction: 8,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [opacity, scale, toast?.id, translateY]);

  if (!toast) return null;

  const iconName: AppIconName =
    toast.tone === 'success'
      ? 'check-circle'
      : toast.tone === 'warning'
        ? 'alert-circle'
        : 'bell';
  const accentColor =
    toast.tone === 'success'
      ? Colors.creditGreen
      : toast.tone === 'warning'
        ? Colors.pendingAmber
        : Colors.googleBlue;

  const handlePress = () => {
    const { splitId, notificationId, notificationType } = toast;
    dismissToast();
    if (notificationId) {
      markNotificationRead(notificationId).catch(() => {});
    }
    if (splitId) {
      router.push(`/split/${splitId}`);
    } else if (notificationType === 'P2P_RECEIVED') {
      router.push('/(tabs)/history');
    } else if (notificationId) {
      router.push('/(tabs)/notifications');
    }
  };

  return (
    <View
      style={[
        styles.container,
        Platform.OS === 'web' ? ({ position: 'fixed' } as any) : null,
      ]}
      pointerEvents="box-none"
    >
      <Animated.View
        testID="realtime-toast-banner"
        style={[
          styles.banner,
          {
            borderLeftColor: accentColor,
            opacity,
            transform: [{ translateY }, { scale }],
          },
        ]}
      >
        <Pressable style={styles.bannerBody} onPress={handlePress}>
          <View style={[styles.iconWrap, { backgroundColor: `${accentColor}1A` }]}>
            <AppIcon name={iconName} size={20} color={accentColor} />
          </View>
          <View style={styles.textWrap}>
            <View style={styles.titleRow}>
              <Text style={styles.title} numberOfLines={1} testID="realtime-toast-title">
                {toast.title}
              </Text>
              <View style={[styles.livePill, { backgroundColor: `${accentColor}18` }]}>
                <Text style={[styles.livePillText, { color: accentColor }]}>
                  {toastQueueCount > 1 ? `JUST NOW • +${toastQueueCount - 1}` : 'JUST NOW'}
                </Text>
              </View>
            </View>
            <Text style={styles.body} numberOfLines={2} testID="realtime-toast-body">
              {toast.body}
            </Text>
          </View>
        </Pressable>
        <Pressable
          testID="realtime-toast-dismiss"
          accessibilityLabel="Dismiss notification"
          onPress={dismissToast}
          style={styles.closeBtn}
        >
          <AppIcon name="close" size={18} color={Colors.textSecondary} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 14 : 48,
    left: 12,
    right: 12,
    zIndex: 9999,
    elevation: 24,
    alignItems: 'center',
  },
  banner: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    borderLeftWidth: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    boxShadow: Shadows.floating,
  },
  bannerBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  livePill: {
    borderRadius: Radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  livePillText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  body: {
    fontSize: 12,
    fontWeight: '500',
    color: Colors.textSecondary,
    lineHeight: 17,
  },
  closeBtn: {
    padding: 4,
  },
});
