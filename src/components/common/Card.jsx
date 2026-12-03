import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { colors, spacing, radii, shadows } from '../../theme';

export const Card = ({ children, style, onPress, variant = 'elevated' }) => {
  const isOutline = variant === 'outline';
  const isFlat = variant === 'flat';

  const cardStyles = [
    styles.card,
    !isOutline && !isFlat && shadows.card,
    isOutline && styles.outline,
    isFlat && styles.flat,
    style,
  ];

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.7} style={cardStyles} onPress={onPress}>
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={cardStyles}>{children}</View>;
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  outline: {
    borderColor: colors.border,
    elevation: 0,
    shadowOpacity: 0,
  },
  flat: {
    backgroundColor: colors.surfaceMuted,
    borderColor: 'transparent',
    elevation: 0,
    shadowOpacity: 0,
  },
});
