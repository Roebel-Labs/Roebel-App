import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { useActiveAccount } from 'thirdweb/react';
import { useTheme } from '@/context/ThemeContext';
import { useSnackbar } from '@/context/SnackbarContext';
import { useRequireAuth } from '@/context/AuthGateContext';
import { fontFamily } from '@/constants/theme';
import { agentOf, claimInfo, claimStart, waitingQuestions } from '@/lib/organiser-profiles';

type Props = {
  accountId: string;
  accountName: string;
  agentCharacter: string | null | undefined;
  /** Opens a DM with the profile; the agent answers there. */
  onMessage?: () => void;
};

/**
 * Shown on auto-created organiser profiles (claim_status 'unclaimed'): who looks after the profile (an AI agent
 * with a character name and picture, never the organisation itself), how many questions wait, and
 * "Bist du das? Profil übernehmen" for the real organiser.
 */
export default function UnclaimedOrganiserCard({ accountId, accountName, agentCharacter, onMessage }: Props) {
  const { colors } = useTheme();
  const { showSnackbar } = useSnackbar();
  const requireAuth = useRequireAuth();
  const signer = useActiveAccount();
  const agent = agentOf(agentCharacter);
  const [waiting, setWaiting] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    waitingQuestions(accountId).then(setWaiting).catch(() => {});
  }, [accountId]);

  const startClaim = () =>
    requireAuth(async () => {
      if (!signer) return;
      setBusy(true);
      const info = await claimInfo(signer, accountId);
      setBusy(false);
      if (!info.ok) {
        showSnackbar({ message: info.message || 'Das hat nicht geklappt.', duration: 4000 });
        return;
      }
      if (!info.data.claimable || !info.data.masked_email) {
        Alert.alert(
          'Profil übernehmen',
          `Für ${accountName} kennen wir noch keine veröffentlichte E-Mail-Adresse. Schreib uns an support@roebel.app, dann helfen wir weiter.`,
        );
        return;
      }
      Alert.alert(
        'Profil übernehmen',
        `Wir schicken einen Bestätigungslink an die Adresse, die ${accountName} auf der eigenen Website veröffentlicht: ${info.data.masked_email}`,
        [
          { text: 'Abbrechen', style: 'cancel' },
          {
            text: 'Link senden',
            onPress: async () => {
              setBusy(true);
              const res = await claimStart(signer, accountId);
              setBusy(false);
              if (!res.ok) {
                showSnackbar({ message: res.message || 'Die E-Mail konnte nicht gesendet werden.', duration: 4000 });
                return;
              }
              setSentTo(res.data.masked_email);
            },
          },
        ],
      );
    });

  return (
    <View style={[styles.card, { borderColor: colors.border }]}>
      <View style={styles.agentRow}>
        <Image source={{ uri: agent.imageUrl }} style={styles.agentImage} contentFit="contain" />
        <View style={styles.agentText}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {agent.name} kümmert sich um dieses Profil
          </Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Automatisch erstellt aus öffentlich angekündigten Veranstaltungen. {agent.name} ist{' '}
            {agent.feminine ? 'eine KI-Assistentin' : 'ein KI-Assistent'} und beantwortet Fragen, bis {accountName} das
            Profil selbst übernimmt.
          </Text>
        </View>
      </View>

      {onMessage ? (
        <Pressable onPress={onMessage} style={({ pressed }) => [styles.secondary, { borderColor: colors.border }, pressed && styles.pressed]}>
          <Text style={[styles.secondaryLabel, { color: colors.textPrimary }]}>{agent.name} eine Frage stellen</Text>
        </Pressable>
      ) : null}

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      {sentTo ? (
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Link gesendet an {sentTo}. Öffne ihn, um das Profil zu übernehmen.
        </Text>
      ) : (
        <Pressable onPress={startClaim} disabled={busy} style={({ pressed }) => [styles.claimRow, pressed && styles.pressed]} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={[styles.claimTitle, { color: colors.textPrimary }]}>Bist du das? Profil übernehmen</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              {waiting > 0
                ? `${waiting} ${waiting === 1 ? 'Frage wartet' : 'Fragen warten'} auf eine Antwort von euch.`
                : 'Eigene Veranstaltungen, Nachrichten und später Ticketverkauf.'}
            </Text>
          </View>
          {busy ? <ActivityIndicator color={colors.textSecondary} /> : null}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
    marginTop: 12,
  },
  agentRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  agentImage: {
    width: 56,
    height: 56,
  },
  agentText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontFamily: fontFamily.semiBold,
  },
  body: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamily.regular,
  },
  secondary: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryLabel: {
    fontSize: 14,
    fontFamily: fontFamily.medium,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  claimRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  claimTitle: {
    fontSize: 15,
    fontFamily: fontFamily.semiBold,
  },
  pressed: {
    opacity: 0.7,
  },
});
