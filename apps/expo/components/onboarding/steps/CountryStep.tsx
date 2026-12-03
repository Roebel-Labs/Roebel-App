import React, { useState } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { COUNTRIES, STATES, usePlacePrefs } from '@/lib/place-prefs';
import { StepLabel, StepShell, StepTitle, type StepProps } from '@/components/onboarding/StepShell';
import { SnapWheel } from '@/components/onboarding/SnapWheel';
import { SwapFade } from '@/components/onboarding/SwapFade';
import { FlagCircle } from '@/components/onboarding/FlagCircle';

const SCREEN_W = Dimensions.get('window').width;
const ITEM = 120;
const CIRCLE = 108;

/**
 * Step 3 — Land. Deutschland is preselected; the flag wheel shows the neighbours greyed out
 * with "bald". Most people just tap Weiter.
 */
export function CountryStep({ mode, onDone, onBack, stepIndex, stepCount }: StepProps) {
  const { colors } = useTheme();
  const { prefs, save } = usePlacePrefs();
  const initial = Math.max(0, COUNTRIES.findIndex((c) => c.code === (prefs.country || 'DE')));
  const [index, setIndex] = useState(initial);
  const country = COUNTRIES[index];

  const confirm = async () => {
    if (!country.active) return;
    await save({ country: country.code });
    onDone();
  };

  return (
    <StepShell
      mode={mode}
      editTitle="Land"
      stepIndex={stepIndex}
      stepCount={stepCount}
      onBack={onBack}
      onNext={confirm}
      nextDisabled={!country.active}
      bleed
    >
      <View style={styles.pad}>
        <StepLabel>Land</StepLabel>
        <StepTitle>Wo lebst du?</StepTitle>
      </View>

      <View style={styles.stage}>
        <Ionicons name="caret-down" size={22} color={colors.textPrimary} style={styles.arrow} />
        <SnapWheel
          horizontal
          items={COUNTRIES}
          itemSize={ITEM}
          length={SCREEN_W}
          crossSize={CIRCLE + 56}
          falloff="strong"
          index={index}
          onIndexChange={setIndex}
          isDisabled={(c) => !c.active}
          keyOf={(c) => c.code}
          renderItem={(c) => (
            <View style={styles.item}>
              <View style={!c.active && styles.inactive}>
                <FlagCircle code={c.code} size={CIRCLE} borderColor={colors.border} />
              </View>
              <Text style={[styles.name, { color: c.active ? colors.textPrimary : colors.textTertiary }]} numberOfLines={1}>
                {c.active ? c.name : `${c.name} · bald`}
              </Text>
            </View>
          )}
        />
      </View>

      <SwapFade swapKey={country.code} style={styles.pillWrap}>
        <View style={[styles.pill, { borderColor: colors.border, backgroundColor: colors.background }]}>
          <Text style={[styles.pillText, { color: colors.textPrimary }]}>
            {country.active ? `${country.name} · Bundesländer: ${STATES.length}` : `${country.name} · kommt bald`}
          </Text>
        </View>
      </SwapFade>
    </StepShell>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 24 },
  stage: { marginTop: 48, alignItems: 'center' },
  arrow: { marginBottom: 6 },
  item: { alignItems: 'center' },
  inactive: { opacity: 0.55 },
  name: { marginTop: 10, fontFamily: 'MonaSans-SemiBold', fontSize: 13, maxWidth: ITEM + 20, textAlign: 'center' },
  pillWrap: { alignItems: 'center', marginTop: 32 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 },
  pillText: { fontFamily: 'MonaSans-SemiBold', fontSize: 15 },
});
