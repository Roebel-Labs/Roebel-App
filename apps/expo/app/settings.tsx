import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Linking, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useActiveAccount, useActiveWallet, useDisconnect } from 'thirdweb/react';
import { useTheme } from '@/context/ThemeContext';
import { useVerificationContext } from '@/context/VerificationContext';
import { useDeveloperMode } from '@/context/DeveloperModeContext';
import { useUser } from '@/context/UserContext';
import type { PreferredRole } from '@/context/WelcomeWizardContext';
import { CustomToggle } from '@/components/consent/CustomToggle';
import { updateUserOnboarding } from '@/lib/supabase-users';
import { deleteUserAccount, DeleteAccountError } from '@/lib/supabase-account-deletion';
import { useSettingsKind } from '@/components/passkey/useSettingsKind';
import { passkeySessionOf } from '@/lib/passkey/active';
import { isWordsOwner, type PasskeySession } from '@/lib/passkey/session';
import { fetchChatSuiteEnabled } from '@/lib/supabase-app-settings';
import * as Updates from 'expo-updates';
import BottomDrawer from '@/components/BottomDrawer';
import InstallAppCard from '@/components/InstallAppCard';
import ChevronLeftIcon from '@/assets/icons/chevron-left.svg';
import CheckIcon from '@/assets/icons/check.svg';
import { THEME_OPTIONS } from '@/constants/theme-options';

const DATENSCHUTZ_URL = 'https://www.roebel.app/datenschutz';
const REVOKE_MEMBERSHIP_URL = 'https://www.roebel.app/app/verifizierung/widerrufen';

type SectionProps = {
  title: string;
  children: React.ReactNode;
  colors: ReturnType<typeof useTheme>['colors'];
};

function Section({ title, children, colors }: SectionProps) {
  return (
    <View style={styles.sectionContainer}>
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{title}</Text>
      <View style={[styles.sectionContent, { backgroundColor: colors.surface }]}>
        {children}
      </View>
    </View>
  );
}

type ThemeOptionProps = {
  label: string;
  description?: string;
  isSelected: boolean;
  onPress: () => void;
  isLast?: boolean;
  colors: ReturnType<typeof useTheme>['colors'];
};

function ThemeOption({ label, description, isSelected, onPress, isLast, colors }: ThemeOptionProps) {
  return (
    <Pressable
      style={[
        styles.themeOptionRow,
        !isLast ? { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary } : undefined,
      ]}
      onPress={onPress}
    >
      <View style={styles.themeOptionTextContainer}>
        <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>{label}</Text>
        {description && (
          <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
            {description}
          </Text>
        )}
      </View>
      {isSelected && <CheckIcon width={20} height={20} color={colors.primary} />}
    </Pressable>
  );
}

const themeOptions = THEME_OPTIONS;

// Same options and copy as the onboarding role screen (app/welcome/role.tsx).
const roleOptions: { value: PreferredRole; label: string; desc: string }[] = [
  { value: 'buerger', label: 'Bürger:in', desc: 'Ich wohne in Röbel.' },
  { value: 'tourist', label: 'Besucher:in', desc: 'Ich besuche Röbel.' },
  {
    value: 'organisation',
    label: 'Organisation',
    desc: 'Ich führe ein Unternehmen oder einen Verein in Röbel.',
  },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { preference, setPreference, colors } = useTheme();
  const { hasAnyNFT, hasCitizenNFT, hasAttesterNFT } = useVerificationContext();
  const activeAccount = useActiveAccount();
  const activeWallet = useActiveWallet();
  const { disconnect } = useDisconnect();
  const { isDeveloperMode, toggleDeveloperMode } = useDeveloperMode();
  const { user, refreshUser } = useUser();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showMembershipMenu, setShowMembershipMenu] = useState(false);
  const [showRoleMenu, setShowRoleMenu] = useState(false);
  const [isSavingRole, setIsSavingRole] = useState(false);

  // The bots (Mecky chat suite) are not released yet: remote flag + non-production channel,
  // the same gate the former profile card had. Moved here off the profile on 2026-11-05.
  const [showBots, setShowBots] = useState(false);
  useEffect(() => {
    let onChannel = false;
    try {
      onChannel = Updates.channel !== 'production';
    } catch {
      onChannel = false;
    }
    if (!onChannel) return;
    let cancelled = false;
    fetchChatSuiteEnabled()
      .then((ok) => {
        if (!cancelled) setShowBots(ok);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Passkey settings row: which screen (if any) applies to this device (lib/passkey/settings-kind.ts).
  const { kind: passkeyKind } = useSettingsKind();
  const showPasskey = passkeyKind === 'sovereign' || passkeyKind === 'migration';
  // A 12-word account has no passkey: the row is named after what it holds (preflight E8).
  const wordsSession = isWordsOwner(passkeySessionOf<PasskeySession>(activeAccount));

  const canRequestAttester = hasCitizenNFT && !hasAttesterNFT;
  const currentRoleLabel =
    roleOptions.find((role) => role.value === user?.preferred_role)?.label ?? 'Nicht festgelegt';

  const handleSelectRole = async (role: PreferredRole) => {
    if (!user?.wallet_address || isSavingRole) return;
    if (role === user.preferred_role) {
      setShowRoleMenu(false);
      return;
    }
    setIsSavingRole(true);
    try {
      await updateUserOnboarding(user.wallet_address, { preferredRole: role });
      await refreshUser();
      setShowRoleMenu(false);
    } catch (err) {
      console.error('Failed to update preferred role', err);
      Alert.alert('Fehler', 'Deine Rolle konnte nicht geändert werden. Bitte versuche es erneut.');
    } finally {
      setIsSavingRole(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!activeAccount || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteUserAccount(activeAccount);
      if (activeWallet) {
        disconnect(activeWallet);
      }
      setShowDeleteConfirm(false);
      router.replace('/');
    } catch (err) {
      console.error('Account deletion failed', err);
      const message =
        err instanceof DeleteAccountError
          ? err.message
          : 'Dein Konto konnte nicht gelöscht werden. Bitte versuche es erneut.';
      Alert.alert('Fehler beim Löschen', message);
      setIsDeleting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <ChevronLeftIcon width={24} height={24} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Einstellungen</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView style={styles.flex1} showsVerticalScrollIndicator={false}>
        <InstallAppCard />
        {user && (
          <Section title="ROLLE" colors={colors}>
            <Pressable style={styles.themeOptionRow} onPress={() => setShowRoleMenu(true)}>
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                  Rolle ändern
                </Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  {`Aktuell: ${currentRoleLabel}. Bestimmt, welche Funktionen dir angezeigt werden.`}
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          </Section>
        )}

        <Section title="ERSCHEINUNGSBILD" colors={colors}>
          {themeOptions.map((option, index) => (
            <ThemeOption
              key={option.value}
              label={option.label}
              description={option.description}
              isSelected={preference === option.value}
              onPress={() => setPreference(option.value)}
              isLast={false}
              colors={colors}
            />
          ))}
          <Pressable style={styles.themeOptionRow} onPress={() => router.push('/settings/widget' as any)}>
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>Widget</Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Mini Apps auf dem Homescreen
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
          </Pressable>
        </Section>

        <Section title="BENACHRICHTIGUNGEN" colors={colors}>
          <Pressable
            style={styles.themeOptionRow}
            onPress={() => router.push('/notifications/settings' as any)}
          >
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                Pushnachrichten
              </Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Benachrichtigungen zu Veranstaltungen, Nachrichten und Beiträgen verwalten.
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
          </Pressable>
        </Section>

        <Section title="WALLET" colors={colors}>
          <Pressable
            style={[
              styles.themeOptionRow,
              { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary },
            ]}
            onPress={() => router.push('/wallet' as any)}
          >
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                Wallet anzeigen
              </Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Guthaben, Token und Sammlerstücke ansehen, senden und empfangen.
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
          </Pressable>
          <Pressable
            style={[
              styles.themeOptionRow,
              { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary },
            ]}
            onPress={() => router.push((wordsSession ? '/settings/my-words' : '/settings/reveal-key') as any)}
          >
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                {wordsSession ? '12 Wörter & Privatschlüssel' : 'Privatschlüssel anzeigen'}
              </Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Nur mit biometrischer Bestätigung sichtbar.
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
          </Pressable>
          <Pressable
            style={[
              styles.themeOptionRow,
              showPasskey ? { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary } : undefined,
            ]}
            onPress={() => router.push('/settings/nostr' as any)}
          >
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                Nostr-Identität
              </Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Deine öffentlichen Beiträge gehören dir — auch außerhalb dieser App.
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
          </Pressable>
          {showPasskey ? (
            <Pressable
              style={styles.themeOptionRow}
              onPress={() => router.push('/settings/passkey' as any)}
            >
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                  {wordsSession ? 'Konto & Wiederherstellung' : 'Passkey & Wiederherstellung'}
                </Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  {passkeyKind === 'sovereign'
                    ? 'Dein unabhängiges Konto absichern.'
                    : 'Passkey als zusätzlichen Verwalter deines Kontos einrichten.'}
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          ) : null}
        </Section>

        {hasAnyNFT ? (
          <Section title="MITGLIEDSCHAFT" colors={colors}>
            <Pressable
              style={styles.themeOptionRow}
              onPress={() => setShowMembershipMenu(true)}
            >
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                  Mitgliedschaft verwalten
                </Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  {canRequestAttester
                    ? 'Bescheiniger beantragen oder Mitgliedschaft entziehen.'
                    : 'Entziehung im Browser beantragen — eigene Rolle oder anderes Mitglied.'}
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          </Section>
        ) : null}

        {showBots ? (
          <Section title="BOTS" colors={colors}>
            <Pressable style={styles.themeOptionRow} onPress={() => router.push('/chat' as any)}>
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>Deine Bots</Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  Mecky und die anderen Agenten: Chats öffnen und neue Fragen stellen.
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          </Section>
        ) : null}

        <Section title="FOLGEN" colors={colors}>
          <Pressable
            style={styles.themeOptionRow}
            onPress={() => router.push('/settings/follows' as any)}
          >
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                Folgen & Stummschalten
              </Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Konten, denen du folgst, und stummgeschaltete Konten verwalten.
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
          </Pressable>
        </Section>

        <Section title="DATENSCHUTZ" colors={colors}>
          <Pressable
            style={[
              styles.themeOptionRow,
              { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary },
            ]}
            onPress={() => router.push('/settings/consent' as any)}
          >
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                Datenschutz anpassen
              </Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Statistik, Mecky-KI, Karten und mehr einzeln steuern.
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
          </Pressable>
          <Pressable
            style={styles.themeOptionRow}
            onPress={() => {
              Linking.openURL(DATENSCHUTZ_URL).catch(() => {});
            }}
          >
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                Datenschutzerklärung
              </Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Vollständige Erklärung im Browser öffnen.
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textTertiary }]}>↗</Text>
          </Pressable>
        </Section>

        <Section title="ENTWICKLER" colors={colors}>
          <View
            style={[
              styles.themeOptionRow,
              isDeveloperMode
                ? { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary }
                : undefined,
            ]}
          >
            <View style={styles.themeOptionTextContainer}>
              <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                Entwicklermodus
              </Text>
              <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                Eigene Mini-Apps per URL in der App testen.
              </Text>
            </View>
            <CustomToggle value={isDeveloperMode} onChange={() => toggleDeveloperMode()} />
          </View>
          {isDeveloperMode && (
            <Pressable
              style={[styles.themeOptionRow, { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary }]}
              onPress={() => router.push('/settings/dev-mini-app' as any)}
            >
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                  Mini-App Vorschau
                </Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  URL eingeben und im Mini-App-Host öffnen.
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          )}
          {isDeveloperMode && (
            <Pressable
              style={[styles.themeOptionRow, { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary }]}
              onPress={() => router.push('/settings/dev-elli-map' as any)}
            >
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                  Elli 3D-Karte testen
                </Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  3D-Karte mit fahrendem Elli-Auto – nur Testdaten.
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          )}
          {isDeveloperMode && (
            <Pressable
              style={[styles.themeOptionRow, { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary }]}
              onPress={() => router.push('/settings/dev-voice' as any)}
            >
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                  Sprachassistent testen
                </Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  Mit Mecky sprechen statt tippen – Testversion.
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          )}
          {isDeveloperMode && (
            <Pressable
              style={[styles.themeOptionRow, { borderBottomWidth: 1, borderBottomColor: colors.borderSecondary }]}
              onPress={() => router.push('/welcome' as any)}
            >
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                  Onboarding durchspielen
                </Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  Alle Schritte mit diesem Konto erneut durchlaufen – vorhandene Angaben bleiben vorausgefüllt.
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          )}
          {isDeveloperMode && (
            <Pressable style={styles.themeOptionRow} onPress={() => router.push('/live/testlauf' as any)}>
              <View style={styles.themeOptionTextContainer}>
                <Text style={[styles.themeOptionLabel, { color: colors.textPrimary }]}>
                  Livestream testen
                </Text>
                <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                  Öffnet einen Test-Livestream mit allen Funktionen – nichts hier ist echt.
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
            </Pressable>
          )}
        </Section>

        {activeAccount && (
          <View style={styles.sectionContainer}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>KONTO</Text>
            <View style={[styles.sectionContent, { backgroundColor: colors.surface }]}>
              <Pressable style={styles.themeOptionRow} onPress={() => setShowDeleteConfirm(true)}>
                <View style={styles.themeOptionTextContainer}>
                  <Text style={[styles.themeOptionLabel, { color: colors.error }]}>
                    Konto löschen
                  </Text>
                  <Text style={[styles.themeOptionDescription, { color: colors.textSecondary }]}>
                    Dein Konto und alle dazugehörigen Daten werden unwiderruflich gelöscht.
                  </Text>
                </View>
                <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
              </Pressable>
            </View>
          </View>
        )}

        <View style={styles.footerNote}>
          <Text style={[styles.footerNoteText, { color: colors.textTertiary }]}>
            Im Modus „System" passt sich die App automatisch an die Einstellungen Ihres Geräts an.
          </Text>
        </View>

        <Pressable
          style={styles.restoreLogRow}
          onPress={() => router.push('/settings/restore-log' as any)}
          accessibilityRole="button"
        >
          <Text style={[styles.footerNoteText, { color: colors.textTertiary }]}>Anmelde-Protokoll</Text>
          <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
        </Pressable>

        <View style={styles.bottomSpacer} />
      </ScrollView>

      <BottomDrawer
        visible={showMembershipMenu}
        onClose={() => setShowMembershipMenu(false)}
      >
        <View style={membershipStyles.body}>
          <Text style={[membershipStyles.title, { color: colors.textPrimary }]}>
            Mitgliedschaft verwalten
          </Text>

          {canRequestAttester && (
            <Pressable
              onPress={() => {
                setShowMembershipMenu(false);
                router.push('/verification/request-attester/form' as any);
              }}
              style={[membershipStyles.option, { borderColor: colors.borderSecondary }]}
            >
              <Text style={[membershipStyles.optionLabel, { color: colors.textPrimary }]}>
                Bescheiniger beantragen
              </Text>
              <Text style={[membershipStyles.optionDesc, { color: colors.textSecondary }]}>
                Werde Bescheiniger und hilf bei der Verifizierung neuer Mitglieder.
              </Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              setShowMembershipMenu(false);
              openBrowserAsync(REVOKE_MEMBERSHIP_URL).catch(() => {});
            }}
            style={[membershipStyles.option, { borderColor: colors.borderSecondary }]}
          >
            <Text style={[membershipStyles.optionLabel, { color: colors.textPrimary }]}>
              Mitgliedschaft entziehen
            </Text>
            <Text style={[membershipStyles.optionDesc, { color: colors.textSecondary }]}>
              Entziehung beantragen — eigene Rolle oder anderes Mitglied.
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setShowMembershipMenu(false)}
            style={[membershipStyles.cancel, { paddingBottom: 12 }]}
          >
            <Text style={[membershipStyles.cancelText, { color: colors.textSecondary }]}>
              Abbrechen
            </Text>
          </Pressable>
        </View>
      </BottomDrawer>

      <BottomDrawer
        visible={showRoleMenu}
        onClose={() => !isSavingRole && setShowRoleMenu(false)}
      >
        <View style={roleStyles.body}>
          <Text style={[roleStyles.title, { color: colors.textPrimary }]}>
            Was trifft auf dich zu?
          </Text>
          <Text style={[roleStyles.subtitle, { color: colors.textSecondary }]}>
            Wir zeigen dir passende Funktionen. Du kannst die Auswahl jederzeit ändern.
          </Text>

          {roleOptions.map((role) => {
            const selected = user?.preferred_role === role.value;
            return (
              <Pressable
                key={role.value}
                disabled={isSavingRole}
                onPress={() => handleSelectRole(role.value)}
                style={[
                  roleStyles.option,
                  {
                    borderColor: selected ? colors.primary : colors.borderSecondary,
                    opacity: isSavingRole && !selected ? 0.6 : 1,
                  },
                ]}
              >
                <View style={roleStyles.optionText}>
                  <Text style={[roleStyles.optionLabel, { color: colors.textPrimary }]}>
                    {role.label}
                  </Text>
                  <Text style={[roleStyles.optionDesc, { color: colors.textSecondary }]}>
                    {role.desc}
                  </Text>
                </View>
                {selected && <CheckIcon width={20} height={20} color={colors.primary} />}
              </Pressable>
            );
          })}

          {user?.is_verified_citizen ? (
            <Text style={[roleStyles.note, { color: colors.textTertiary }]}>
              Deine Bürger-Verifizierung bleibt von der Auswahl unberührt.
            </Text>
          ) : null}

          {isSavingRole && (
            <View style={roleStyles.savingRow}>
              <ActivityIndicator size="small" color={colors.textSecondary} />
              <Text style={[roleStyles.savingText, { color: colors.textSecondary }]}>
                Wird gespeichert…
              </Text>
            </View>
          )}

          <Pressable
            onPress={() => !isSavingRole && setShowRoleMenu(false)}
            style={[roleStyles.cancel, { paddingBottom: 12 }]}
          >
            <Text style={[roleStyles.cancelText, { color: colors.textSecondary }]}>
              Abbrechen
            </Text>
          </Pressable>
        </View>
      </BottomDrawer>

      <BottomDrawer
        visible={showDeleteConfirm}
        onClose={() => !isDeleting && setShowDeleteConfirm(false)}
      >
        <View style={deleteStyles.body}>
          <Text style={[deleteStyles.title, { color: colors.textPrimary }]}>
            Konto wirklich löschen?
          </Text>
          <Text style={[deleteStyles.text, { color: colors.textSecondary }]}>
            Dein Konto, deine Beiträge, Bewertungen und alle alleinigen Organisationskonten werden
            dauerhaft gelöscht. Diese Aktion kann nicht rückgängig gemacht werden.
          </Text>

          <Pressable
            onPress={handleDeleteAccount}
            disabled={isDeleting}
            style={({ pressed }) => [
              deleteStyles.confirmDelete,
              { opacity: isDeleting || pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={deleteStyles.confirmDeleteText}>
              {isDeleting ? 'Wird gelöscht…' : 'Endgültig löschen'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => !isDeleting && setShowDeleteConfirm(false)}
            style={[deleteStyles.cancel, { paddingBottom: 12 }]}
          >
            <Text style={[deleteStyles.cancelText, { color: colors.textSecondary }]}>
              Abbrechen
            </Text>
          </Pressable>
        </View>
      </BottomDrawer>
    </SafeAreaView>
  );
}

const roleStyles = StyleSheet.create({
  body: { gap: 12, paddingTop: 4 },
  title: { fontSize: 18, fontFamily: 'MonaSans-Bold' },
  subtitle: { fontSize: 14, fontFamily: 'MonaSans-Regular', lineHeight: 20, marginBottom: 4 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  optionText: { flex: 1 },
  optionLabel: { fontSize: 15, fontFamily: 'MonaSans-SemiBold' },
  optionDesc: { fontSize: 13, fontFamily: 'MonaSans-Regular', lineHeight: 18, marginTop: 2 },
  note: { fontSize: 13, fontFamily: 'MonaSans-Regular', lineHeight: 18 },
  savingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  savingText: { fontSize: 13, fontFamily: 'MonaSans-Regular' },
  cancel: { alignItems: 'center', paddingTop: 6 },
  cancelText: { fontSize: 15, fontFamily: 'MonaSans-Medium' },
});

const membershipStyles = StyleSheet.create({
  body: { gap: 12, paddingTop: 4 },
  title: { fontSize: 18, fontFamily: 'MonaSans-Bold', marginBottom: 4 },
  option: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  optionLabel: { fontSize: 15, fontFamily: 'MonaSans-SemiBold' },
  optionDesc: { fontSize: 13, fontFamily: 'MonaSans-Regular', lineHeight: 18, marginTop: 2 },
  cancel: { alignItems: 'center', paddingTop: 6 },
  cancelText: { fontSize: 15, fontFamily: 'MonaSans-Medium' },
});

const deleteStyles = StyleSheet.create({
  body: { gap: 12, paddingTop: 4 },
  title: { fontSize: 18, fontFamily: 'MonaSans-Bold' },
  text: { fontSize: 14, fontFamily: 'MonaSans-Regular', lineHeight: 20, marginBottom: 4 },
  confirmDelete: {
    backgroundColor: '#EF4444',
    height: 52,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmDeleteText: { color: '#FFFFFF', fontSize: 15, fontFamily: 'MonaSans-SemiBold' },
  cancel: { alignItems: 'center', paddingTop: 6 },
  cancelText: { fontSize: 15, fontFamily: 'MonaSans-Medium' },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex1: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: 'MonaSansSemiCondensed-Medium',
  },
  headerSpacer: {
    width: 40,
  },
  sectionContainer: {
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: 'MonaSansSemiCondensed-Medium',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  sectionContent: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  themeOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  themeOptionTextContainer: {
    flex: 1,
    marginRight: 12,
  },
  themeOptionLabel: {
    fontSize: 15,
    fontFamily: 'MonaSans-Medium',
  },
  themeOptionDescription: {
    fontSize: 13,
    fontFamily: 'MonaSans-Regular',
    marginTop: 2,
  },
  footerNote: {
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  footerNoteText: {
    fontSize: 13,
    fontFamily: 'MonaSans-Regular',
    lineHeight: 18,
  },
  restoreLogRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomSpacer: {
    height: 40,
  },
  chevron: {
    fontSize: 18,
    fontFamily: 'MonaSans-Regular',
  },
});
