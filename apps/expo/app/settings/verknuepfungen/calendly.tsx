import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveAccount } from 'thirdweb/react';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/context/ThemeContext';
import { fontFamily } from '@/constants/theme';
import { ChevronLeft } from '@/components/Icons';
import { connectCalendly, disconnectCalendly, fetchConnectionStatus, type ConnectionStatus } from '@/lib/booking';

const LOGO = require('@/assets/integrations/calendly.png');
const OK = '#1F9D55';

function Mark({ on, color }: { on: boolean; color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={on ? OK : color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
      <Path d={on ? 'M5 12l5 5 9-10' : 'M6 6l12 12M18 6L6 18'} />
    </Svg>
  );
}

/**
 * Verknüpfungen → Calendly: paste a personal access token, see at a glance whether the connection works
 * and what it may do (read = show free times, write = book directly in the app).
 */
export default function CalendlyConnection() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const account = useActiveAccount();
  const wallet = account?.address?.toLowerCase() ?? null;

  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    if (!wallet) return;
    setChecking(true);
    setStatus(await fetchConnectionStatus(wallet));
    setChecking(false);
  }, [wallet]);
  useEffect(() => {
    void check();
  }, [check]);

  const connect = async () => {
    if (!account || busy) return;
    setError(null);
    if (token.trim().length < 40) return setError('Bitte den ganzen Schlüssel einfügen.');
    setBusy(true);
    const r = await connectCalendly(account, token);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setToken('');
    setEditing(false);
    setStatus({ state: 'ok', access: r.data.access, eventTypes: r.data.event_types });
  };

  const disconnect = () => {
    if (!account) return;
    Alert.alert('Verbindung trennen?', 'Die Terminbuchung wird in all deinen Anzeigen ausgeschaltet.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Trennen',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          const r = await disconnectCalendly(account);
          setBusy(false);
          if (r.ok) setStatus({ state: 'none' });
          else setError(r.message);
        },
      },
    ]);
  };

  const connected = status?.state === 'ok' || status?.state === 'no_types' || status?.state === 'error';
  const works = status?.state === 'ok' || status?.state === 'no_types';
  const access = status && 'access' in status ? status.access : undefined;
  const read = works && (access?.read ?? true);
  const write = works && !!access?.write;
  const showForm = status?.state === 'none' || editing;
  const stateLabel = !status ? '' : status.state === 'none' ? 'Nicht verbunden' : works ? 'Funktioniert' : 'Fehlgeschlagen';
  const stateColor = works ? OK : status?.state === 'error' ? colors.error : colors.textSecondary;
  const accessLabel = !works ? '–' : read && write ? 'Lesen + Schreiben' : write ? 'Nur Schreiben' : read ? 'Nur Lesen' : 'Keine';

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Zurück">
          <ChevronLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Calendly</Text>
        <View style={styles.iconBtn} />
      </View>

      <KeyboardAwareScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
        enableOnAndroid
        enableAutomaticScroll
        extraScrollHeight={Platform.OS === 'ios' ? 24 : 80}
        extraHeight={120}
      >
        <View style={styles.hero}>
          <Image source={LOGO} style={styles.logo} contentFit="contain" accessible={false} />
          <Text style={[styles.lead, { color: colors.textSecondary }]}>Kunden buchen freie Termine aus deinem Calendly direkt in der App.</Text>
        </View>

        {!wallet ? (
          <Text style={[styles.lead, { color: colors.textPrimary }]}>Bitte melde dich zuerst an.</Text>
        ) : !status ? (
          <ActivityIndicator color={colors.textPrimary} style={styles.spinner} />
        ) : (
          <>
            {/* Status at a glance */}
            <View style={[styles.card, { backgroundColor: colors.surface }]}>
              <View style={styles.statusRow}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Verbindung</Text>
                <View style={styles.statusValue}>
                  <View style={[styles.dot, { backgroundColor: stateColor }]} />
                  <Text style={[styles.value, { color: colors.textPrimary }]}>{stateLabel}</Text>
                </View>
              </View>
              {connected ? (
                <>
                  <View style={[styles.sep, { backgroundColor: colors.border }]} />
                  <View style={styles.statusRow}>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>Rechte</Text>
                    <Text style={[styles.value, { color: colors.textPrimary }]}>{accessLabel}</Text>
                  </View>
                  <View style={[styles.sep, { backgroundColor: colors.border }]} />
                  <View style={styles.checkRow}>
                    <Mark on={read} color={colors.error} />
                    <Text style={[styles.checkText, { color: colors.textPrimary }]}>Freie Termine anzeigen</Text>
                  </View>
                  <View style={styles.checkRow}>
                    <Mark on={write} color={colors.error} />
                    <Text style={[styles.checkText, { color: colors.textPrimary }]}>Direkt in der App buchen</Text>
                  </View>
                  {works && !write ? (
                    <Text style={[styles.hint, { color: colors.textSecondary }]}>Ohne Schreibrecht bestätigen Kunden kurz auf der Calendly-Seite.</Text>
                  ) : null}
                  {status.state === 'no_types' ? (
                    <Text style={[styles.hint, { color: colors.textSecondary }]}>Keine aktive Termin-Art in Calendly.</Text>
                  ) : null}
                </>
              ) : null}
              {connected ? (
                <Pressable onPress={check} disabled={checking} style={[styles.checkBtn, { borderColor: colors.border }]} accessibilityRole="button">
                  {checking ? <ActivityIndicator color={colors.textPrimary} /> : <Text style={[styles.checkBtnText, { color: colors.textPrimary }]}>Verbindung prüfen</Text>}
                </Pressable>
              ) : null}
            </View>

            {showForm ? (
              <View style={styles.form}>
                <TextInput
                  value={token}
                  onChangeText={setToken}
                  placeholder="Zugangsschlüssel einfügen"
                  placeholderTextColor={colors.textTertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  multiline
                  style={[styles.input, { borderColor: colors.border, color: colors.textPrimary }]}
                  accessibilityLabel="Calendly-Zugangsschlüssel"
                />
                <Pressable onPress={() => setShowHelp((v) => !v)} accessibilityRole="button">
                  <Text style={[styles.link, { color: colors.textPrimary }]}>Wo finde ich den Schlüssel?</Text>
                </Pressable>
                {showHelp ? (
                  <View style={styles.help}>
                    <Text style={[styles.hint, { color: colors.textSecondary }]}>
                      Calendly → Integrationen → „API & Webhooks“ → Persönlichen Zugangsschlüssel erstellen. Für direktes Buchen das Recht „scheduled_events:write“ mit auswählen.
                    </Text>
                    <Pressable onPress={() => Linking.openURL('https://calendly.com/integrations/api_webhooks')} accessibilityRole="link">
                      <Text style={[styles.link, { color: colors.textPrimary }]}>Calendly öffnen</Text>
                    </Pressable>
                  </View>
                ) : null}
                {error ? <Text style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
                <Pressable onPress={connect} disabled={busy} style={[styles.primary, { backgroundColor: colors.textPrimary }]} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={colors.background} /> : <Text style={[styles.primaryText, { color: colors.background }]}>Verbinden</Text>}
                </Pressable>
                {editing ? (
                  <Pressable onPress={() => { setEditing(false); setError(null); }} style={styles.secondary} accessibilityRole="button">
                    <Text style={[styles.link, { color: colors.textPrimary }]}>Abbrechen</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <View style={styles.form}>
                {error ? <Text style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
                <Pressable onPress={() => setEditing(true)} style={[styles.outline, { borderColor: colors.textPrimary }]} accessibilityRole="button">
                  <Text style={[styles.primaryText, { color: colors.textPrimary }]}>Schlüssel ersetzen</Text>
                </Pressable>
                <Pressable onPress={disconnect} disabled={busy} style={styles.secondary} accessibilityRole="button">
                  <Text style={[styles.link, { color: colors.error }]}>Verbindung trennen</Text>
                </Pressable>
              </View>
            )}
          </>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingBottom: 8 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: fontFamily.heading, fontSize: 20 },
  content: { paddingHorizontal: 16, paddingTop: 4, gap: 16 },
  hero: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  logo: { width: 64, height: 64 },
  lead: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 21, textAlign: 'center', marginHorizontal: 16 },
  spinner: { marginTop: 24 },
  card: { borderRadius: 22, paddingHorizontal: 16, paddingVertical: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  statusValue: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  label: { fontFamily: fontFamily.regular, fontSize: 15 },
  value: { fontFamily: fontFamily.semiBold, fontSize: 15 },
  sep: { height: StyleSheet.hairlineWidth },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  checkText: { fontFamily: fontFamily.medium, fontSize: 15 },
  hint: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 18, paddingBottom: 6 },
  checkBtn: { marginVertical: 10, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  checkBtnText: { fontFamily: fontFamily.semiBold, fontSize: 15 },
  form: { gap: 12 },
  help: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, minHeight: 96, fontFamily: fontFamily.mono, fontSize: 13, textAlignVertical: 'top' },
  link: { fontFamily: fontFamily.semiBold, fontSize: 15, textDecorationLine: 'underline' },
  error: { fontFamily: fontFamily.medium, fontSize: 13, lineHeight: 18 },
  primary: { height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  outline: { height: 52, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: fontFamily.semiBold, fontSize: 16 },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
