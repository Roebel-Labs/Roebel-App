/**
 * "Wallet erstellen": an independent wallet whose key is 12 words (gated by the 'words' surface).
 *
 * intro (three benefits) → creating (WalletForming animation; the words are generated and stored
 * behind the device unlock, record and session are written — the wallet exists from here on) →
 * show (the words, once, with a copy button that clears the clipboard after 60 s) → confirm
 * (three of them; skipping asks "Bist du sicher?" in a sheet first) → ready (wallet card,
 * "Gesichert" or "Noch nicht gesichert") → the session is activated and the person lands at home.
 *
 * The session is activated only when the person leaves. If the app is left or killed during
 * show / confirm, nothing is lost: the next start restores the stored session and
 * Settings → "Meine 12 Wörter" shows the words again after the device unlock (Review Focus 5).
 *
 * The words live only in this screen's state: gone on unmount, when the ready step opens and as
 * soon as the app goes to the background (the screen then says where to find them); while
 * 'inactive' (iOS app switcher snapshot) a blank cover hides them.
 *
 * Once the wallet exists EVERY way out — the header back, the iOS swipe-back and the Android
 * hardware back — goes through `goBack()` (usePreventRemove): confirm → show, show → the skip
 * sheet, ready / away → finish(). A plain pop would leave a stored words session behind a
 * logged-out welcome screen.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useSetActiveWallet } from 'thirdweb/react';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/context/ThemeContext';
import { fontFamily } from '@/constants/theme';
import BottomDrawer from '@/components/BottomDrawer';
import { OrtisMark } from '@/components/brand/OrtisMark';
import { BigButton, Notice, passkeyStyles, usePasskeyGate } from '@/components/passkey/PasskeyUi';
import WordsConfirm from '@/components/passkey/WordsConfirm';
import WordsGrid from '@/components/passkey/WordsGrid';
import CopySecretButton from '@/components/passkey/CopySecretButton';
import WalletForming from '@/components/passkey/WalletForming';
import ChevronLeftIcon from '@/assets/icons/chevron-left.svg';
import { deferWelcomeWizard } from '@/lib/onboarding-deferral';
import type { PasskeySession } from '@/lib/passkey/session';
import { pickConfirmPositions } from '@/lib/passkey/words';

type Step = 'intro' | 'creating' | 'show' | 'confirm' | 'ready' | 'away' | 'finishing';

/** Progress bar position (1-based) per step; 0 hides the bar. */
const PROGRESS: Record<Step, number> = { intro: 1, creating: 0, show: 2, confirm: 3, ready: 4, away: 0, finishing: 0 };
const PROGRESS_STEPS = 4;
/** The forming animation stays at least this long, so it never just flashes. */
const MIN_CREATING_MS = 1600;

const BENEFITS: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }[] = [
  { icon: 'key-outline', title: 'Nur dein Schlüssel', text: 'Die Wallet gehört dir. Ortis hat keinen Zugriff und kann nichts sperren.' },
  { icon: 'phone-portrait-outline', title: 'Sicher auf deinem Handy', text: 'Die 12 Wörter liegen hinter deiner Gerätesperre, in keiner Cloud.' },
  { icon: 'refresh-outline', title: 'Immer wiederherstellbar', text: 'Mit den 12 Wörtern holst du deine Wallet auf jedes neue Handy.' },
];

const SHOW_TEXT =
  'Schreib sie auf Papier, in dieser Reihenfolge, oder speichere sie in einem Passwort-Manager. Gib sie niemandem: Auch Ortis fragt nie danach.';
const CONFIRM_TEXT = 'Kurzer Check, ob du sie notiert hast: Gib die gefragten Wörter ein.';
const SKIP_TEXT =
  'Ohne deine 12 Wörter kannst du die Wallet verlieren, wenn dein Handy kaputtgeht oder verloren geht. Niemand kann sie dann wiederherstellen, auch Ortis nicht.';
const READY_BACKED_UP = 'Du hast deine 12 Wörter notiert. Du findest sie auch unter Einstellungen → Meine 12 Wörter.';
const READY_NOT_BACKED_UP = 'Bestätige deine Wörter bald unter Einstellungen → Meine 12 Wörter.';
const AWAY_TEXT =
  'Deine Wallet ist erstellt und deine 12 Wörter liegen sicher auf diesem Handy. Du findest sie jederzeit unter Einstellungen → Meine 12 Wörter.';
/** Shown when the session could not be switched on after leaving (it is stored: a restart opens it). */
const ACTIVATE_FAILED_TITLE = 'Anmeldung nicht abgeschlossen';
const ACTIVATE_FAILED_TEXT = 'Deine Wallet ist gespeichert. Starte die App neu, dann bist du angemeldet.';
const SAVE_FAILED_HINT = 'Schreib die Wörter trotzdem auf. Danach öffnest du dein Konto über „Gespeichertes Konto auf diesem Gerät öffnen".';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function WordsSignUpScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const setActiveWallet = useSetActiveWallet();
  const allowed = usePasskeyGate('words');

  const [step, setStep] = useState<Step>('intro');
  const [notice, setNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
  // The phrase is screen state only; `held` lets the AppState listener see it without re-subscribing.
  const [phrase, setPhrase] = useState<string | null>(null);
  const held = useRef(false);
  // null after a create whose account could not be saved: the words are shown, the account is opened later.
  const [session, setSession] = useState<PasskeySession | null>(null);
  const [positions, setPositions] = useState<[number, number, number]>([0, 1, 2]);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [backedUp, setBackedUp] = useState(false);
  const [askSkip, setAskSkip] = useState(false);
  // Set by finish(): the navigation runs in an effect AFTER the render that lifted the guard.
  const [leaving, setLeaving] = useState<{ session: PasskeySession | null } | null>(null);
  // iOS-only in effect: iOS reports 'inactive' while it takes the app-switcher snapshot; Android
  // goes straight to 'background' (where the words are dropped anyway). The cover hides them.
  const [covered, setCovered] = useState(false);

  const forget = useCallback(() => {
    held.current = false;
    setPhrase(null);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setCovered(state === 'inactive');
      if (state !== 'background' || !held.current) return;
      // The wallet and the stored words stay; only this screen's copy is dropped.
      forget();
      setAskSkip(false);
      setStep((s) => (s === 'show' || s === 'confirm' ? 'away' : s));
    });
    return () => {
      sub.remove();
      held.current = false;
    };
  }, [forget]);

  const create = async () => {
    if (step === 'creating') return;
    setStep('creating');
    setNotice(null);
    try {
      const [{ createWordsAccount }, { createWordsAccountDeps }] = await Promise.all([
        import('@/lib/passkey/words-account'),
        import('@/lib/passkey/words-account-runtime'),
      ]);
      const [r] = await Promise.all([createWordsAccount(createWordsAccountDeps()), wait(MIN_CREATING_MS)]);
      if (r.status === 'signedIn' && r.phrase) {
        setSession(r.session);
        setPhrase(r.phrase);
        held.current = true;
        setPositions(pickConfirmPositions());
        setStep('show');
        return;
      }
      if (r.status === 'error' && r.phrase) {
        // The words are stored but the account could not be saved: show them anyway.
        setSession(null);
        setPhrase(r.phrase);
        held.current = true;
        setPositions(pickConfirmPositions());
        setNotice({ tone: 'error', text: `${r.message} ${SAVE_FAILED_HINT}` });
        setStep('show');
        return;
      }
      if (r.status === 'error') setNotice({ tone: 'error', text: r.message });
      setStep('intro');
    } catch {
      setNotice({ tone: 'error', text: 'Das hat nicht geklappt. Bitte versuche es erneut.' });
      setStep('intro');
    }
  };

  const finish = () => {
    if (leaving) return;
    forget();
    setAskSkip(false);
    if (session) deferWelcomeWizard(session.identity);
    setStep('finishing');
    setLeaving({ session });
  };

  /** Into the ready card; the words leave memory here. */
  const toReady = (ok: boolean) => {
    forget();
    setAskSkip(false);
    setBackedUp(ok);
    setNotice(null);
    setStep('ready');
  };

  // The wallet exists from 'creating' on: no way out but these steps. While creating, the person
  // waits for the result (the store may be writing).
  const guarded = step !== 'intro' && step !== 'finishing';
  const goBack = () => {
    if (step === 'creating') return;
    if (step === 'confirm') setStep('show');
    else if (step === 'show') setAskSkip(true);
    else finish();
  };
  usePreventRemove(guarded, goBack);

  useEffect(() => {
    if (!leaving) return;
    const s = leaving.session;
    if (!s) {
      router.replace('/passkey/words-signin' as any);
      return;
    }
    // Leave first: the welcome screen below would otherwise also react to the new login.
    if (router.canDismiss()) router.dismissAll();
    router.replace('/' as any);
    import('@/lib/passkey/signin-runtime')
      .then((rt) => rt.activatePasskeySession(s, setActiveWallet))
      .catch(() => Alert.alert(ACTIVATE_FAILED_TITLE, ACTIVATE_FAILED_TEXT));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  const confirmed = async () => {
    if (confirmBusy || leaving) return;
    setConfirmBusy(true);
    let ok = true;
    try {
      const { phraseStore } = await import('@/lib/passkey/phrase-store-runtime');
      await phraseStore.markConfirmed();
    } catch {
      // Not fatal: Settings offers "Wörter bestätigen" again.
      ok = false;
    } finally {
      setConfirmBusy(false);
    }
    toReady(ok);
  };

  if (!allowed) {
    return <SafeAreaView style={[passkeyStyles.container, { backgroundColor: colors.background }]} />;
  }

  const holding = step === 'show' || step === 'confirm';
  const progress = PROGRESS[step];
  const muted = { color: colors.textSecondary };
  const ink = { color: colors.textPrimary };

  /** One primary action per step, pinned to the bottom. */
  const footer =
    step === 'intro' ? (
      <>
        <Text style={[styles.footnote, muted]}>Deine Wörter findest du jederzeit in den Einstellungen.</Text>
        <BigButton label="Wallet erstellen" onPress={create} />
      </>
    ) : step === 'show' ? (
      <BigButton label="Ich habe sie notiert" onPress={() => setStep('confirm')} />
    ) : step === 'confirm' ? (
      <Pressable onPress={() => setAskSkip(true)} accessibilityRole="button" style={styles.textButton}>
        <Text style={[styles.textButtonLabel, muted]}>Überspringen</Text>
      </Pressable>
    ) : step === 'ready' || step === 'away' ? (
      <BigButton label="Zur App" onPress={finish} />
    ) : null;

  return (
    <SafeAreaView style={[passkeyStyles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        {step === 'intro' || holding ? (
          <Pressable
            onPress={() => (step === 'intro' ? router.back() : goBack())}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Zurück"
          >
            <ChevronLeftIcon width={24} height={24} color={colors.textPrimary} />
          </Pressable>
        ) : (
          <View style={styles.headerSide} />
        )}
        {progress > 0 ? (
          <View style={styles.progress} accessibilityLabel={`Schritt ${progress} von ${PROGRESS_STEPS}`}>
            {Array.from({ length: PROGRESS_STEPS }, (_, i) => (
              <View
                key={i}
                style={[
                  styles.progressBar,
                  { backgroundColor: i + 1 === progress ? colors.primary : colors.border },
                  i + 1 === progress && styles.progressBarActive,
                ]}
              />
            ))}
          </View>
        ) : null}
        <View style={styles.headerSide} />
      </View>

      {step === 'creating' || step === 'finishing' ? (
        <View style={styles.centered}>
          <Text style={[styles.title, styles.centerText, ink]}>Deine Wallet wird erstellt</Text>
          <WalletForming />
          <Text style={[styles.lead, styles.centerText, muted]}>12 Wörter entstehen, nur auf diesem Handy …</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {step === 'intro' ? (
            <>
              <Text style={[styles.title, ink]}>Deine eigene Wallet</Text>
              <Text style={[styles.lead, muted]}>Ohne Passwort, ohne Apple- oder Google-Konto. Ihr Schlüssel sind 12 Wörter.</Text>
              <View style={styles.benefits}>
                {BENEFITS.map((b) => (
                  <View key={b.title} style={styles.benefit}>
                    <View style={[styles.benefitIcon, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                      <Ionicons name={b.icon} size={22} color={colors.textPrimary} />
                    </View>
                    <View style={styles.benefitText}>
                      <Text style={[styles.benefitTitle, ink]}>{b.title}</Text>
                      <Text style={[styles.benefitBody, muted]}>{b.text}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </>
          ) : step === 'show' ? (
            <>
              <Text style={[styles.title, ink]}>Deine 12 Wörter</Text>
              <Text style={[styles.lead, muted]}>{SHOW_TEXT}</Text>
              <WordsGrid words={(phrase ?? '').split(' ')} />
              <CopySecretButton secret={phrase ?? ''} label="Wörter kopieren" />
            </>
          ) : step === 'confirm' ? (
            <>
              <Text style={[styles.title, ink]}>Hast du sie notiert?</Text>
              <Text style={[styles.lead, muted]}>{CONFIRM_TEXT}</Text>
              <WordsConfirm phrase={phrase ?? ''} positions={positions} onConfirmed={confirmed} busy={confirmBusy} />
            </>
          ) : step === 'ready' ? (
            <>
              <Text style={[styles.title, styles.centerText, ink]}>Deine Wallet ist bereit.</Text>
              <View style={[styles.card, { backgroundColor: colors.primary }]}>
                <OrtisMark size={36} color={colors.primaryForeground} />
                <View style={styles.cardBottom}>
                  <Text style={[styles.cardName, { color: colors.primaryForeground }]}>Ortis Wallet</Text>
                  <View style={[styles.badge, { borderColor: colors.primaryForeground }]}>
                    <Ionicons
                      name={backedUp ? 'checkmark-circle' : 'alert-circle-outline'}
                      size={16}
                      color={colors.primaryForeground}
                    />
                    <Text style={[styles.badgeLabel, { color: colors.primaryForeground }]}>
                      {backedUp ? 'Gesichert' : 'Noch nicht gesichert'}
                    </Text>
                  </View>
                </View>
              </View>
              <Text style={[styles.lead, styles.centerText, muted]}>{backedUp ? READY_BACKED_UP : READY_NOT_BACKED_UP}</Text>
            </>
          ) : (
            <>
              <Text style={[styles.title, ink]}>Deine Wallet ist erstellt</Text>
              <Text style={[styles.lead, muted]}>{AWAY_TEXT}</Text>
            </>
          )}
          {notice ? <Notice tone={notice.tone} text={notice.text} /> : null}
        </ScrollView>
      )}

      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>{footer}</View> : null}

      <BottomDrawer visible={askSkip} onClose={() => setAskSkip(false)}>
        <View style={styles.sheet}>
          <View style={[styles.sheetIcon, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="warning-outline" size={26} color={colors.textPrimary} />
          </View>
          <Text style={[styles.sheetTitle, ink]}>Bist du sicher?</Text>
          <Text style={[styles.lead, styles.centerText, muted]}>{SKIP_TEXT}</Text>
          <BigButton label="Wörter notieren" onPress={() => { setAskSkip(false); setStep('show'); }} />
          <Pressable onPress={() => toReady(false)} accessibilityRole="button" style={styles.textButton}>
            <Text style={[styles.textButtonLabel, muted]}>Trotzdem überspringen</Text>
          </Pressable>
        </View>
      </BottomDrawer>

      {covered && holding ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} pointerEvents="none" />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 52,
  },
  headerSide: { width: 24 },
  progress: { flexDirection: 'row', gap: 6 },
  progressBar: { width: 18, height: 4, borderRadius: 2 },
  progressBarActive: { width: 36 },
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 32, gap: 16 },
  centered: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 28 },
  centerText: { textAlign: 'center' },
  title: { fontFamily: fontFamily.heading, fontSize: 32, lineHeight: 36 },
  lead: { fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 23 },
  benefits: { marginTop: 24, gap: 24 },
  benefit: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  benefitIcon: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  benefitText: { flex: 1, gap: 2 },
  benefitTitle: { fontFamily: fontFamily.semiBold, fontSize: 17, lineHeight: 22 },
  benefitBody: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 21 },
  footer: { paddingHorizontal: 24, paddingTop: 8, gap: 12 },
  footnote: { fontFamily: fontFamily.regular, fontSize: 13, textAlign: 'center' },
  textButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  textButtonLabel: { fontFamily: fontFamily.semiBold, fontSize: 16, textDecorationLine: 'underline' },
  card: { marginTop: 8, aspectRatio: 1.6, borderRadius: 20, padding: 20, justifyContent: 'space-between' },
  cardBottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  cardName: { fontFamily: fontFamily.heading, fontSize: 24, lineHeight: 28, flexShrink: 1 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeLabel: { fontFamily: fontFamily.semiBold, fontSize: 13 },
  sheet: { alignItems: 'stretch', gap: 14, paddingTop: 8, paddingBottom: 8 },
  sheetIcon: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: { fontFamily: fontFamily.heading, fontSize: 24, lineHeight: 28, textAlign: 'center' },
});
