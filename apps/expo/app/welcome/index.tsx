import React, { useEffect, useRef, useState } from 'react';
import { Dimensions, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useActiveAccount } from 'thirdweb/react';
import { useTheme } from '@/context/ThemeContext';
import { useUser } from '@/context/UserContext';
import { ThirdwebLoginOptions } from '@/components/login/ThirdwebLoginOptions';
import PasskeyEntryLinks from '@/components/passkey/PasskeyEntryLinks';
import PasskeySignInOption from '@/components/passkey/PasskeySignInOption';
import { OrtisMark } from '@/components/brand/OrtisMark';
import { deferWelcomeWizard } from '@/lib/onboarding-deferral';
import { isPasskeySurfaceAllowed } from '@/lib/passkey/gate';

const HERO = require('@/assets/images/onboarding/hero.jpg');
const AGB_URL = 'https://www.roebel.app/agb';
const DATENSCHUTZ_URL = 'https://www.roebel.app/datenschutz';
const HEADLINE = ['MENSCHEN', 'LOKAL', 'VERBINDEN'];
const SCREEN_H = Dimensions.get('window').height;
const HERO_H = Math.round(SCREEN_H * 0.58);
const MARK_SIZE = 64;

/** One headline word: rises + sharpens in (opacity/scale stand in for unblur), staggered. */
function HeadlineWord({ word, index, reduceMotion }: { word: string; index: number; reduceMotion: boolean }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(
      250 + index * 140,
      withTiming(1, { duration: reduceMotion ? 300 : 620, easing: Easing.out(Easing.cubic) }),
    );
  }, [p, index, reduceMotion]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: reduceMotion
      ? []
      : [{ translateY: (1 - p.value) * 22 }, { scale: 1.06 - 0.06 * p.value }],
  }));
  return <Animated.Text style={[styles.headline, style]}>{word}</Animated.Text>;
}

/**
 * Welcome screen.
 *  - Logged in (pushed by UserContext for a row without onboarding): "Loslegen" into the wizard.
 *  - Logged out (first launch while the passkey gate is open, see app/consent.tsx): the primary
 *    "Wallet erstellen" (12 words, while the 'words' surface is open) comes FIRST, then the
 *    passkey "Unabhängiges Konto", the thirdweb login and "Erst mal umsehen". A new
 *    passkey account lands in the app right away; the wizard steps wait on the profile card.
 * Ortis look (2026-12-03): full-bleed hero photo, condensed headline, mark overlapping the edge.
 * Auth logic and gates are unchanged.
 */
export default function WelcomeIntroScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useUser();
  const account = useActiveAccount();
  const reduceMotion = useReducedMotion();
  // Apple Sign in policy: name/email already provided by Authentication
  // Services framework — don't prompt for it again.
  const skipNameStep = user?.auth_provider === 'apple';

  const loggedOut = !account;
  // Expert path ("Ohne Apple- oder Google-Schlüsselbund"): only while the 'words' surface is open.
  const [wordsOpen, setWordsOpen] = useState(false);
  useEffect(() => {
    if (!loggedOut) return;
    let cancelled = false;
    isPasskeySurfaceAllowed('words')
      .catch(() => false)
      .then((ok) => {
        if (!cancelled) setWordsOpen(ok);
      });
    return () => {
      cancelled = true;
    };
  }, [loggedOut]);
  // welcome is a full-screen modal over home: leaving it returns to home.
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/' as any);
  };
  // A login that happens ON this screen (passkey or thirdweb) continues from home: UserContext
  // then shows the wizard for a new thirdweb account, or nothing for a deferred passkey account.
  const wasLoggedOut = useRef(loggedOut);
  useEffect(() => {
    if (loggedOut) {
      wasLoggedOut.current = true;
      return;
    }
    if (wasLoggedOut.current) {
      wasLoggedOut.current = false;
      leave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loggedOut]);

  // Hero entry: fade + settle from 1.04 → 1.
  const hero = useSharedValue(0);
  useEffect(() => {
    hero.value = withTiming(1, { duration: reduceMotion ? 300 : 900, easing: Easing.out(Easing.cubic) });
  }, [hero, reduceMotion]);
  const heroStyle = useAnimatedStyle(() => ({
    opacity: hero.value,
    transform: reduceMotion ? [] : [{ scale: 1.04 - 0.04 * hero.value }],
  }));

  // "Schon dabei? Anmelden" scrolls to the sign-in block (thirdweb signs in and up in one flow).
  const scrollRef = useRef<ScrollView>(null);
  const loginY = useRef(0);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar style="light" />
      <ScrollView
        ref={scrollRef}
        bounces={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        <View style={[styles.hero, { height: HERO_H }]}>
          <Animated.View style={[StyleSheet.absoluteFill, heroStyle]}>
            <Image source={HERO} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
          </Animated.View>
          <LinearGradient
            colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.62)']}
            locations={[0.35, 0.6, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.headlineWrap}>
            {HEADLINE.map((w, i) => (
              <HeadlineWord key={w} word={w} index={i} reduceMotion={reduceMotion} />
            ))}
            <Text style={styles.subline}>Sicher & vertrauenswürdig</Text>
          </View>
          <View style={[styles.markCircle, { borderColor: colors.background }]}>
            <OrtisMark size={MARK_SIZE * 0.62} color="#FFFFFF" />
          </View>
        </View>

        <View style={styles.body}>
          {loggedOut ? (
            <>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Registrieren</Text>

              {/* Primary path while the 'words' surface is open: an own wallet with 12 words. */}
              {wordsOpen ? (
                <>
                  <Pressable
                    onPress={() => router.push('/passkey/words-signup' as any)}
                    style={({ pressed }) => [
                      styles.primaryButton,
                      styles.walletButton,
                      { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
                    ]}
                    accessibilityRole="button"
                    accessibilityHint="Erstellt eine Wallet. Du bekommst 12 Wörter, die nur dir gehören."
                  >
                    <Text style={[styles.primaryButtonText, { color: colors.primaryForeground }]}>Wallet erstellen</Text>
                  </Pressable>
                  <Text style={[styles.walletCaption, { color: colors.textSecondary }]}>
                    Du bekommst 12 Wörter, die nur dir gehören.
                  </Text>
                </>
              ) : null}

              {/* Renders nothing unless the passkey gate is open. */}
              <PasskeySignInOption
                initiallyOpen
                beforeActivate={(kind, session) => {
                  if (kind === 'signUp') deferWelcomeWizard(session.identity);
                }}
              />


              {/* The standard sign-in options inline (same block as the login sheet). */}
              <View
                style={styles.inlineLogin}
                onLayout={(e) => {
                  loginY.current = e.nativeEvent.layout.y;
                }}
              >
                <ThirdwebLoginOptions />
              </View>

              <Pressable
                onPress={() => scrollRef.current?.scrollTo({ y: HERO_H + loginY.current - 24, animated: true })}
                style={styles.textButton}
                accessibilityRole="button"
              >
                <Text style={[styles.plain, { color: colors.textSecondary }]}>
                  Schon dabei? <Text style={[styles.link, { color: colors.textPrimary }]}>Anmelden</Text>
                </Text>
              </Pressable>

              <Pressable onPress={leave} style={styles.textButton} accessibilityRole="button">
                <Text style={[styles.link, { color: colors.textSecondary }]}>Erst mal umsehen</Text>
              </Pressable>

              <PasskeyEntryLinks />

              <Text style={[styles.legal, { color: colors.textSecondary }]}>
                Mit der Registrierung akzeptierst du die{' '}
                <Text style={styles.legalLink} onPress={() => Linking.openURL(AGB_URL)} accessibilityRole="link">
                  Nutzungsbedingungen
                </Text>{' '}
                und die{' '}
                <Text style={styles.legalLink} onPress={() => Linking.openURL(DATENSCHUTZ_URL)} accessibilityRole="link">
                  Datenschutzerklärung
                </Text>
                .
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Willkommen bei Ortis</Text>
              <Text style={[styles.lead, { color: colors.textSecondary }]}>
                In ein paar Schritten richten wir Ortis für deinen Ort ein.
              </Text>
              <Pressable
                onPress={() => router.push((skipNameStep ? '/welcome/birthday' : '/welcome/name') as any)}
                style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                accessibilityRole="button"
              >
                <Text style={[styles.primaryButtonText, { color: colors.primaryForeground }]}>Loslegen</Text>
              </Pressable>
              <PasskeyEntryLinks />
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hero: { width: '100%', overflow: 'visible', justifyContent: 'flex-end' },
  headlineWrap: { alignItems: 'center', paddingHorizontal: 24, paddingBottom: MARK_SIZE / 2 + 28 },
  headline: {
    color: '#FFFFFF',
    fontFamily: 'MonaSansSemiCondensed-Bold',
    fontSize: 44,
    lineHeight: 44,
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  subline: {
    marginTop: 12,
    color: '#FFFFFF',
    fontFamily: 'MonaSans-Medium',
    fontSize: 15,
    textDecorationLine: 'underline',
  },
  markCircle: {
    position: 'absolute',
    bottom: -MARK_SIZE / 2,
    alignSelf: 'center',
    width: MARK_SIZE,
    height: MARK_SIZE,
    borderRadius: MARK_SIZE / 2,
    backgroundColor: '#000000',
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { paddingHorizontal: 24, paddingTop: MARK_SIZE / 2 + 20 },
  title: {
    fontFamily: 'MonaSansSemiCondensed-Bold',
    fontSize: 28,
    lineHeight: 32,
    textAlign: 'center',
    marginBottom: 16,
  },
  lead: { fontFamily: 'MonaSans-Regular', fontSize: 15, lineHeight: 21, textAlign: 'center' },
  inlineLogin: { marginTop: 4 },
  textButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  walletButton: { marginTop: 0 },
  walletCaption: { fontFamily: 'MonaSans-Regular', fontSize: 13, textAlign: 'center', marginTop: 8, marginBottom: 16 },
  plain: { fontFamily: 'MonaSans-Regular', fontSize: 15, textAlign: 'center' },
  link: { fontFamily: 'MonaSans-SemiBold', fontSize: 15, textAlign: 'center', textDecorationLine: 'underline' },
  legal: { marginTop: 20, fontFamily: 'MonaSans-Regular', fontSize: 12, lineHeight: 17, textAlign: 'center' },
  legalLink: { textDecorationLine: 'underline' },
  primaryButton: {
    marginTop: 28,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 16 },
});
