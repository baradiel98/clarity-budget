import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as ScreenCapture from 'expo-screen-capture';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Image, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LockScreen } from '../src/features/Lock';
import { Onboarding } from '../src/features/Onboarding';
import { Welcome } from '../src/features/Welcome';
import { AskSession } from '../src/state/ask';
import { InsightsProvider } from '../src/state/insights';
import { LanguageRoot } from '../src/state/language';
import { DailySnapshot } from '../src/state/dailySnapshot';
import { SessionProvider, useData, useSession } from '../src/state/session';
import { ThemeProvider, useTheme } from '../src/ui/theme';
import { ToastProvider } from '../src/ui/Toast';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  useEffect(() => {
    if (fontsLoaded) void SplashScreen.hideAsync();
    // Android: block screenshots and screen recording of financial data (FLAG_SECURE).
    if (Platform.OS === 'android') void ScreenCapture.preventScreenCaptureAsync();
  }, [fontsLoaded]);
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <SessionProvider>
        {/* Phase 20: the language sits under the session, so changing it never locks Clarity */}
        <LanguageRoot>
          <Gate />
        </LanguageRoot>
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function Gate() {
  const s = useSession();
  if (s.phase.kind !== 'ready') {
    return (
      <ThemeProvider preference="system">
        <Chrome>{s.phase.kind === 'loading' ? null : s.phase.kind === 'welcome' ? <Welcome /> : <LockScreen />}</Chrome>
      </ThemeProvider>
    );
  }
  return <Unlocked />;
}

function Unlocked() {
  const data = useData();
  const s = useSession();
  return (
    <ThemeProvider preference={data.settings.theme} darkStyle={data.settings.darkStyle}>
      <Chrome>
        {!data.settings.onboardingComplete || s.introActive || s.pendingRecoveryKey ? (
          <Onboarding />
        ) : (
          // Phase 6B: session-only insight dismissals live here, so they are gone when Clarity locks
          <InsightsProvider>
          {/* Phase 8E: the day's Safe to Spend figure is saved when the unlocked app opens */}
          <DailySnapshot />
          {/* Phase 7C: Ask Clarity's session-only history, keyed to the open workspace (cleared by lock, demo exit, restore) */}
          <AskSession>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="add" options={{ presentation: 'modal' }} />
            <Stack.Screen name="capture" options={{ presentation: 'modal' }} />
            <Stack.Screen name="afford" options={{ presentation: 'modal' }} />
            <Stack.Screen name="what-if" options={{ presentation: 'modal' }} />
            <Stack.Screen name="explain" options={{ presentation: 'modal' }} />
            <Stack.Screen name="recurring" options={{ presentation: 'modal' }} />
            <Stack.Screen name="holding" options={{ presentation: 'modal' }} />
            <Stack.Screen name="ask" />
          </Stack>
          </AskSession>
          </InsightsProvider>
        )}
      </Chrome>
    </ThemeProvider>
  );
}

/** Status bar, toasts, and the privacy overlay that hides content in the app switcher. */
function Chrome({ children }: { children: React.ReactNode }) {
  const { c, scheme } = useTheme();
  const { appActive, locking, phase } = useSession();
  const onHero = usePathname() === '/' && phase.kind === 'ready'; // Phase 24: Home's header is blue, so the clock is white on it
  return (
    <ToastProvider>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <StatusBar style={scheme === 'dark' || onHero ? 'light' : 'dark'} />
        {children}
        {/* Phase 9F: also while a lock waits for a save to finish (the cover takes every touch) */}
        {(!appActive || locking) && (
          <View style={{ position: 'absolute', inset: 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Image source={require('../assets/splash-icon.png')} style={{ width: 72, height: 72 }} />
          </View>
        )}
      </View>
    </ToastProvider>
  );
}
