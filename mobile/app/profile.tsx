import * as Clipboard from 'expo-clipboard';
import { Redirect, router } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { AvatarBadge } from '@/src/components/AvatarBadge';
import { UpiQrCode } from '@/src/components/UpiQrCode';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

export default function ProfileScreen() {
  const { user, apiBaseUrl, isLoading, logout } = useAuth();
  const { wsConnected, showToast } = useReconPay();
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.googleBlue} />
      </View>
    );
  }

  if (!user && !signingOut) {
    return <Redirect href="/login" />;
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.googleBlue} />
      </View>
    );
  }

  const handleCopyUpi = async () => {
    try {
      await Clipboard.setStringAsync(user.upiId);
      setCopiedUpi(true);
      showToast({
        title: 'UPI ID copied',
        body: user.upiId,
        tone: 'info',
      });
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      showToast({
        title: 'Copy unavailable',
        body: user.upiId,
        tone: 'warning',
      });
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      if (router.canDismiss()) {
        router.dismissAll();
      }
      router.replace('/login');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={styles.scroll}
      contentContainerStyle={styles.container}
    >
      {/* Identity Card */}
      <View style={styles.heroCard}>
        <AvatarBadge name={user.name} color={user.avatarColor} size={68} />
        <Text style={styles.userName} testID="profile-user-name">
          {user.name}
        </Text>
        <Text style={styles.userPhone}>{`+91 ${user.phone}`}</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Copy UPI ID"
          testID="profile-copy-upi"
          onPress={handleCopyUpi}
          style={({ pressed }) => [
            styles.upiCopyPill,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.upiText}>{user.upiId}</Text>
          <AppIcon
            name={copiedUpi ? 'check' : 'copy'}
            size={15}
            color={copiedUpi ? Colors.creditGreen : Colors.googleBlue}
          />
        </Pressable>

        <View style={styles.verifiedBadge}>
          <AppIcon name="shield-check" size={14} color={Colors.creditGreen} />
          <Text style={styles.verifiedText}>OTP & UPI PIN Verified Wallet</Text>
        </View>
      </View>

      {/* Personal UPI QR Code */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>My QR Code (Receive Payments)</Text>
        <UpiQrCode
          testID="profile-upi-qr"
          upiId={user.upiId}
          name={user.name}
          size={168}
        />
      </View>

      {/* Bank & Sync Details */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Payment & Sync Details</Text>

        <View style={styles.infoRow}>
          <View style={styles.infoIcon}>
            <AppIcon name="wallet" size={18} color={Colors.googleBlue} />
          </View>
          <View style={styles.infoTextCol}>
            <Text style={styles.infoLabel}>Primary Linked Bank</Text>
            <Text style={styles.infoValue}>{user.bankLabel}</Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <View style={styles.infoIcon}>
            <AppIcon name="lock" size={18} color={Colors.googleBlue} />
          </View>
          <View style={styles.infoTextCol}>
            <Text style={styles.infoLabel}>Session Security</Text>
            <Text style={styles.infoValue}>
              Signed JWT + BCrypt UPI PIN + Double-Entry Ledger
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <View style={styles.infoIcon}>
            <AppIcon name="server" size={18} color={Colors.googleBlue} />
          </View>
          <View style={styles.infoTextCol}>
            <Text style={styles.infoLabel}>Realtime Reconciliation</Text>
            <Text style={styles.infoValue}>
              {wsConnected ? 'WebSocket Live Sync Connected' : 'Connecting to WebSocket'} •{' '}
              {apiBaseUrl}
            </Text>
          </View>
        </View>
      </View>

      {/* Security & Sign Out Actions */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Forgot or Reset UPI PIN"
        testID="profile-reset-pin-btn"
        onPress={() =>
          router.push({
            pathname: '/forgot-pin',
            params: { phone: user.phone },
          })
        }
        style={({ pressed }) => [
          styles.resetPinBtn,
          pressed ? styles.pressed : null,
        ]}
      >
        <AppIcon name="lock" size={18} color={Colors.googleBlue} />
        <Text style={styles.resetPinText}>Forgot / Reset UPI PIN (OTP)</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sign Out"
        testID="profile-logout-btn"
        disabled={signingOut}
        onPress={handleSignOut}
        style={({ pressed }) => [
          styles.logoutBtn,
          pressed ? styles.logoutBtnPressed : null,
        ]}
      >
        {signingOut ? (
          <ActivityIndicator color={Colors.debitRed} />
        ) : (
          <>
            <AppIcon name="logout" size={18} color={Colors.debitRed} />
            <Text style={styles.logoutText}>Sign Out</Text>
          </>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.canvas,
  },
  scroll: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  container: {
    padding: 16,
    paddingTop: 20,
    paddingBottom: 40,
    gap: 16,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  heroCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    alignItems: 'center',
    gap: 8,
    boxShadow: Shadows.card,
  },
  userName: {
    marginTop: 4,
    fontSize: 22,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  userPhone: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  upiCopyPill: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.googleBlueSoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  upiText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.googleBlueDark,
  },
  verifiedBadge: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.creditGreenBg,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  verifiedText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.creditGreen,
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  infoIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTextCol: {
    flex: 1,
    gap: 2,
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
  },
  resetPinBtn: {
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlueTint,
    borderWidth: 1,
    borderColor: Colors.googleBlueSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  resetPinText: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.googleBlue,
  },
  logoutBtn: {
    height: 50,
    borderRadius: Radii.pill,
    backgroundColor: Colors.debitRedBg,
    borderWidth: 1,
    borderColor: '#F6AEA9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutBtnPressed: {
    opacity: 0.78,
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.debitRed,
  },
  pressed: {
    opacity: 0.78,
  },
});
