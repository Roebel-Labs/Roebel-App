/**
 * Settings → Konto & Wiederherstellung → "Meine 12 Wörter" (only for a 12-word session; gated by
 * the 'words' surface with the existing-account scope: once this device holds the account, only
 * the channel decides, so a flag flip never strands it).
 *
 *   - "Meine 12 Wörter anzeigen": one device unlock, then the words. They live only in this
 *     screen's state: cleared when the app goes to the background and on unmount; while
 *     'inactive' (iOS app-switcher snapshot) a blank cover hides them.
 *   - "Privaten Schlüssel anzeigen": one device unlock, then the owner key (m/44'/60'/0'/0/0 of the
 *     words) as hex, with a self-clearing copy button. Held like the words: cleared on background
 *     and unmount, covered while 'inactive'.
 *   - "Wörter bestätigen" while unconfirmed: three of the words (one device unlock, or none if
 *     they are already on screen) → `markConfirmed`.
 *   - "Backup-Datei speichern" (plan 4), only when the binary has the share module: a password
 *     typed twice, then one device unlock, the words encrypted into a file and the share sheet.
 *     Once the sheet closed without an error the export counts as a way back. The password lives
 *     only in this screen's state and is cleared after every attempt, on background and unmount.
 *   - "Wörter von diesem Gerät löschen" only when confirmed: device unlock, the words are
 *     removed and the person is logged out (the words sign them in again).
 *   - Re-entry (`?reenter=1` from the root watcher on PhraseUnavailableError, a failed read here,
 *     or no stored words while the words session is active): the person types the words again;
 *     they must derive `session.owner`. Typing them proves possession, so they are marked
 *     confirmed again (the write reset the flag, preflight E3). A dismissed prompt keeps the text.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useActiveAccount, useActiveWallet, useDisconnect } from 'thirdweb/react';
import { bytesToHex, isAddressEqual, type Address } from 'viem';

import { useTheme } from '@/context/ThemeContext';
import { fontFamily } from '@/constants/theme';
import { BigButton, Card, Notice, ScreenHeader, passkeyStyles, usePasskeyGate } from '@/components/passkey/PasskeyUi';
import WordsConfirm from '@/components/passkey/WordsConfirm';
import WordsGrid from '@/components/passkey/WordsGrid';
import CopySecretButton from '@/components/passkey/CopySecretButton';
import WordsInput from '@/components/passkey/WordsInput';
import { passkeySessionOf } from '@/lib/passkey/active';
import { exportBackup } from '@/lib/passkey/backup-export';
import { passwordProblem } from '@/lib/passkey/backup-file';
import { backupFileSupport, pbkdf2Native, shareBackupFile } from '@/lib/passkey/backup-file-native';
import {
  DELETE_OTHER_WORDS_MESSAGE,
  PHRASE_PROMPT,
  PhraseCancelledError,
  PhraseOverwriteError,
  PhraseUnavailableError,
  NO_BIOMETRICS_MESSAGE,
  removeOwnPhrase,
} from '@/lib/passkey/phrase-store';
import { isWordsOwner, type PasskeySession } from '@/lib/passkey/session';
import { randomBytes } from '@/lib/passkey/random';
import { pickConfirmPositions, validatePhrase, wordsFromSeed } from '@/lib/passkey/words';

const REENTER_TEXT =
  'Dein Handy hat die gespeicherten Wörter gesperrt, weil sich Fingerabdruck oder Gesicht geändert haben. Gib deine 12 Wörter noch einmal ein.';
const WRONG_WORDS_TEXT = 'Diese Wörter gehören nicht zu diesem Konto.';
const DELETE_TEXT = 'Danach brauchst du die 12 Wörter, um dich wieder anzumelden.';
const FAILED_TEXT = 'Das hat nicht geklappt. Bitte versuche es erneut.';
const EXPORT_TEXT =
  'Wähle ein Passwort für die Datei. Wenn du das Passwort vergisst, kann niemand die Datei öffnen, auch wir nicht.';
const EXPORTED_TEXT = 'Gespeichert. Lege die Datei an einen Ort, an den du auch ohne dieses Handy kommst.';
const ENCRYPTING_TEXT = 'Datei wird verschlüsselt …';
const KEY_TEXT =
  'Das ist der private Schlüssel hinter deinen 12 Wörtern. Er steuert deine Wallet: Mit ihm kannst du sie in einer anderen Wallet-App verwalten. Gib ihn niemandem, auch Ortis fragt nie danach.';
const KEY_HINT =
  'Hinweis: In einer anderen App erscheint dazu eine andere Adresse. Sie ist der Besitzer deiner Ortis-Wallet, nicht die Wallet selbst.';

type View_ = 'loading' | 'main' | 'show' | 'key' | 'confirm' | 'reenter' | 'export';
type NoticeState = { tone: 'error' | 'info' | 'success'; text: string } | null;
type Busy = 'show' | 'key' | 'confirm' | 'reenter' | 'delete' | 'discard' | 'export' | null;

const isCancel = (e: unknown) => e instanceof PhraseCancelledError || /cancel/i.test(e instanceof Error ? e.message : String(e));
const loadStore = () => import('@/lib/passkey/phrase-store-runtime').then((m) => m.phraseStore);
const ownerOf = (phrase: string): Address => wordsFromSeed(phrase).account(0).address;

export default function MyWordsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const account = useActiveAccount();
  const wallet = useActiveWallet();
  const { disconnect } = useDisconnect();
  // Existing-account scope: a flag flip never strands a words account (E2 re-entry, way-back target).
  const allowed = usePasskeyGate('words', true, 'account');
  const params = useLocalSearchParams<{ reenter?: string }>();
  const session = passkeySessionOf<PasskeySession>(account);
  const words = isWordsOwner(session) && !!session?.owner;
  const owner = (session?.owner ?? null) as Address | null;

  const [view, setView] = useState<View_>('loading');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [askDelete, setAskDelete] = useState(false);
  const [overwrite, setOverwrite] = useState(false);
  const [positions, setPositions] = useState<[number, number, number]>([0, 1, 2]);
  // The phrase is screen state only; `held` lets the AppState listener see it without re-subscribing.
  const [phrase, setPhrase] = useState<string | null>(null);
  const held = useRef(false);
  // The owner private key (hex), derived from the words only while the 'key' view is open.
  const [privateKey, setPrivateKey] = useState<string | null>(null);
  // iOS-only in effect: iOS reports 'inactive' while it takes the app-switcher snapshot; Android
  // goes straight to 'background' (where the words are dropped anyway). The cover hides them.
  const [covered, setCovered] = useState(false);
  // Probed once: an OTA on a binary without the share module shows no export button.
  const [canShare] = useState(() => backupFileSupport().share);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [encrypting, setEncrypting] = useState(false);
  // The temp file name is fixed: one export at a time, even across fast double taps.
  const exporting = useRef(false);

  const forget = useCallback(() => {
    held.current = false;
    setPhrase(null);
    setPrivateKey(null);
  }, []);

  const clearPasswords = useCallback(() => {
    setPassword('');
    setRepeat('');
  }, []);

  useEffect(() => {
    if (!allowed || !words) return;
    let cancelled = false;
    (async () => {
      try {
        const store = await loadStore();
        const [has, ok] = await Promise.all([store.has(), store.isConfirmed()]);
        if (cancelled) return;
        setConfirmed(ok);
        // No stored words while this words session is active = re-entry, never "no account".
        setView(params.reenter === '1' || !has ? 'reenter' : 'main');
      } catch {
        if (!cancelled) {
          setNotice({ tone: 'error', text: FAILED_TEXT });
          setView('main');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [allowed, words, params.reenter]);

  // The words never outlive the screen, and never sit in memory while the app is in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setCovered(state === 'inactive');
      // 'background' only: the unlock prompt makes iOS report 'inactive' while we read.
      if (state !== 'background') return;
      // The share sheet itself can background the app (e.g. another app opens): never clear while exporting.
      if (!exporting.current) clearPasswords();
      if (!held.current) return;
      forget();
      setView((v) => (v === 'show' || v === 'key' || v === 'confirm' ? 'main' : v));
    });
    return () => {
      sub.remove();
      held.current = false;
    };
  }, [forget, clearPasswords]);

  /** One device unlock → the stored words (checked against this account), or null with a notice. */
  const readWords = async (): Promise<string | null> => {
    if (phrase) return phrase;
    const store = await loadStore();
    try {
      const p = await store.read(PHRASE_PROMPT);
      const check = validatePhrase(p);
      if (!check.ok || !owner || !isAddressEqual(ownerOf(check.phrase), owner)) {
        setNotice({ tone: 'error', text: WRONG_WORDS_TEXT });
        return null;
      }
      held.current = true;
      setPhrase(check.phrase);
      return check.phrase;
    } catch (e) {
      if (e instanceof PhraseUnavailableError) {
        setView('reenter');
        return null;
      }
      if (!isCancel(e)) setNotice({ tone: 'error', text: FAILED_TEXT });
      return null;
    }
  };

  const show = async () => {
    if (busy) return;
    setBusy('show');
    setNotice(null);
    try {
      if (await readWords()) setView('show');
    } finally {
      setBusy(null);
    }
  };

  const showKey = async () => {
    if (busy) return;
    setBusy('key');
    setNotice(null);
    try {
      const p = await readWords();
      if (!p) return;
      const raw = wordsFromSeed(p).account(0).getHdKey().privateKey;
      if (!raw) {
        setNotice({ tone: 'error', text: FAILED_TEXT });
        return;
      }
      setPrivateKey(bytesToHex(raw));
      setView('key');
    } finally {
      setBusy(null);
    }
  };

  const startConfirm = async () => {
    if (busy) return;
    setBusy('confirm');
    setNotice(null);
    try {
      if (await readWords()) {
        setPositions(pickConfirmPositions());
        setView('confirm');
      }
    } finally {
      setBusy(null);
    }
  };

  const onConfirmed = async () => {
    try {
      const store = await loadStore();
      await store.markConfirmed();
      setConfirmed(true);
      forget();
      setView('main');
      setNotice({ tone: 'success', text: 'Bestätigt. Deine Wörter sind dein Weg zurück.' });
    } catch {
      setNotice({ tone: 'error', text: FAILED_TEXT });
    }
  };

  const reenter = async (typed: string) => {
    if (busy || !owner) return;
    setBusy('reenter');
    setNotice(null);
    setOverwrite(false);
    try {
      if (!isAddressEqual(ownerOf(typed), owner)) {
        setNotice({ tone: 'error', text: WRONG_WORDS_TEXT });
        return;
      }
      const store = await loadStore();
      try {
        await store.write(typed);
      } catch (e) {
        if (e instanceof PhraseOverwriteError) {
          setNotice({ tone: 'error', text: e.message });
          setOverwrite(true);
        } else if (e instanceof Error && e.message === NO_BIOMETRICS_MESSAGE) {
          setNotice({ tone: 'error', text: NO_BIOMETRICS_MESSAGE });
        } else if (!isCancel(e)) {
          setNotice({ tone: 'error', text: FAILED_TEXT });
        }
        // A dismissed prompt: the typed words stay in the field.
        return;
      }
      // The person typed exactly these words: they hold them (E3: `write` reset the flag).
      await store.markConfirmed().catch(() => undefined);
      setConfirmed(await store.isConfirmed().catch(() => false));
      setView('main');
      setNotice({ tone: 'success', text: 'Deine Wörter sind wieder auf diesem Gerät gespeichert.' });
      if (params.reenter) router.setParams({ reenter: undefined });
    } catch {
      setNotice({ tone: 'error', text: FAILED_TEXT });
    } finally {
      setBusy(null);
    }
  };

  const saveBackup = async () => {
    if (busy || exporting.current) return;
    exporting.current = true;
    setBusy('export');
    setNotice(null);
    try {
      const store = await loadStore();
      const result = await exportBackup(
        { password, repeat },
        {
          phrase: store,
          pbkdf2: pbkdf2Native,
          random: randomBytes,
          now: () => new Date(),
          share: shareBackupFile,
          owner,
          onEncrypting: () => setEncrypting(true),
        },
      );
      if (result.status === 'error') {
        setNotice({ tone: 'error', text: result.message });
        // A rule problem keeps the typed passwords so they can be fixed; anything later clears them.
        if (!passwordProblem(password, repeat)) clearPasswords();
        return;
      }
      clearPasswords();
      if (result.status === 'shared') {
        setView('main');
        setNotice({ tone: 'success', text: EXPORTED_TEXT });
      }
      // 'dismissed': nothing saved, nothing to say; the person can try again.
    } catch (e) {
      clearPasswords();
      if (e instanceof PhraseUnavailableError) setView('reenter');
      else setNotice({ tone: 'error', text: FAILED_TEXT });
    } finally {
      setEncrypting(false);
      setBusy(null);
      exporting.current = false;
    }
  };

  // E4 escape, on an explicit tap only: costs one unlock prompt if the stored words are readable.
  const discard = async () => {
    if (busy) return;
    setBusy('discard');
    try {
      const store = await loadStore();
      const removed = await store.discardIfUnreadable();
      setOverwrite(false);
      setNotice(
        removed
          ? { tone: 'success', text: 'Die nicht mehr lesbaren Wörter sind entfernt. Tippe noch einmal auf „Weiter".' }
          : { tone: 'info', text: 'Die gespeicherten Wörter sind lesbar und bleiben auf diesem Gerät.' },
      );
    } catch {
      // A dismissed prompt changes nothing.
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy('delete');
    setNotice(null);
    try {
      if (!owner) return;
      const store = await loadStore();
      // The device unlock first (an unreadable item may go without it: it can never sign again);
      // words of another account are never deleted from here.
      let result: 'removed' | 'otherAccount';
      try {
        result = await removeOwnPhrase(store, owner);
      } catch (e) {
        if (!isCancel(e)) setNotice({ tone: 'error', text: FAILED_TEXT });
        return;
      }
      if (result === 'otherAccount') {
        setNotice({ tone: 'error', text: DELETE_OTHER_WORDS_MESSAGE });
        return;
      }
      forget();
      if (wallet) disconnect(wallet);
      router.replace('/' as any);
    } catch {
      setNotice({ tone: 'error', text: FAILED_TEXT });
    } finally {
      setBusy(null);
    }
  };

  if (!allowed || (words && view === 'loading')) {
    return (
      <SafeAreaView style={[passkeyStyles.container, { backgroundColor: colors.background }]}>
        <View style={passkeyStyles.center}>{allowed === false ? null : <ActivityIndicator color={colors.primary} />}</View>
      </SafeAreaView>
    );
  }

  const body = (t: string) => <Text style={[passkeyStyles.body, { color: colors.textSecondary }]}>{t}</Text>;
  const holding = view === 'show' || view === 'key' || view === 'confirm';

  return (
    <SafeAreaView style={[passkeyStyles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Meine 12 Wörter" />
      <ScrollView contentContainerStyle={passkeyStyles.content} keyboardShouldPersistTaps="handled">
        {!words ? (
          <Notice tone="info" text="Diese Seite gibt es nur für ein Konto mit 12 Wörtern." />
        ) : view === 'reenter' ? (
          <>
            {body(REENTER_TEXT)}
            <WordsInput busy={busy === 'reenter'} onValid={(p) => void reenter(p)} />
            {overwrite ? (
              <BigButton label="Nicht mehr lesbare Wörter entfernen" kind="secondary" busy={busy === 'discard'} onPress={discard} />
            ) : null}
          </>
        ) : view === 'show' ? (
          <>
            {body('Schreib die Wörter auf Papier, in dieser Reihenfolge.')}
            <WordsGrid words={(phrase ?? '').split(' ')} />
            <CopySecretButton secret={phrase ?? ''} label="Wörter kopieren" />
            {confirmed ? null : <BigButton label="Wörter bestätigen" onPress={() => void startConfirm()} />}
            <BigButton
              label="Fertig"
              kind="secondary"
              onPress={() => {
                forget();
                setView('main');
              }}
            />
          </>
        ) : view === 'key' ? (
          <>
            <Text style={[passkeyStyles.lede, { color: colors.textPrimary }]}>Privater Schlüssel</Text>
            {body(KEY_TEXT)}
            <View style={[styles.keyBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.keyText, { color: colors.textPrimary }]} selectable={false} accessibilityLabel="Privater Schlüssel">
                {privateKey ?? ''}
              </Text>
            </View>
            <CopySecretButton secret={privateKey ?? ''} label="Schlüssel kopieren" />
            <Text style={[passkeyStyles.bodySmall, { color: colors.textSecondary }]}>{KEY_HINT}</Text>
            <BigButton
              label="Fertig"
              onPress={() => {
                forget();
                setView('main');
              }}
            />
          </>
        ) : view === 'export' ? (
          <>
            <Text style={[passkeyStyles.lede, { color: colors.textPrimary }]}>Backup-Datei speichern</Text>
            {body(EXPORT_TEXT)}
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
              importantForAutofill="no"
              editable={busy !== 'export'}
              placeholder="Passwort (mindestens 10 Zeichen)"
              placeholderTextColor={colors.textTertiary}
              accessibilityLabel="Passwort"
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface }]}
            />
            <TextInput
              value={repeat}
              onChangeText={setRepeat}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
              importantForAutofill="no"
              editable={busy !== 'export'}
              placeholder="Passwort wiederholen"
              placeholderTextColor={colors.textTertiary}
              accessibilityLabel="Passwort wiederholen"
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface }]}
            />
            {encrypting ? body(ENCRYPTING_TEXT) : null}
            <BigButton
              label="Datei speichern"
              busy={busy === 'export'}
              disabled={password.length === 0 || repeat.length === 0}
              onPress={() => void saveBackup()}
            />
            <BigButton
              label="Abbrechen"
              kind="secondary"
              disabled={busy === 'export'}
              onPress={() => {
                clearPasswords();
                setNotice(null);
                setView('main');
              }}
            />
          </>
        ) : view === 'confirm' ? (
          <>
            <WordsConfirm phrase={phrase ?? ''} positions={positions} onConfirmed={() => void onConfirmed()} />
            <BigButton label="Wörter noch einmal ansehen" kind="secondary" onPress={() => setView('show')} />
          </>
        ) : (
          <>
            <Text style={[passkeyStyles.lede, { color: colors.textPrimary }]}>Deine 12 Wörter</Text>
            {body('Sie sind der Schlüssel zu deinem Konto und liegen nur auf diesem Handy. Zum Anzeigen brauchst du deine Gerätesperre.')}
            <BigButton label="Meine 12 Wörter anzeigen" busy={busy === 'show'} onPress={() => void show()} />
            <BigButton label="Privaten Schlüssel anzeigen" kind="secondary" busy={busy === 'key'} onPress={() => void showKey()} />
            {confirmed ? null : (
              <BigButton label="Wörter bestätigen" kind="secondary" busy={busy === 'confirm'} onPress={() => void startConfirm()} />
            )}
            {canShare ? (
              <BigButton
                label="Backup-Datei speichern"
                kind="secondary"
                onPress={() => {
                  if (busy) return;
                  clearPasswords();
                  setNotice(null);
                  setView('export');
                }}
              />
            ) : null}
            {confirmed ? (
              askDelete ? (
                <Card>
                  {body(DELETE_TEXT)}
                  <View style={styles.row}>
                    <BigButton label="Ja, löschen" kind="danger" busy={busy === 'delete'} onPress={() => void remove()} style={styles.flex} />
                    <BigButton label="Nein" kind="secondary" onPress={() => setAskDelete(false)} style={styles.flex} />
                  </View>
                </Card>
              ) : (
                <BigButton label="Wörter von diesem Gerät löschen" kind="secondary" onPress={() => setAskDelete(true)} />
              )
            ) : null}
          </>
        )}
        {notice ? <Notice tone={notice.tone} text={notice.text} /> : null}
      </ScrollView>
      {covered && holding ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} pointerEvents="none" />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
  keyBox: { borderWidth: 1, borderRadius: 16, padding: 16 },
  keyText: { fontFamily: fontFamily.mono, fontSize: 15, lineHeight: 22 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontFamily: fontFamily.medium, fontSize: 17 },
});
