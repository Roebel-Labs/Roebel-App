import React, { useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  useReducedMotion,
} from 'react-native-reanimated';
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

/** Typed letters fade + rise in, one Animated.Text per character. */
function AnimatedLetters({ text, color, reduce }: { text: string; color: string; reduce: boolean }) {
  return (
    <Text style={[styles.big, { color }]}>
      {Array.from(text).map((ch, i) => (
        <Animated.Text key={`${i}-${ch}`} entering={reduce ? FadeIn.duration(120) : FadeInDown.duration(220)}>
          {ch}
        </Animated.Text>
      ))}
    </Text>
  );
}

/**
 * Step 1 — Name. No input box: a huge stone placeholder "Dein Name"; tapping it turns into an
 * inline input with the same typography. Saves immediately (display name + username slug).
 * `onName` lets the wizard keep its in-memory state in sync (consent step reads it).
 */
export function NameStep({ mode, onDone, onBack, stepIndex, stepCount, onName }: StepProps & { onName?: (n: string) => void }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const { user, refreshUser } = useUser();
  // Prefilled from the profile until the person types (also when the profile arrives late).
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? user?.display_name ?? '';
  const [editing, setEditing] = useState(false);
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

  const startEditing = () => {
    setEditing(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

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

      <Pressable style={styles.field} onPress={startEditing} accessibilityRole="button" accessibilityLabel="Name eingeben">
        {!editing && !name ? (
          <Animated.Text exiting={reduce ? FadeOut : FadeOut.duration(180)} style={[styles.big, { color: PLACEHOLDER }]}>
            Dein Name
          </Animated.Text>
        ) : (
          <View>
            {/* Visible, animated letters; the real input sits on top, transparent text + visible caret. */}
            <AnimatedLetters text={name} color={colors.textPrimary} reduce={reduce} />
            {!name && <Text style={[styles.big, styles.ghost, { color: PLACEHOLDER }]}>Dein Name</Text>}
            <TextInput
              ref={inputRef}
              value={name}
              onChangeText={setName}
              onFocus={() => setEditing(true)}
              onBlur={() => !name && setEditing(false)}
              style={[styles.big, styles.input]}
              selectionColor={colors.textPrimary}
              cursorColor={colors.textPrimary}
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={40}
              multiline
              blurOnSubmit
              returnKeyType="done"
              onSubmitEditing={save}
              accessibilityLabel="Dein Name"
            />
          </View>
        )}
      </Pressable>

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
  ghost: { position: 'absolute', top: 0, left: 0 },
  input: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    color: 'transparent',
    padding: 0,
    margin: 0,
    textAlignVertical: 'top',
  },
  hint: { fontFamily: 'MonaSans-Regular', fontSize: 13, lineHeight: 18, marginTop: 12 },
});
