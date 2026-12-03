/**
 * "Deine Wallet wird erstellt": twelve cells (one per word) light up one after another, in a
 * loop, while the words and the account are being made. Flat Ortis look: bordered cells on the
 * surface tone, the dot in the primary colour. Reduced motion: all dots shown, no loop.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';

const CELLS = 12;
const STEP_MS = 140;
const CYCLE_MS = CELLS * STEP_MS + 600;
// A fixed shuffle so the dots appear scattered rather than left-to-right.
const ORDER = [4, 9, 1, 7, 11, 2, 6, 0, 10, 3, 8, 5];

function Cell({ index }: { index: number }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const p = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    const start = ORDER.indexOf(index) * STEP_MS;
    p.value = withDelay(
      start,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) }),
          withDelay(CYCLE_MS - 260 - 320 - start, withTiming(1, { duration: 0 })),
          withTiming(0, { duration: 320 }),
          withDelay(start, withTiming(0, { duration: 0 })),
        ),
        -1,
      ),
    );
  }, [p, index, reduceMotion]);

  const dot = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: 0.6 + 0.4 * p.value }] }));

  return (
    <View style={[styles.cell, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Animated.View style={[styles.dot, { backgroundColor: colors.primary }, dot]} />
    </View>
  );
}

export default function WalletForming() {
  return (
    <View style={styles.grid} accessibilityRole="progressbar" accessibilityLabel="Wallet wird erstellt">
      {Array.from({ length: CELLS }, (_, i) => (
        <Cell key={i} index={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, width: 4 * 56 + 3 * 10, alignSelf: 'center' },
  cell: { width: 56, height: 56, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
