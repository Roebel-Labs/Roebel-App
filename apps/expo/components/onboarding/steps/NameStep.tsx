import React, { useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import { useUser } from '@/context/UserContext';
import { updateUserOnboarding } from '@/lib/supabase-users';
import { ensureUniqueUsernameSlug, slugifyDisplayName } from '@/lib/username-slug';
import { StepShell, StepTitle, type StepProps } from '@/components/onboarding/StepShell';

// Display names: letters (incl. ä/ö/ü/ß), spaces, hyphens, apostrophes.
// Must start with a letter. 2–40 chars total.
const DISPLAY_NAME_REGEX = /^\p{L}[\p{L}\p{M}'\- ]{1,39}$/u;
const BIG = 48;
const PLACEHOLDER = '#D6D3D1';

/**
 * Step 1 — Name. No input box: a huge stone placeholder "Dein Name"; tapping it turns into an
 * inline input with the same typography. Saves immediately (display name + username slug).
 * `onName` lets the wizard keep its in-memory state in sync (consent step reads it).
 */
export function NameStep({ mode, onDone, onBack, stepIndex, stepCount, onName }: StepProps & { onName?: (n: string) => void }) {
  const { colors } = useTheme();
  const { user, refreshUser } = useUser();
  // Prefilled from the profile until the person types (also when the profile arrives late).
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? user?.display_name ?? '';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<TextInput>(null);

  const trimmed = name.replace(/\s+/g, ' ').trim();
  const valid = DISPLAY_NAME_REGEX.test(trimmed);
  const showHint = trimmed.length > 0 && !valid;

  const save = async () => {
    if (!valid || saving) return;
    Keyboard.dismiss();
    onName?.(trimmed);
    if (!user?.wallet_address) {
      onDone();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let username: string | undefined;
      if (!user.username) {
        // users.username_length CHECK requires 3-30 chars; an existing username is never replaced.
        const slug = await ensureUniqueUsernameSlug(slugifyDisplayName(trimmed), user.wallet_address).catch(() => '');
        if (slug.length >= 3) username = slug;
      }
      await updateUserOnboarding(user.wallet_address, { displayName: trimmed, username });
      await refreshUser();
      onDone();
    } catch {
      setError('Dein Name konnte nicht gespeichert werden. Bitte versuche es erneut.');
    } finally {
      setSaving(false);
    }
  };

  const focusInput = () => inputRef.current?.focus();

  return (
    <StepShell
      mode={mode}
      editTitle="Name"
      stepIndex={stepIndex}
      stepCount={stepCount}
      onBack={onBack}
      onNext={save}
      nextDisabled={!valid}
      busy={saving}
      onSkip={mode === 'wizard' ? () => { onName?.(''); onDone(); } : undefined}
    >
      <StepTitle>Wie heißt du?</StepTitle>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>
        So erkennen dich andere. Du kannst ihn später jederzeit ändern.
      </Text>

      {/* The big text IS the input: grey "Dein Name" placeholder, tap and type in the same type size.
          (Per-letter Animated.Text spans nested in <Text> crashed on Android — layout animations need
          real views — so the field animates as a whole instead.) */}
      <View>
        <Pressable style={styles.field} onPress={focusInput} accessibilityRole="button" accessibilityLabel="Name eingeben">
          <TextInput
            ref={inputRef}
            value={name}
            onChangeText={setName}
            placeholder="Dein Name"
            placeholderTextColor={PLACEHOLDER}
            style={[styles.big, styles.input, { color: colors.textPrimary }]}
            selectionColor={colors.textPrimary}
            cursorColor={colors.textPrimary}
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={40}
            multiline
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            onSubmitEditing={save}
            accessibilityLabel="Dein Name"
          />
        </Pressable>
      </View>

      {showHint && (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          Buchstaben, Leerzeichen, Bindestrich oder Apostroph, 2–40 Zeichen.
        </Text>
      )}
      {error && <Text style={[styles.hint, { color: colors.error }]}>{error}</Text>}
    </StepShell>
  );
}

const styles = StyleSheet.create({
  sub: { fontFamily: 'MonaSans-Regular', fontSize: 15, lineHeight: 21, marginTop: 8 },
  field: { marginTop: 40, minHeight: BIG * 2.4 },
  big: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: BIG, lineHeight: BIG * 1.08, letterSpacing: -0.5 },
  input: {
    padding: 0,
    margin: 0,
    textAlignVertical: 'top',
  },
  hint: { fontFamily: 'MonaSans-Regular', fontSize: 13, lineHeight: 18, marginTop: 12 },
});
