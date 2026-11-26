import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { ToastBanner } from '@/src/components/ToastBanner';
import { AuthProvider } from '@/src/context/AuthContext';
import { ReconPayProvider } from '@/src/context/ReconPayContext';
import { Colors } from '@/src/theme/tokens';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync().catch(() => {});

const ReconPayLightTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Colors.googleBlue,
    background: Colors.canvas,
    card: Colors.surface,
    text: Colors.textPrimary,
    border: Colors.border,
  },
};

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <AuthProvider>
      <ReconPayProvider>
        <ThemeProvider value={ReconPayLightTheme}>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: Colors.surface },
              headerTintColor: Colors.textPrimary,
              headerTitleStyle: { fontWeight: '700' },
              headerShadowVisible: false,
              contentStyle: { backgroundColor: Colors.canvas },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ headerShown: false }} />
            <Stack.Screen name="forgot-pin" options={{ title: 'Forgot UPI PIN' }} />
            <Stack.Screen name="create-pin" options={{ title: 'Create UPI PIN' }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="scan" options={{ title: 'Scan & Pay' }} />
            <Stack.Screen name="pay" options={{ title: 'Pay Phone / UPI' }} />
            <Stack.Screen name="balance" options={{ title: 'Bank Balance' }} />
            <Stack.Screen name="split/create" options={{ title: 'New Split' }} />
            <Stack.Screen name="split/[id]" options={{ title: 'Split Details' }} />
            <Stack.Screen name="profile" options={{ presentation: 'modal', title: 'Account & Security' }} />
          </Stack>
          <ToastBanner />
        </ThemeProvider>
      </ReconPayProvider>
    </AuthProvider>
  );
}
