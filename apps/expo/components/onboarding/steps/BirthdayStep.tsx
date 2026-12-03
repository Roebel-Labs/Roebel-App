import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/context/ThemeContext';
import { usePlacePrefs } from '@/lib/place-prefs';
import { StepLabel, StepShell, StepTitle, type StepProps } from '@/components/onboarding/StepShell';
import { SnapWheel } from '@/components/onboarding/SnapWheel';
import { AnimatedNumber } from '@/components/onboarding/AnimatedNumber';

const MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];
const NOW = new Date();
const MAX_YEAR = NOW.getFullYear();
const MIN_YEAR = 1920;
const YEARS = Array.from({ length: MAX_YEAR - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i);
const ITEM = 64;
const WHEEL_LEN = ITEM * 7;
const FADE = ITEM * 2.6;

/** '#RRGGBB' → 'rgba(r,g,b,a)' so the edge fades go from the background colour to transparent. */
function alpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return `rgba(0,0,0,${a})`;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

type Part = 'month' | 'day' | 'year';

const daysIn = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

function age(y: number, m: number, d: number): number {
  let a = NOW.getFullYear() - y;
  if (NOW.getMonth() < m || (NOW.getMonth() === m && NOW.getDate() < d)) a -= 1;
  return Math.max(0, a);
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Step 2 — Geburtstag (optional). Left: "GEBOREN AM" + stacked month / day / year, the active
 * part dark; tap one to switch the wheel. Right: a vertical snap wheel. Stored only when the
 * person taps Weiter/Fertig.
 */
export function BirthdayStep({ mode, onDone, onBack, stepIndex, stepCount }: StepProps) {
  const { colors } = useTheme();
  const { prefs, save } = usePlacePrefs();
  const initial = useMemo(() => {
    const m = prefs.birthDate?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return { y: Number(m[1]), mo: Number(m[2]) - 1, d: Number(m[3]) };
    return { y: 2000, mo: 0, d: 1 };
    // Only the first value matters; later edits are local until saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [year, setYear] = useState(initial.y);
  const [month, setMonth] = useState(initial.mo);
  const [day, setDay] = useState(initial.d);
  const [part, setPart] = useState<Part>('month');
  const [saving, setSaving] = useState(false);

  const maxDay = daysIn(year, month);
  const safeDay = Math.min(day, maxDay);
  const days = useMemo(() => Array.from({ length: maxDay }, (_, i) => i + 1), [maxDay]);

  const confirm = async () => {
    setSaving(true);
    await save({ birthDate: `${year}-${pad(month + 1)}-${pad(safeDay)}` });
    setSaving(false);
    onDone();
  };

  const partStyle = (p: Part) => [styles.stackText, { color: part === p ? colors.textPrimary : colors.borderSecondary }];

  return (
    <StepShell
      mode={mode}
      editTitle="Geburtstag"
      stepIndex={stepIndex}
      stepCount={stepCount}
      onBack={onBack}
      onNext={confirm}
      busy={saving}
      onSkip={mode === 'wizard' ? onDone : undefined}
    >
      <StepTitle>Wann hast du Geburtstag?</StepTitle>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>
        Freiwillig. Wir zeigen ihn niemandem.
      </Text>

      <View style={styles.row}>
        <View style={styles.left}>
          <StepLabel>Geboren am</StepLabel>
          <Pressable onPress={() => setPart('month')} accessibilityRole="button" accessibilityLabel="Monat wählen">
            <Text style={partStyle('month')} numberOfLines={1} adjustsFontSizeToFit>
              {MONTHS[month]}
            </Text>
          </Pressable>
          <Pressable onPress={() => setPart('day')} accessibilityRole="button" accessibilityLabel="Tag wählen">
            <Text style={partStyle('day')}>{safeDay}.</Text>
          </Pressable>
          <Pressable onPress={() => setPart('year')} accessibilityRole="button" accessibilityLabel="Jahr wählen">
            <Text style={partStyle('year')}>{year}</Text>
          </Pressable>
          <View style={styles.ageRow}>
            <AnimatedNumber value={age(year, month, safeDay)} style={[styles.age, { color: colors.textPrimary }]} />
            <Text style={[styles.age, { color: colors.textSecondary }]}> Jahre alt</Text>
          </View>
        </View>

        <View style={styles.wheelWrap}>
          {part === 'month' && (
            <SnapWheel
              key="month"
              items={MONTHS}
              itemSize={ITEM}
              length={WHEEL_LEN}
              crossSize={132}
              falloff="strong"
              index={month}
              onIndexChange={setMonth}
              keyOf={(m) => m}
              renderItem={(m) => <Text style={[styles.wheelText, { color: colors.textPrimary }]}>{m.slice(0, 3)}</Text>}
            />
          )}
          {part === 'day' && (
            <SnapWheel
              key={`day-${maxDay}`}
              items={days}
              itemSize={ITEM}
              length={WHEEL_LEN}
              crossSize={132}
              falloff="strong"
              index={safeDay - 1}
              onIndexChange={(i) => setDay(i + 1)}
              keyOf={(d) => String(d)}
              renderItem={(d) => <Text style={[styles.wheelText, { color: colors.textPrimary }]}>{d}</Text>}
            />
          )}
          {part === 'year' && (
            <SnapWheel
              key="year"
              items={YEARS}
              itemSize={ITEM}
              length={WHEEL_LEN}
              crossSize={132}
              falloff="strong"
              index={YEARS.indexOf(year)}
              onIndexChange={(i) => setYear(YEARS[i])}
              keyOf={(y) => String(y)}
              renderItem={(y) => <Text style={[styles.wheelText, { color: colors.textPrimary }]}>{y}</Text>}
            />
          )}
          {/* Items fade into the page background at the top and bottom (light + dim/dark). */}
          <LinearGradient
            pointerEvents="none"
            colors={[colors.background, alpha(colors.background, 0)]}
            style={[styles.fade, { top: 0 }]}
          />
          <LinearGradient
            pointerEvents="none"
            colors={[alpha(colors.background, 0), colors.background]}
            style={[styles.fade, { bottom: 0 }]}
          />
        </View>
      </View>
    </StepShell>
  );
}

const styles = StyleSheet.create({
  sub: { fontFamily: 'MonaSans-Regular', fontSize: 15, lineHeight: 21, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 36, gap: 16 },
  left: { flex: 1, gap: 2 },
  stackText: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 40, lineHeight: 46, marginTop: 4 },
  ageRow: { flexDirection: 'row', marginTop: 18 },
  age: { fontFamily: 'MonaSans-Medium', fontSize: 16 },
  wheelWrap: {
    width: 132,
    height: WHEEL_LEN,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  fade: { position: 'absolute', left: 0, right: 0, height: FADE },
  wheelText: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 44, lineHeight: 52 },
});
