import * as Clipboard from 'expo-clipboard';
import qrcode from 'qrcode-generator';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { AppIcon } from '@/src/components/AppIcon';
import { buildUpiQrUri } from '@/src/lib/qr';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

interface UpiQrCodeProps {
  upiId: string;
  name: string;
  size?: number;
  testID?: string;
}

export function UpiQrCode({ upiId, name, size = 188, testID }: UpiQrCodeProps) {
  const [copied, setCopied] = useState(false);

  const uri = useMemo(() => buildUpiQrUri(upiId, name), [name, upiId]);

  const { moduleCount, svgPath } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(uri);
    qr.make();
    const count = qr.getModuleCount();
    const cells: string[] = [];
    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (qr.isDark(r, c)) {
          cells.push(`M${c},${r}h1v1h-1z`);
        }
      }
    }
    return { moduleCount: count, svgPath: cells.join('') };
  }, [uri]);

  const quietZone = 2;
  const viewBoxSize = moduleCount + quietZone * 2;

  const handleCopyUri = async () => {
    try {
      await Clipboard.setStringAsync(uri);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <View style={styles.card} testID={testID}>
      <View style={styles.qrFrame}>
        <Svg
          width={size}
          height={size}
          viewBox={`-${quietZone} -${quietZone} ${viewBoxSize} ${viewBoxSize}`}
        >
          <Rect
            x={-quietZone}
            y={-quietZone}
            width={viewBoxSize}
            height={viewBoxSize}
            fill="#FFFFFF"
          />
          <Path d={svgPath} fill="#1F1F1F" />
        </Svg>
      </View>

      <Text style={styles.upiLabel}>{upiId}</Text>

      <Pressable
        accessibilityRole="button"
        onPress={handleCopyUri}
        style={({ pressed }) => [styles.copyBtn, pressed ? styles.pressed : null]}
      >
        <AppIcon
          name={copied ? 'check' : 'copy'}
          size={14}
          color={copied ? Colors.creditGreen : Colors.googleBlue}
        />
        <Text
          style={[
            styles.copyText,
            copied ? { color: Colors.creditGreen } : null,
          ]}
        >
          {copied ? 'UPI QR Link Copied' : 'Copy UPI QR Link'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: 10,
  },
  qrFrame: {
    backgroundColor: Colors.white,
    padding: 12,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    boxShadow: Shadows.card,
  },
  upiLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.googleBlueTint,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  copyText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.googleBlue,
  },
  pressed: {
    opacity: 0.78,
  },
});
