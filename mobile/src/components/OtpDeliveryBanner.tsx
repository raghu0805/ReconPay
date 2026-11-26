import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { Colors, Radii } from '@/src/theme/tokens';

function maskPhone(phone: string): string {
  const tail = phone.length >= 4 ? phone.slice(-4) : phone;
  return `+91 ••••••${tail}`;
}

interface OtpDeliveryBannerProps {
  testID: string;
  phone: string;
  deliveryChannel: string;
  purposeLabel?: string;
}

export function OtpDeliveryBanner({
  testID,
  phone,
  deliveryChannel,
  purposeLabel = 'OTP',
}: OtpDeliveryBannerProps) {
  const isRealSms = deliveryChannel === 'SMS' || deliveryChannel === 'MESSAGE';
  const accent = isRealSms ? Colors.creditGreen : Colors.pendingAmber;

  return (
    <View
      testID={testID}
      style={[
        styles.banner,
        isRealSms ? styles.bannerSms : styles.bannerConsole,
      ]}
    >
      <View style={styles.iconWrap}>
        <AppIcon
          name={isRealSms ? 'sms' : 'alert-circle'}
          size={18}
          color={accent}
        />
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, { color: accent }]}>
          {isRealSms
            ? `${purposeLabel} SMS sent to ${maskPhone(phone)}`
            : 'SMS gateway not configured (server console mode)'}
        </Text>
        <Text style={styles.message}>
          {isRealSms
            ? 'Check your phone Messages app and enter the 6-digit OTP below.'
            : `No SMS API key is set in backend/.env yet, so the OTP for ${maskPhone(phone)} was written to the Java server console.`}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: Radii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 12,
  },
  bannerSms: {
    backgroundColor: Colors.creditGreenBg,
    borderColor: '#B7DFC2',
  },
  bannerConsole: {
    backgroundColor: Colors.pendingAmberBg,
    borderColor: '#F3D299',
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 12,
    fontWeight: '700',
  },
  message: {
    fontSize: 12,
    fontWeight: '500',
    color: Colors.textPrimary,
    lineHeight: 17,
  },
});
