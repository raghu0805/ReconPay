import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getInitials } from '@/src/lib/format';
import { Colors } from '@/src/theme/tokens';

interface AvatarBadgeProps {
  name: string;
  color?: string;
  size?: number;
  showCreatorDot?: boolean;
}

export function AvatarBadge({
  name,
  color = Colors.googleBlue,
  size = 48,
  showCreatorDot = false,
}: AvatarBadgeProps) {
  const fontSize = Math.max(13, Math.round(size * 0.36));

  return (
    <View style={[styles.wrapper, { width: size, height: size }]}>
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
          },
        ]}
      >
        <Text style={[styles.initials, { fontSize }]}>{getInitials(name)}</Text>
      </View>
      {showCreatorDot ? <View style={styles.creatorDot} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: Colors.white,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  creatorDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Colors.creditGreen,
    borderWidth: 2,
    borderColor: Colors.surface,
  },
});
