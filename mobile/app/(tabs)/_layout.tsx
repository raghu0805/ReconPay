import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppIcon } from '@/src/components/AppIcon';
import { useAuth } from '@/src/context/AuthContext';
import { useReconPay } from '@/src/context/ReconPayContext';
import { Colors } from '@/src/theme/tokens';

export default function TabsLayout() {
  const { user, isLoading } = useAuth();
  const { unreadCount } = useReconPay();

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.googleBlue} />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/login" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.googleBlue,
        tabBarInactiveTintColor: Colors.textSecondary,
        tabBarStyle: {
          backgroundColor: Colors.surface,
          borderTopColor: Colors.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => (
            <AppIcon
              name="home"
              size={size - 2}
              color={typeof color === 'string' ? color : Colors.googleBlue}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="splits"
        options={{
          title: 'Splits',
          tabBarIcon: ({ color, size }) => (
            <AppIcon
              name="splits"
              size={size - 2}
              color={typeof color === 'string' ? color : Colors.googleBlue}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarIcon: ({ color, size }) => (
            <AppIcon
              name="receipt"
              size={size - 2}
              color={typeof color === 'string' ? color : Colors.googleBlue}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Alerts',
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarIcon: ({ color, size }) => (
            <AppIcon
              name="bell"
              size={size - 2}
              color={typeof color === 'string' ? color : Colors.googleBlue}
            />
          ),
        }}
      />
    </Tabs>
  );
}
