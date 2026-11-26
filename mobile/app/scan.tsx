import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router } from 'expo-router';
import jsQR from 'jsqr';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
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
import { UpiQrCode } from '@/src/components/UpiQrCode';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { buildUpiQrUri, parseUpiQrPayload } from '@/src/lib/qr';
import { Colors, Radii, Shadows } from '@/src/theme/tokens';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export default function ScanPayScreen() {
  const { user } = useAuth();
  const { contacts } = useReconPay();
  const [tab, setTab] = useState<'scan' | 'myqr'>('scan');
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraAvailable, setCameraAvailable] = useState<boolean>(Platform.OS !== 'web');
  const [cameraFailed, setCameraFailed] = useState(false);

  const [manualQrText, setManualQrText] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const handledLockRef = useRef(false);
  const scanLineY = useRef(new Animated.Value(0)).current;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web') {
      CameraView.isAvailableAsync()
        .then((available) => {
          if (active) setCameraAvailable(available);
        })
        .catch(() => {
          if (active) setCameraAvailable(false);
        });
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (tab !== 'scan') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineY, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(scanLineY, {
          toValue: 0,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scanLineY, tab]);

  if (!user) return null;

  const handleDecodedQr = (rawData: string) => {
    setScanError(null);
    try {
      const parsed = parseUpiQrPayload(rawData);
      const idLower = parsed.recipientIdentifier.toLowerCase();
      if (idLower === user.upiId.toLowerCase() || idLower === user.phone) {
        setScanError('Cannot scan your own UPI QR code to pay yourself');
        handledLockRef.current = false;
        return;
      }
      router.replace({
        pathname: '/pay',
        params: {
          recipient: parsed.recipientIdentifier,
          via: 'SCAN_PAY',
          ...(parsed.recipientName ? { name: parsed.recipientName } : {}),
          ...(parsed.amount ? { amount: String(parsed.amount) } : {}),
          ...(parsed.note ? { note: parsed.note } : {}),
        },
      });
    } catch (err) {
      handledLockRef.current = false;
      setScanError(err instanceof Error ? err.message : 'Invalid QR code');
    }
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (handledLockRef.current) return;
    handledLockRef.current = true;
    handleDecodedQr(result.data);
  };

  const handleUploadImageWeb = async (file: File) => {
    setScanError(null);
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Unable to read image pixels');
      }
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height);
      if (!decoded?.data) {
        throw new Error('No QR code detected inside the selected image');
      }
      handleDecodedQr(decoded.data);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to decode QR image');
    }
  };

  const laserTranslate = scanLineY.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 168],
  });

  const showLiveCamera = cameraAvailable && !cameraFailed && permission?.granted === true;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={styles.scroll}
      contentContainerStyle={styles.container}
    >
      <View style={styles.segmented}>
        <Pressable
          testID="scan-tab-scanner"
          onPress={() => setTab('scan')}
          style={[styles.segmentBtn, tab === 'scan' ? styles.segmentActive : null]}
        >
          <Text style={[styles.segmentText, tab === 'scan' ? styles.segmentTextActive : null]}>
            Scan & Pay
          </Text>
        </Pressable>
        <Pressable
          testID="scan-tab-myqr"
          onPress={() => setTab('myqr')}
          style={[styles.segmentBtn, tab === 'myqr' ? styles.segmentActive : null]}
        >
          <Text style={[styles.segmentText, tab === 'myqr' ? styles.segmentTextActive : null]}>
            My QR Code
          </Text>
        </Pressable>
      </View>

      {tab === 'scan' ? (
        <>
          <View style={styles.scannerCard} testID="scan-viewfinder-card">
            <View style={styles.viewfinder}>
              {showLiveCamera ? (
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={handleBarcodeScanned}
                  onMountError={() => setCameraFailed(true)}
                />
              ) : (
                <View style={styles.cameraFallback}>
                  <AppIcon name="qr-scan" size={44} color="#8AB4F8" />
                  <Text style={styles.cameraFallbackTitle}>
                    {cameraAvailable && !cameraFailed
                      ? 'Point camera at any ReconPay / UPI QR'
                      : 'No camera stream available here'}
                  </Text>
                  <Text style={styles.cameraFallbackSub}>
                    {cameraAvailable && !cameraFailed && !permission?.granted
                      ? 'Allow camera access or use QR image / quick QR options below'
                      : 'Upload a QR image, paste a UPI QR code, or tap a contact QR below'}
                  </Text>
                  {cameraAvailable && !cameraFailed && !permission?.granted ? (
                    <Pressable
                      testID="scan-enable-camera-btn"
                      onPress={() => requestPermission().catch(() => setCameraFailed(true))}
                      style={styles.cameraBtn}
                    >
                      <Text style={styles.cameraBtnText}>Enable Camera</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}

              {/* GPay-style corner brackets + scan beam */}
              <View pointerEvents="none" style={styles.reticleOverlay}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
                <Animated.View
                  style={[
                    styles.laserLine,
                    { transform: [{ translateY: laserTranslate }] },
                  ]}
                />
              </View>
            </View>

            <View style={styles.scanBenefitPill}>
              <AppIcon name="shield-check" size={14} color={Colors.creditGreen} />
              <Text style={styles.scanBenefitText}>
                Scan & Pay works immediately for any amount — no ₹1 trial cap
              </Text>
            </View>

            {Platform.OS === 'web' ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  data-testid="scan-qr-file-input"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) {
                      void handleUploadImageWeb(selected);
                      e.target.value = '';
                    }
                  }}
                />
                <Pressable
                  testID="scan-upload-image-btn"
                  onPress={() => fileInputRef.current?.click()}
                  style={({ pressed }) => [styles.uploadBtn, pressed ? styles.pressed : null]}
                >
                  <AppIcon name="qr-scan" size={16} color={Colors.googleBlue} />
                  <Text style={styles.uploadBtnText}>Upload QR Code Image</Text>
                </Pressable>
              </>
            ) : null}
          </View>

          {scanError ? (
            <View style={styles.errorBox} testID="scan-error-box">
              <AppIcon name="alert-circle" size={16} color={Colors.debitRed} />
              <Text style={styles.errorText}>{scanError}</Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Scan Contact QR Code</Text>
            <Text style={styles.sectionSub}>
              Tap a contact&apos;s QR card to scan and pay via QR
            </Text>
            <View style={styles.qrGrid}>
              {contacts.map((c) => (
                <Pressable
                  key={c.id}
                  testID={`scan-friend-qr-${c.phone}`}
                  onPress={() => handleDecodedQr(buildUpiQrUri(c.upiId, c.name))}
                  style={({ pressed }) => [styles.qrFriendTile, pressed ? styles.pressed : null]}
                >
                  <AvatarBadge name={c.name} color={c.avatarColor} size={38} />
                  <View style={styles.qrFriendMeta}>
                    <Text style={styles.qrFriendName} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text style={styles.qrFriendUpi} numberOfLines={1}>
                      {c.upiId}
                    </Text>
                  </View>
                  <View style={styles.miniQrBadge}>
                    <AppIcon name="qr-scan" size={15} color={Colors.googleBlue} />
                  </View>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Paste UPI QR String</Text>
            <TextInput
              testID="scan-qr-input"
              value={manualQrText}
              onChangeText={setManualQrText}
              autoCapitalize="none"
              placeholder="upi://pay?pa=eswar@reconpay&pn=Eswar&cu=INR"
              placeholderTextColor={Colors.textTertiary}
              style={styles.input}
            />
            <Pressable
              testID="scan-qr-submit-btn"
              onPress={() => handleDecodedQr(manualQrText)}
              style={({ pressed }) => [styles.primaryBtn, pressed ? styles.pressed : null]}
            >
              <Text style={styles.primaryBtnText}>Decode QR & Continue to Pay</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={styles.myQrCard}>
          <Text style={styles.myQrTitle}>{user.name}</Text>
          <Text style={styles.myQrSub}>
            Show this QR code to receive instant payments of any amount
          </Text>
          <UpiQrCode
            testID="my-upi-qr-card"
            upiId={user.upiId}
            name={user.name}
            size={210}
          />
        </View>
      )}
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
    paddingBottom: 40,
    gap: 14,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.border,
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
    backgroundColor: Colors.googleBlue,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  segmentTextActive: {
    color: Colors.white,
  },
  scannerCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    boxShadow: Shadows.card,
  },
  viewfinder: {
    height: 220,
    borderRadius: Radii.lg,
    backgroundColor: '#0F172A',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cameraFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 8,
  },
  cameraFallbackTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.white,
    textAlign: 'center',
  },
  cameraFallbackSub: {
    fontSize: 12,
    color: '#CBD5E1',
    textAlign: 'center',
    lineHeight: 17,
  },
  cameraBtn: {
    marginTop: 4,
    backgroundColor: Colors.googleBlue,
    borderRadius: Radii.pill,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  cameraBtnText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  reticleOverlay: {
    position: 'absolute',
    width: 184,
    height: 184,
    alignSelf: 'center',
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: '#4285F4',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 8,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 8,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 8,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 8,
  },
  laserLine: {
    position: 'absolute',
    left: 10,
    right: 10,
    height: 2,
    backgroundColor: '#34A853',
  },
  scanBenefitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.creditGreenBg,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  scanBenefitText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: Colors.creditGreen,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlueTint,
    borderWidth: 1,
    borderColor: Colors.googleBlueSoft,
  },
  uploadBtnText: {
    color: Colors.googleBlue,
    fontSize: 13,
    fontWeight: '700',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.debitRedBg,
    borderRadius: Radii.md,
    padding: 12,
  },
  errorText: {
    flex: 1,
    color: Colors.debitRed,
    fontSize: 13,
    fontWeight: '600',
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  sectionSub: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  qrGrid: {
    gap: 8,
  },
  qrFriendTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.canvas,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 10,
  },
  qrFriendMeta: {
    flex: 1,
    gap: 1,
  },
  qrFriendName: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  qrFriendUpi: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  miniQrBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.googleBlueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    height: 46,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.canvas,
    paddingHorizontal: 14,
    fontSize: 13,
    color: Colors.textPrimary,
  },
  primaryBtn: {
    height: 46,
    borderRadius: Radii.pill,
    backgroundColor: Colors.googleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: Shadows.elevated,
  },
  primaryBtnText: {
    color: Colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  myQrCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    boxShadow: Shadows.card,
  },
  myQrTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  myQrSub: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: 4,
  },
  pressed: {
    opacity: 0.78,
  },
});
