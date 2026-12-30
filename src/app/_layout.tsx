import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { usePreferencesStore } from '../store/usePreferencesStore';
import { useAppTheme } from '../theme/useAppTheme';
import { initI18n } from '../i18n';
import { useFonts, NotoSans_400Regular, NotoSans_500Medium, NotoSans_600SemiBold, NotoSans_700Bold } from '@expo-google-fonts/noto-sans';

import { adsService } from '../services/ads/AdsService';
import { analyticsService } from '../services/analytics/AnalyticsService';
import { engagementService } from '../services/growth/engagementService';

export default function RootLayout() {
  const { isDarkMode, colors } = useAppTheme();
  const hasHydrated = usePreferencesStore((state) => state.hasHydrated);
  const { t } = useTranslation();

  const [fontsLoaded] = useFonts({
    'NotoSans-Regular': NotoSans_400Regular,
    'NotoSans-Medium': NotoSans_500Medium,
    'NotoSans-SemiBold': NotoSans_600SemiBold,
    'NotoSans-Bold': NotoSans_700Bold,
  });

  useEffect(() => {
    if (hasHydrated) {
      initI18n();
      engagementService.initialize();
      analyticsService.initialize().then(() => {
        analyticsService.trackEvent('app_open');
      });
      adsService.initialize();
    }
  }, [hasHydrated]);

  if (!hasHydrated || !fontsLoaded) {
    return null;
  }

  return (
    <>
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: isDarkMode ? '#0A2031' : colors.surface,
          },
          headerTintColor: colors.text,
          headerTitleStyle: {
            fontFamily: 'NotoSans-Bold',
            fontSize: 18,
          },
          headerShadowVisible: false,
          contentStyle: {
            backgroundColor: colors.background,
          },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="scan" options={{ headerShown: false, title: t('scan.title', 'Scan & Calculate') }} />
        <Stack.Screen name="ai-calculator" options={{ headerShown: false, title: t('aiCalculator.title', 'AI Smart Calculator') }} />
        <Stack.Screen name="calculator/[id]" options={{ title: t('common.calculator', 'Calculator') }} />
        <Stack.Screen name="workspace/index" options={{ headerShown: false, title: t('workspace.title', 'Smart Workspace') }} />
        <Stack.Screen
          name="workspace/[id]"
          options={{
            title: t('workspace.title', 'Smart Workspace'),
            headerShadowVisible: false,
          }}
        />
      </Stack>
    </>
  );
}
