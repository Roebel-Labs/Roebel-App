import React, { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';

export type StepMode = 'wizard' | 'edit';

/** Props every onboarding step component takes (wizard screen or Profil → Mein Ort editing). */
export interface StepProps {
  mode: StepMode;
  /** Saved — go to the next step (wizard) or back (edit). */
  onDone: () => void;
  onBack: () => void;
  stepIndex?: number;
  stepCount?: number;
}

interface ShellProps {
  mode: StepMode;
  /** Header title in edit mode ("Geburtstag", …). */
  editTitle: string;
  stepIndex?: number;
  stepCount?: number;
  onBack: () => void;
  onNext: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  busy?: boolean;
  /** Optional steps: "Überspringen" text under the CTA (wizard only). */
  onSkip?: () => void;
  children: React.ReactNode;
  contentStyle?: ViewStyle;
  /** Full-bleed content (maps): no horizontal padding. */
  bleed?: boolean;
}

function Dot({ active, done }: { active: boolean; done: boolean }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const w = useSharedValue(active ? 22 : 6);
  useEffect(() => {
    w.value = reduce ? (active ? 22 : 6) : withTiming(active ? 22 : 6, { duration: 260 });
  }, [active, reduce, w]);
  const style = useAnimatedStyle(() => ({ width: w.value }));
  return (
    <Animated.View
      style={[styles.dot, style, { backgroundColor: active || done ? colors.primary : colors.borderSecondary }]}
    />
  );
}

/**
 * Shared frame for the Ortis onboarding steps: round back button, step dots, one black
 * "Weiter" CTA (+ "Überspringen" text for optional steps). In edit mode (Profil → Mein Ort &
 * Interessen) it becomes a plain header with title and "Fertig" — no dots, no footer.
 */
export function StepShell({
  mode,
  editTitle,
  stepIndex = 0,
  stepCount = 0,
  onBack,
  onNext,
  nextLabel = 'Weiter',
  nextDisabled,
  busy,
  onSkip,
  children,
  contentStyle,
  bleed,
}: ShellProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const edit = mode === 'edit';

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          style={[styles.backCircle, { borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel="Zurück"
        >
          <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
        </Pressable>
        {edit ? (
          <Text style={[styles.editTitle, { color: colors.textPrimary }]} numberOfLines={1}>
            {editTitle}
          </Text>
        ) : (
          <View style={styles.dots} accessibilityLabel={`Schritt ${stepIndex + 1} von ${stepCount}`}>
            {Array.from({ length: stepCount }, (_, i) => (
              <Dot key={i} active={i === stepIndex} done={i < stepIndex} />
            ))}
          </View>
        )}
        {edit ? (
          <Pressable
            onPress={onNext}
            disabled={nextDisabled || busy}
            hitSlop={8}
            style={styles.doneButton}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator size="small" color={colors.textPrimary} />
            ) : (
              <Text style={[styles.doneText, { color: nextDisabled ? colors.textTertiary : colors.textPrimary }]}>
                Fertig
              </Text>
            )}
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      <View style={[styles.content, !bleed && styles.contentPadded, contentStyle]}>{children}</View>

      {!edit && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
          <Pressable
            onPress={onNext}
            disabled={nextDisabled || busy}
            style={[styles.cta, { backgroundColor: colors.primary }, (nextDisabled || busy) && styles.ctaDisabled]}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <Text style={[styles.ctaText, { color: colors.primaryForeground }]}>{nextLabel}</Text>
            )}
          </Pressable>
          {onSkip ? (
            <Pressable onPress={onSkip} style={styles.skip} accessibilityRole="button" hitSlop={6}>
              <Text style={[styles.skipText, { color: colors.textSecondary }]}>Überspringen</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      {edit && <View style={{ height: insets.bottom }} />}
    </View>
  );
}

/** Small uppercase label used above the big step values ("GEBOREN AM", "BUNDESLAND"). */
export function StepLabel({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.label, { color: colors.textSecondary }]}>{children}</Text>;
}

export function StepTitle({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.title, { color: colors.textPrimary }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  backCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
  headerSpacer: { width: 40 },
  editTitle: { flex: 1, textAlign: 'center', fontFamily: 'MonaSans-SemiBold', fontSize: 16, marginHorizontal: 8 },
  doneButton: { minWidth: 56, height: 40, alignItems: 'flex-end', justifyContent: 'center' },
  doneText: { fontFamily: 'MonaSans-SemiBold', fontSize: 16 },
  content: { flex: 1 },
  contentPadded: { paddingHorizontal: 24 },
  footer: { paddingHorizontal: 24, paddingTop: 12 },
  cta: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  ctaDisabled: { opacity: 0.35 },
  ctaText: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 17 },
  skip: { alignSelf: 'center', paddingVertical: 12 },
  skipText: { fontFamily: 'MonaSans-Medium', fontSize: 15, textDecorationLine: 'underline' },
  label: { fontFamily: 'MonaSans-SemiBold', fontSize: 12, letterSpacing: 1.6, textTransform: 'uppercase' },
  title: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 30, lineHeight: 34, marginTop: 8 },
});
