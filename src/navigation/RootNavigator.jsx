import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NavigationContainer } from '@react-navigation/native';
import {
  Home,
  ReceiptText,
  Package,
  Clock,
  Settings as SettingsIcon,
} from 'lucide-react-native';
import { colors, typography, shadows } from '../theme';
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
          headerStyle: { backgroundColor: colors.surface },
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
      friction: 7,
      tension: 100,
      useNativeDriver: true,
    }).start();
  }, [focused, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -8],
  });

  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });

  return (
    <Animated.View
      style={[
        styles.tabIconWrapper,
        focused && [styles.tabIconActive, shadows.button],
        { transform: [{ translateY }, { scale }] },
      ]}
    >
      <Icon size={focused ? 21 : 20} color={focused ? colors.textInverse : color} />
    </Animated.View>
  );
};

const renderTabIcon = IconComponent => ({ color, focused }) => (
  <AnimatedTabIcon Icon={IconComponent} focused={focused} color={color} />
);

const TabNavigator = () => {
  const { t } = useTranslation();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabBarLabel,
        tabBarItemStyle: styles.tabBarItem,
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarLabel: t('tabs.home'),
          tabBarIcon: renderTabIcon(Home),
        }}
      />

      <Tab.Screen
        name="Billing"
        component={BillingScreen}
        options={{
          tabBarLabel: t('tabs.billing'),
          tabBarIcon: renderTabIcon(ReceiptText),
        }}
      />

      <Tab.Screen
        name="Products"
        component={ProductsScreen}
        options={{
          tabBarLabel: t('tabs.products'),
          tabBarIcon: renderTabIcon(Package),
        }}
      />

      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{
          tabBarLabel: t('tabs.history'),
          tabBarIcon: renderTabIcon(Clock),
        }}
      />

      <Tab.Screen
        name="Settings"
        component={SettingsStackNavigator}
        options={{
          tabBarLabel: t('tabs.settings'),
          tabBarIcon: renderTabIcon(SettingsIcon),
        }}
      />
    </Tab.Navigator>
  );
};

export const RootNavigator = () => {
  return (
    <NavigationContainer>
      <RootStack.Navigator screenOptions={{ headerShown: false }}>
        <RootStack.Screen name="MainTabs" component={TabNavigator} />
        <RootStack.Screen name="Payment" component={PaymentScreen} />
        <RootStack.Screen name="AddEditProduct" component={AddEditProductScreen} />
        <RootStack.Screen name="BillDetails" component={BillDetailsScreen} />
      </RootStack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    height: Platform.OS === 'ios' ? 86 : 66,
    paddingBottom: Platform.OS === 'ios' ? 24 : 8,
    paddingTop: 10,
    overflow: 'visible',
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  tabBarLabel: {
    ...typography.captionBold,
    fontSize: 11,
    marginTop: 2,
  },
  tabBarItem: {
    paddingVertical: 2,
    overflow: 'visible',
  },
  tabIconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 42,
    height: 36,
    borderRadius: 13,
  },
  tabIconActive: {
    backgroundColor: colors.primary,
  },
});
