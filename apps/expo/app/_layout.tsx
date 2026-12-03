import React, { useEffect, useMemo } from 'react';
import { usePathname, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { queryClient, persistOptions } from '@/lib/query-client';
import {
  checkClipboardForReferral,
  extractReferralCode,
  storePendingReferralCode,
} from '@/lib/referral-deeplink';
import { TransitionStack } from '@/lib/navigation/TransitionStack';
import { routeForNotification } from '@/lib/navigation/notificationRoute';
import { noTransition } from '@/lib/navigation/transitionPresets';
import { AuthGateProvider } from '@/context/AuthGateContext';
import { BookmarksProvider } from '@/context/BookmarksContext';
import { InterestProvider } from '@/context/InterestContext';
import { LocationProvider } from '@/context/LocationContext';
import { GovernanceTestProvider } from '@/context/GovernanceTestContext';
import { DeveloperModeProvider } from '@/context/DeveloperModeContext';
import { AccountProvider } from '@/context/AccountContext';
import { AccountSwitchFlowProvider } from '@/context/AccountSwitchFlowContext';
import AnalyticsTrackerSync from '@/components/AnalyticsTrackerSync';
import { ExploreDotProvider } from '@/context/ExploreDotContext';
import { AudioPlayerProvider } from '@/context/AudioPlayerContext';
import { LivePlayerProvider } from '@/components/live/player/LivePlayerProvider';
import { PendingPostFeedbackProvider } from '@/context/PendingPostFeedbackContext';
import { SnackbarProvider } from '@/context/SnackbarContext';
import { RelationsProvider } from '@/context/RelationsContext';
import { VerificationProvider } from '@/context/VerificationContext';
import { UserProvider } from '@/context/UserContext';
import { NotificationsProvider } from '@/context/NotificationsContext';
import { MessagingProvider } from '@/context/MessagingContext';
import { XmtpProvider } from '@/context/XmtpContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from '@react-navigation/native';
import { MeckyProvider } from '@/context/MeckyContext';
import { RewardsProvider } from '@/context/RewardsContext';
import { RewardCelebrationProvider } from '@/context/RewardCelebrationContext';
import { RoebelTalerProvider } from '@/context/RoebelTalerProvider';
import { MaciProvider } from '@/context/MaciContext';
import { useDeferredTaskTriggers } from '@/hooks/useDeferredTaskTriggers';
import { StatusBar, View, StyleSheet, Text, Platform, InteractionManager } from 'react-native';
import '@/lib/patch-text';
import useAppFonts from '@/hooks/useFonts';
import * as SplashScreen from 'expo-splash-screen';
import { ObserveRoot, useObserve } from 'expo-observe';
import ErrorBoundary from '@/components/ErrorBoundary';
import { ThirdwebProvider } from 'thirdweb/react';
import { useScreenTracking } from '@/hooks/useAnalytics';
import { WalletBootProvider } from '@/context/WalletBootContext';
import { GnosisWalletProvider } from '@/context/GnosisWalletContext';
import { ConsentProvider } from '@/context/ConsentContext';
import { ConditionalPostHogProvider } from '@/components/consent/ConditionalPostHogProvider';
import CollectQueueFlusher from '@/components/credentials/CollectQueueFlusher';
import { ConsentGate } from '@/components/consent/ConsentGate';
import { ObserveConsentGate } from '@/components/consent/ObserveConsentGate';
import { PostHogTelemetry } from '@/components/consent/PostHogTelemetry';
import { AppUpdateGate } from '@/components/AppUpdateGate';
import AnimatedSplash from '@/components/AnimatedSplash';
import { bootState } from '@/lib/navigation/bootPathname';
import PasskeyRecoveryWatch from '@/components/passkey/PasskeyRecoveryWatch';
import PhraseReentryWatch from '@/components/passkey/PhraseReentryWatch';
import WidgetSyncer from '@/components/WidgetSyncer';
import { SheetStageProvider, SheetStageView } from '@/components/ui/SheetStage';
// DISABLED — debug-log FAB kept for later (also re-enable the capture in index.js):
// import DebugLogOverlay from '@/components/DebugLogOverlay';

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

// Native-only: lock orientation. The notification foreground handler is set
// in hooks/useNotifications.ts — do NOT set another one here: this module
// evaluates after its imports, so a handler here would silently override the
// suppression logic (no banner for the chat you're currently reading).
if (Platform.OS !== 'web') {
  const ScreenOrientation = require('expo-screen-orientation');
  ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
}

/**
 * Opens the screen a tapped push notification points to (native only).
 *
 * Cold start: the tap is read synchronously on mount, but navigation waits until
 * the boot navigation has settled (pathname off `/`). On a cold boot into `/`,
 * app/index.tsx replaces it with /explore; a push made before that replace was
 * swapped out by it, so the tap landed on Erkunden instead of the post. Pushing
 * after it keeps Erkunden underneath, so "back" leads there.
 */
const NOTIFICATION_BOOT_FALLBACK_MS = 1500;

function NotificationHandler() {
  const router = useRouter();
  const pathname = usePathname();
  const pendingRoute = React.useRef<string | null>(null);
  const handledId = React.useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const Notifications = require('expo-notifications');

    // Cold start: the response that opened the app. Cleared once taken, so a
    // later launch from the app icon does not route to the same push again.
    const last = Notifications.getLastNotificationResponse?.() ?? null;
    const lastRoute = last ? routeForNotification(last.notification.request.content.data) : null;
    let fallback: ReturnType<typeof setTimeout> | undefined;
    if (last) {
      handledId.current = last.notification.request.identifier;
      Notifications.clearLastNotificationResponse?.();
    }
    if (lastRoute) {
      pendingRoute.current = lastRoute;
      // Boot never left `/` (no redirect happened): navigate anyway.
      fallback = setTimeout(() => {
        const route = pendingRoute.current;
        pendingRoute.current = null;
        if (route) router.push(route as any);
      }, NOTIFICATION_BOOT_FALLBACK_MS);
    }

    // Warm tap while the app is running. The cold-start response can arrive here
    // too; it is already handled above.
    const subscription = Notifications.addNotificationResponseReceivedListener((response: any) => {
      if (response.notification.request.identifier === handledId.current) return;
      handledId.current = response.notification.request.identifier;
      const route = routeForNotification(response.notification.request.content.data);
      if (route) router.push(route as any);
    });

    return () => {
      subscription.remove();
      if (fallback) clearTimeout(fallback);
    };
  }, [router]);

  useEffect(() => {
    const route = pendingRoute.current;
    if (!route || pathname === '/') return;
    pendingRoute.current = null;
    router.push(route as any);
  }, [pathname, router]);

  return null;
}

// True once some `DeferredUpdateCheck` instance has scheduled the OTA check.
// Module scope, shared across every mount site (the `fontError` branch, the
// `!fontsLoaded` branch, and the steady-state instance inside `ThemedLayout`
// — see `Layout()` below) so only the FIRST instance whose effect actually
// runs schedules the network call; every later instance is a no-op. Without
// this, an ordinary cold start double-fires the check: the `!fontsLoaded`
// instance's `runAfterInteractions` callback typically fires within a frame
// (nothing else registers an interaction handle that early), well before
// fonts finish loading and `ThemedLayout` mounts its own fresh instance.
// Checked-and-spent INSIDE the effect (not during render) so it's only
// flipped once a render has actually committed and its effect has run — the
// same reasoning as the `hasRedirectedFromRoot` guard in `app/index.tsx`.
let hasScheduledUpdateCheck = false;

/**
 * Checks for and applies OTA updates (native only). This used to run at
 * module scope — network on the JS critical path, with `Updates.reloadAsync()`
 * able to restart the app mid-boot. Now it waits until the first screen has
 * mounted and interactions have settled (`InteractionManager`), so the check
 * still runs — and still applies + reloads — on every launch, just off the
 * cold-start path. Runs once per app process (see `hasScheduledUpdateCheck`
 * above — this component can mount more than once per process across
 * `Layout()`'s branches, but only the first mount's effect schedules
 * anything). Error handling unchanged: failures are swallowed and the user
 * continues on the current version.
 */
function DeferredUpdateCheck() {
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    if (hasScheduledUpdateCheck) return undefined;
    hasScheduledUpdateCheck = true;

    const task = InteractionManager.runAfterInteractions(() => {
      const Updates = require('expo-updates');
      Updates.checkForUpdateAsync()
        .then((update: any) => {
          if (update.isAvailable) {
            return Updates.fetchUpdateAsync().then(() => Updates.reloadAsync());
          }
        })
        .catch(() => {
          // silently fail — user continues with current version
        });
    });

    return () => task.cancel();
  }, []);

  return null;
}

/**
 * Captures the cold-boot pathname exactly once, during this component's own
 * render. Rendered as `ThemedLayout`'s FIRST child, so — siblings render in
 * declaration order, depth-first — it always runs before React descends into
 * the Stack's matched screen (the same tree position the old
 * `InitialRouteRedirect` occupied). `app/index.tsx` reads
 * `bootState.pathname` to tell "cold start resolved to `/`" apart from "the
 * user navigated back to `/` later in the session" without ever mounting the
 * feed screen on the former. See `lib/navigation/bootPathname.ts`.
 *
 * Deliberately kept OUT of `ThemedLayout` itself: `usePathname()` subscribes
 * to every navigation, and `ThemedLayout` is the ancestor of the entire
 * 24-screen `TransitionStack` — calling the hook there would re-render that
 * whole subtree on every route change. As a null-rendering leaf sibling, its
 * own re-renders never cascade into the Stack.
 */
function BootPathnameCapture() {
  const pathname = usePathname();
  if (!bootState.captured) {
    bootState.captured = true;
    bootState.pathname = pathname;
  }
  return null;
}

/**
 * Component to handle Firebase Analytics screen tracking
 */
function AnalyticsTracker() {
  useScreenTracking();
  return null;
}

/**
 * Captures referral deep-links (roebel://r/<code> and
 * https://www.roebel.app/r/<code>) and stores the code for the next login to
 * redeem. Also pushes the /rewards/referral screen so the user sees the hero
 * immediately when they land from a shared link.
 */
function ReferralDeepLinkHandler() {
  const router = useRouter();

  useEffect(() => {
    const handle = async (url: string | null) => {
      const code = extractReferralCode(url);
      if (!code) return;
      await storePendingReferralCode(code);
      setTimeout(() => router.push('/rewards/referral' as any), 200);
    };

    // Initial URL (cold start).
    Linking.getInitialURL()
      .then((url) => handle(url))
      .catch(() => {});

    // Deferred deep link: if the app was installed from the store after tapping
    // an invite link, the URL above is empty. The web landing page leaves the
    // invite URL on the clipboard, so read it once on first launch and store
    // any referral code silently (no auto-navigation — the match is heuristic).
    void checkClipboardForReferral();

    const sub = Linking.addEventListener('url', (event) => {
      void handle(event.url);
    });
    return () => sub.remove();
  }, [router]);

  return null;
}

/**
 * Observes user/permission state and auto-completes onboarding rewards tasks.
 */
function RewardsTaskTriggers() {
  useDeferredTaskTriggers();
  return null;
}

function ThemedLayout() {
  const { colors, isDark } = useTheme();
  // Navigator containers take their background from this theme (default: light grey #F2F2F2).
  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: colors.background, card: colors.background } };
  }, [isDark, colors.background]);

  return (
    <>
      <BootPathnameCapture />
      <DeferredUpdateCheck />
      <NotificationHandler />
      <AnalyticsTracker />
      <PostHogTelemetry />
      <RewardsTaskTriggers />
      <WidgetSyncer />
      <ReferralDeepLinkHandler />
      {/* Sheet stage: the whole navigator shrinks behind open bottom sheets (iOS page-sheet depth). */}
      <NavigationThemeProvider value={navTheme}>
      <SheetStageView style={[styles.gradientContainer, { backgroundColor: colors.background }]}>
        {/* Screens fade instead of sliding (Max 2026-11-20): back from a detail page reveals the
            main page with its blur → sharp (ScreenTransition), no slide-out. */}
        {/* contentStyle: without it every screen card sits on React Navigation's default light
            grey (#F2F2F2), which flashed through the fade in dim/dark mode. */}
        <TransitionStack
          screenOptions={{
            headerShown: false,
            animation: 'fade',
            animationDuration: 220,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <TransitionStack.Screen
            name="submit"
            options={{ headerShown: true, title: 'Veranstaltung einreichen', animation: 'none' }}
          />
          <TransitionStack.Screen name="games/mecky-jump" options={noTransition()} />
          <TransitionStack.Screen name="games/mecky-portal" options={noTransition()} />
          <TransitionStack.Screen name="games/speedrun" options={noTransition()} />
          <TransitionStack.Screen name="games/fortune-cards" options={noTransition()} />
          {/* The three main sections (Austausch, Erkunden, Profil) live in one kept-alive tab
              group, app/(tabs)/_layout.tsx; switches between them never touch this stack. */}
          <TransitionStack.Screen name="(tabs)" options={noTransition()} />
          <TransitionStack.Screen name="events" options={noTransition()} />
          <TransitionStack.Screen name="calendar" options={noTransition()} />
          <TransitionStack.Screen name="governance" options={noTransition()} />
          <TransitionStack.Screen name="tours/index" options={noTransition()} />
          <TransitionStack.Screen name="transit/index" options={noTransition()} />
          <TransitionStack.Screen name="blog/index" options={noTransition()} />
          <TransitionStack.Screen name="wildlife/index" options={noTransition()} />
          <TransitionStack.Screen name="news/index" options={noTransition()} />
          <TransitionStack.Screen
            name="welcome"
            options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }}
          />
          <TransitionStack.Screen
            name="consent"
            options={{
              headerShown: false,
              presentation: 'fullScreenModal',
              animation: 'fade',
              gestureEnabled: false,
            }}
          />
          <TransitionStack.Screen
            name="app-update"
            options={{
              headerShown: false,
              presentation: 'fullScreenModal',
              animation: 'fade',
              gestureEnabled: true,
            }}
          />
          <TransitionStack.Screen name="settings/consent/index" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/consent/[category]" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/consent/history" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/follows" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/place/index" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/place/[step]" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/reveal-key" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/passkey" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/passkey-detach" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/recovery-words" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/dev-mini-app" options={{ headerShown: false }} />
          <TransitionStack.Screen name="settings/dev-voice" options={{ headerShown: false }} />
          <TransitionStack.Screen name="rewards" options={{ headerShown: false }} />
          {/* Live room: black video on top, the rest follows the app theme; slides up. A card push, not a modal, so the
              login screen it links to stacks on top of it. */}
          <TransitionStack.Screen
            name="live/[slug]"
            options={{ headerShown: false, animation: 'slide_from_bottom', contentStyle: { backgroundColor: colors.background } }}
          />
          {/* Live dazuschalten (phone guest via LiveKit, 3.9.0+ binaries only — the screen guards itself). */}
          <TransitionStack.Screen
            name="live/join/[slug]"
            options={{ headerShown: false, animation: 'slide_from_bottom', contentStyle: { backgroundColor: colors.background } }}
          />
          {/* Hören: full-screen player slides up as a sheet over whatever is playing. */}
          <TransitionStack.Screen
            name="audio/player"
            options={{ headerShown: false, presentation: 'modal', gestureEnabled: true }}
          />
        </TransitionStack>
      </SheetStageView>
      </NavigationThemeProvider>
      {/* Preview-only: gate checked first, renders nothing in production. */}
      <PasskeyRecoveryWatch />
      {/* Words sessions only: the 12 words were invalidated -> ask for them again (never a logout). */}
      <PhraseReentryWatch />
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
        translucent={false}
      />
    </>
  );
}

function Layout() {
  const { fontsLoaded, fontError } = useAppFonts();
  const [splashDone, setSplashDone] = React.useState(false);
  const markedInteractiveRef = React.useRef(false);
  // SDK 56 API: the hook variant fills in `routeName` from the active route
  // (the raw Observe.markInteractive() does not).
  const { markInteractive } = useObserve();

  // Time-to-interactive for EAS Observe. AnimatedSplash covers the whole app
  // until its exit fade completes, so this is the first moment the user can
  // actually touch anything — fonts are loaded and the provider tree is mounted
  // by then. Ref-guarded: a second call would overwrite TTI with a later value.
  const handleSplashFinish = React.useCallback(() => {
    setSplashDone(true);
    if (markedInteractiveRef.current) return;
    markedInteractiveRef.current = true;
    markInteractive();
  }, [markInteractive]);

  React.useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  // Show error state if fonts fail to load. The OTA update check is mounted
  // here too — not just inside `ThemedLayout` below — so a broken update that
  // breaks font loading can still be superseded by the next OTA instead of
  // stranding the device until a store update. `DeferredUpdateCheck` renders
  // null; mounting it costs nothing.
  if (fontError) {
    return (
      <>
        <DeferredUpdateCheck />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#ffffff' }}>
          <Text style={{ fontSize: 20, fontWeight: '600', marginBottom: 16, color: '#000000' }}>Font Loading Error</Text>
          <Text style={{ fontSize: 14, color: '#6b7280', textAlign: 'center' }}>
            Die Schriftarten konnten nicht geladen werden. Bitte versuchen Sie es später erneut.
          </Text>
          <Text style={{ fontSize: 12, color: '#dc2626', marginTop: 16, textAlign: 'center' }}>
            {fontError.message}
          </Text>
        </View>
      </>
    );
  }

  if (!fontsLoaded) {
    // Same reasoning as the fontError branch above: keep the update check
    // alive even while fonts are still loading, so a hang here doesn't also
    // block the OTA path that could fix it.
    return <DeferredUpdateCheck />;
  }

  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SheetStageProvider>
        <SafeAreaProvider>
          <ThemeProvider>
            <ConsentProvider>
              <ConditionalPostHogProvider>
                <ThirdwebProvider>
                  <WalletBootProvider>
                  <GnosisWalletProvider>
                  <AuthGateProvider>
                    <VerificationProvider>
                      <UserProvider>
                      <AccountProvider>
                      <XmtpProvider>
                      <MessagingProvider>
                      <NotificationsProvider>
                      <RewardsProvider>
                      <MeckyProvider>
                      <GovernanceTestProvider>
                      <DeveloperModeProvider>
                      <MaciProvider>
                      <InterestProvider>
                      <BookmarksProvider>
                        <LocationProvider>
                          <SnackbarProvider>
                          <RelationsProvider>
                            <RoebelTalerProvider>
                            <RewardCelebrationProvider>
                            <PendingPostFeedbackProvider>
                              <ExploreDotProvider>
                              <AudioPlayerProvider>
                              {/* Live room: one shared video player + the floating mini player (renders over the stack). */}
                              <LivePlayerProvider>
                                <ConsentGate />
                                <ObserveConsentGate />
                                <AppUpdateGate />
                                {/* Event QR scans queued offline are sent once the device is online again. */}
                                <CollectQueueFlusher />
                                <AnalyticsTrackerSync />
                                <AccountSwitchFlowProvider>
                                  <ThemedLayout />
                                </AccountSwitchFlowProvider>
                                {/* <DebugLogOverlay /> — debug-log FAB disabled; re-enable here + in index.js */}
                              </LivePlayerProvider>
                              </AudioPlayerProvider>
                              </ExploreDotProvider>
                            </PendingPostFeedbackProvider>
                            </RewardCelebrationProvider>
                            </RoebelTalerProvider>
                          </RelationsProvider>
                          </SnackbarProvider>
                        </LocationProvider>
                      </BookmarksProvider>
                      </InterestProvider>
                      </MaciProvider>
                      </DeveloperModeProvider>
                      </GovernanceTestProvider>
                      </MeckyProvider>
                      </RewardsProvider>
                      </NotificationsProvider>
                      </MessagingProvider>
                      </XmtpProvider>
                      </AccountProvider>
                      </UserProvider>
                    </VerificationProvider>
                  </AuthGateProvider>
                  </GnosisWalletProvider>
                  </WalletBootProvider>
                </ThirdwebProvider>
              </ConditionalPostHogProvider>
            </ConsentProvider>
          </ThemeProvider>
        </SafeAreaProvider>
        </SheetStageProvider>
        {!splashDone && <AnimatedSplash onFinish={handleSplashFinish} />}
      </GestureHandlerRootView>
    </ErrorBoundary>
    </PersistQueryClientProvider>
  );
}

// Sentry is initialized manually inside ConsentGate when the user opts in to
// crash reporting. See lib/sentry-init.ts.
//
// ObserveRoot.wrap marks time-to-first-render for EAS Observe. Dispatch of
// anything it collects stays gated on `analytics` consent via
// <ObserveConsentGate /> above.
export default ObserveRoot.wrap(Layout);

const styles = StyleSheet.create({
  gradientContainer: {
    flex: 1,
  },
});
