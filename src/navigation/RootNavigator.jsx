import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, StatusBar } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NavigationContainer } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Home,
  ReceiptText,
  Package,
  Clock,
  Settings as SettingsIcon,
} from 'lucide-react-native';
import { colors, typography, fonts, radii } from '../theme';
import { useTranslation } from '../i18n';

import { HomeScreen } from '../screens/HomeScreen';
import { BillingScreen } from '../screens/BillingScreen';
import { ProductsScreen } from '../screens/ProductsScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { BackupRestoreScreen } from '../screens/BackupRestoreScreen';
import { AddEditProductScreen } from '../screens/AddEditProductScreen';
import { BillDetailsScreen } from '../screens/BillDetailsScreen';
import { PaymentScreen } from '../screens/PaymentScreen';
import { SalesAnalyticsScreen } from '../screens/SalesAnalyticsScreen';

const Tab = createBottomTabNavigator();
const RootStack = createNativeStackNavigator();
const SettingsStack = createNativeStackNavigator();

const SettingsStackNavigator = () => {
  const { t } = useTranslation();

  return (
    <SettingsStack.Navigator screenOptions={{ headerShown: false }}>
      <SettingsStack.Screen name="SettingsMain" component={SettingsScreen} />
      <SettingsStack.Screen
        name="BackupRestore"
        component={BackupRestoreScreen}
        options={{
          headerShown: true,
          title: t('tabs.backupRestoreTitle'),
          headerTintColor: colors.primary,
          headerTitleStyle: { ...typography.h3, color: colors.text },
          headerStyle: { backgroundColor: colors.background },
        }}
      />
    </SettingsStack.Navigator>
  );
};

const AnimatedTabIcon = ({ Icon, focused, color }) => {
  const progress = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(progress, {
      toValue: focused ? 1 : 0,
      friction: 8,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [focused, progress]);

  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1],
  });

  return (
    <Animated.View
      style={[
        styles.tabIconWrapper,
        focused && styles.tabIconActive,
        { transform: [{ scale }] },
      ]}
    >
      <Icon size={focused ? 19 : 20} color={focused ? colors.textInverse : color} />
    </Animated.View>
  );
};

const renderTabIcon = IconComponent => ({ color, focused }) => (
  <AnimatedTabIcon Icon={IconComponent} focused={focused} color={color} />
);

const renderTabLabel = label => ({ focused, color }) => (
  <Text
    numberOfLines={1}
    style={[styles.tabBarLabel, { color }, focused && styles.tabBarLabelActive]}
  >
    {label}
  </Text>
);

const TabNavigator = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 10);

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: [
          styles.tabBar,
          {
            height: 58 + bottomPadding,
            paddingBottom: bottomPadding,
          },
        ],
        tabBarItemStyle: styles.tabBarItem,
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarLabel: renderTabLabel(t('tabs.home')),
          tabBarIcon: renderTabIcon(Home),
        }}
      />

      <Tab.Screen
        name="Billing"
        component={BillingScreen}
        options={{
          tabBarLabel: renderTabLabel(t('tabs.billing')),
          tabBarIcon: renderTabIcon(ReceiptText),
        }}
      />

      <Tab.Screen
        name="Products"
        component={ProductsScreen}
        options={{
          tabBarLabel: renderTabLabel(t('tabs.products')),
          tabBarIcon: renderTabIcon(Package),
        }}
      />

      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{
          tabBarLabel: renderTabLabel(t('tabs.history')),
          tabBarIcon: renderTabIcon(Clock),
        }}
      />

      <Tab.Screen
        name="Settings"
        component={SettingsStackNavigator}
        options={{
          tabBarLabel: renderTabLabel(t('tabs.settings')),
          tabBarIcon: renderTabIcon(SettingsIcon),
        }}
      />
    </Tab.Navigator>
  );
};

export const RootNavigator = ({ isSplashVisible = false }) => {
  const statusBarBg = isSplashVisible ? '#FFFFFF' : colors.background;

  return (
    <NavigationContainer>
      <StatusBar
        barStyle="dark-content"
        backgroundColor={statusBarBg}
        translucent={false}
      />
      <RootStack.Navigator screenOptions={{ headerShown: false }}>
        <RootStack.Screen name="MainTabs" component={TabNavigator} />
        <RootStack.Screen name="Payment" component={PaymentScreen} />
        <RootStack.Screen name="AddEditProduct" component={AddEditProductScreen} />
        <RootStack.Screen name="BillDetails" component={BillDetailsScreen} />
        <RootStack.Screen name="SalesAnalytics" component={SalesAnalyticsScreen} />
      </RootStack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: '#E5EFEA',
    paddingTop: 8,
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
  },
  tabBarLabel: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    lineHeight: 14,
    marginTop: 4,
  },
  tabBarLabelActive: {
    fontFamily: fonts.bold,
  },
  tabBarItem: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 0,
  },
  tabIconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 56,
    height: 32,
    borderRadius: radii.full,
  },
  tabIconActive: {
    backgroundColor: colors.primary,
  },
});
