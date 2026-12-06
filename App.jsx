import React, { useState } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './src/navigation/RootNavigator';
import { SplashScreen } from './src/components/common';
import { LanguageProvider } from './src/i18n';
import { colors } from './src/theme';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <StatusBar
          barStyle="dark-content"
          backgroundColor={showSplash ? '#FFFFFF' : colors.background}
          translucent={false}
        />
        <RootNavigator isSplashVisible={showSplash} />
        {showSplash ? <SplashScreen onFinish={() => setShowSplash(false)} /> : null}
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
