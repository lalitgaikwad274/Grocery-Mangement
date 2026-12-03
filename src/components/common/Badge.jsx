import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, radii, spacing, typography, fonts } from '../../theme';

export const Badge = ({
  label,
  variant = 'neutral', // 'success' | 'warning' | 'danger' | 'info' | 'primary' | 'neutral'
  size = 'md',        // 'sm' | 'md'
  icon = null,
  style,
  textStyle,
}) => {
  return (
    <View style={[styles.badge, styles[variant], styles[size], style]}>
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <Text style={[styles.text, styles[`${variant}Text`], styles[`${size}Text`], textStyle]}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
  },
  sm: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  md: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  icon: {
    marginRight: 4,
  },
  text: {
    fontFamily: fonts.semiBold,
  },
  smText: {
    ...typography.captionBold,
    fontSize: 10,
    lineHeight: 12,
  },
  mdText: {
    ...typography.captionBold,
    fontSize: 12,
    lineHeight: 15,
  },
  // Variant Colors
  primary: {
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  primaryText: {
    color: colors.primary,
  },
  success: {
    backgroundColor: colors.successLight,
  },
  successText: {
    color: '#065F46',
  },
  warning: {
    backgroundColor: colors.warningLight,
  },
  warningText: {
    color: '#92400E',
  },
  danger: {
    backgroundColor: colors.dangerLight,
  },
  dangerText: {
    color: '#991B1B',
  },
  info: {
    backgroundColor: colors.infoLight,
  },
  infoText: {
    color: '#1E40AF',
  },
  neutral: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  neutralText: {
    color: colors.textSecondary,
  },
});
