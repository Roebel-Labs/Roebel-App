import React, { useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { DEFAULT_STATE, STATES, usePlacePrefs, type StateCode } from '@/lib/place-prefs';
import { StepLabel, StepShell, type StepProps } from '@/components/onboarding/StepShell';
import { SwapFade } from '@/components/onboarding/SwapFade';
import { SnapWheel } from '@/components/onboarding/SnapWheel';
import { AnimatedNumber } from '@/components/onboarding/AnimatedNumber';

/** Landmark photos per Bundesland (square, assets/images/onboarding/states). */
const STATE_PHOTOS: Record<StateCode, number> = {
  bw: require('@/assets/images/onboarding/states/bw.jpg'),
  by: require('@/assets/images/onboarding/states/by.jpg'),
  be: require('@/assets/images/onboarding/states/be.jpg'),
  bb: require('@/assets/images/onboarding/states/bb.jpg'),
  hb: require('@/assets/images/onboarding/states/hb.jpg'),
  hh: require('@/assets/images/onboarding/states/hh.jpg'),
  he: require('@/assets/images/onboarding/states/he.jpg'),
  mv: require('@/assets/images/onboarding/states/mv.jpg'),
  ni: require('@/assets/images/onboarding/states/ni.jpg'),
  nw: require('@/assets/images/onboarding/states/nw.jpg'),
  rp: require('@/assets/images/onboarding/states/rp.jpg'),
  sl: require('@/assets/images/onboarding/states/sl.jpg'),
  sn: require('@/assets/images/onboarding/states/sn.jpg'),
  st: require('@/assets/images/onboarding/states/st.jpg'),
  sh: require('@/assets/images/onboarding/states/sh.jpg'),
  th: require('@/assets/images/onboarding/states/th.jpg'),
};

const SCREEN_W = Dimensions.get('window').width;
const ITEM = 120;
const PHOTO = 112;
const TICK_GAP = 12;
const TICKS_PER_ITEM = 5;

/** Ruler of ticks under the carousel; slides with the gesture (UI thread). */
function Ruler({ progress, color, strong }: { progress: { value: number }; color: string; strong: string }) {
  const reduce = useReducedMotion();
  const count = STATES.length * TICKS_PER_ITEM + 40;
  const style = useAnimatedStyle(() => ({
    // The tick pattern repeats every item, so the fractional part is enough (endless carousel).
    transform: [{ translateX: reduce ? 0 : -(((progress.value % 1) + 1) % 1) * TICKS_PER_ITEM * TICK_GAP }],
  }));
  return (
    <View style={styles.rulerClip}>
      <Animated.View style={[styles.ruler, { left: SCREEN_W / 2 - 20 * TICK_GAP }, style]}>
        {Array.from({ length: count }, (_, i) => (
          <View
            key={i}
            style={[
              styles.tick,
              { backgroundColor: (i - 20) % TICKS_PER_ITEM === 0 ? strong : color },
              (i - 20) % TICKS_PER_ITEM === 0 && styles.tickMajor,
            ]}
          />
        ))}
      </Animated.View>
      <View style={[styles.needleBase, { backgroundColor: strong }]} />
    </View>
  );
}

/**
 * Step 4 — Bundesland. Country row with "Ändern", huge state name that cross-fades, capital +
 * animated Gemeinden count, and an arc carousel of round landmark photos with a needle and a
 * ruler that scrolls along. Default: Mecklenburg-Vorpommern.
 */
export function StateStep({
  mode,
  onDone,
  onBack,
  stepIndex,
  stepCount,
  onChangeCountry,
}: StepProps & { onChangeCountry?: () => void }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const { prefs, save } = usePlacePrefs();
  const initial = Math.max(0, STATES.findIndex((s) => s.code === (prefs.stateCode ?? DEFAULT_STATE)));
  const [index, setIndex] = useState(initial);
  const progress = useSharedValue(initial);
  const state = STATES[index];

  const confirm = async () => {
    const changed = prefs.stateCode !== state.code;
    // A new Bundesland invalidates the Heimatort chosen in another one.
    await save(
      changed && prefs.homeAgs && !prefs.homeAgs.startsWith(agsPrefix(state.code))
        ? { stateCode: state.code, homeAgs: null, homeName: null, homeLat: null, homeLng: null }
        : { stateCode: state.code },
    );
    onDone();
  };

  return (
    <StepShell
      mode={mode}
      editTitle="Bundesland"
      stepIndex={stepIndex}
      stepCount={stepCount}
      onBack={onBack}
      onNext={confirm}
      bleed
    >
      <View style={styles.pad}>
        <View style={[styles.countryRow, { borderColor: colors.border }]}>
          <Text style={[styles.countryText, { color: colors.textSecondary }]}>
            Land · <Text style={{ color: colors.textPrimary }}>Deutschland</Text>
          </Text>
          <Pressable
            onPress={onChangeCountry ?? onBack}
            style={[styles.changePill, { backgroundColor: colors.surface }]}
            accessibilityRole="button"
          >
            <Text style={[styles.changeText, { color: colors.textPrimary }]}>Ändern</Text>
          </Pressable>
        </View>

        <View style={styles.labelGap}>
          <StepLabel>Bundesland</StepLabel>
        </View>
        <View style={styles.nameBox}>
          <SwapFade swapKey={state.code}>
            <Text style={[styles.stateName, { color: colors.textPrimary }]} numberOfLines={2} adjustsFontSizeToFit>
              {state.name}
            </Text>
          </SwapFade>
        </View>
        <View style={styles.subRow}>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{state.capital} · </Text>
          <AnimatedNumber value={state.gemeinden} style={[styles.sub, { color: colors.textPrimary }]} />
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            {state.gemeinden === 1 ? ' Gemeinde' : ' Gemeinden'}
          </Text>
        </View>
      </View>

      <View style={styles.carousel}>
        <View style={[styles.needle, { backgroundColor: colors.textPrimary }]} pointerEvents="none" />
        <SnapWheel
          horizontal
          variant="arc"
          loop
          items={STATES}
          itemSize={ITEM}
          length={SCREEN_W}
          crossSize={PHOTO + 150}
          index={index}
          onIndexChange={setIndex}
          progress={progress}
          keyOf={(s) => s.code}
          renderItem={(s) => (
            <View style={[styles.photoRing, { borderColor: colors.border }]}>
              <Image
                source={STATE_PHOTOS[s.code]}
                style={styles.photo}
                contentFit="cover"
                accessibilityLabel={s.name}
              />
            </View>
          )}
        />
        <Ruler progress={progress} color={colors.borderSecondary} strong={colors.textPrimary} />
      </View>
    </StepShell>
  );
}

/** First two AGS digits per state (for "is the Heimatort still in this state?"). */
const LAND_KEY: Record<StateCode, string> = {
  sh: '01', hh: '02', ni: '03', hb: '04', nw: '05', he: '06', rp: '07', bw: '08',
  by: '09', sl: '10', be: '11', bb: '12', mv: '13', sn: '14', st: '15', th: '16',
};
function agsPrefix(code: StateCode): string {
  return LAND_KEY[code];
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 24 },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 999,
    paddingLeft: 18,
    paddingRight: 6,
    height: 48,
    marginTop: 8,
  },
  countryText: { fontFamily: 'MonaSans-Medium', fontSize: 15 },
  changePill: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  changeText: { fontFamily: 'MonaSans-SemiBold', fontSize: 14 },
  labelGap: { marginTop: 28 },
  nameBox: { height: 96, justifyContent: 'center' },
  stateName: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 42, lineHeight: 46, letterSpacing: -0.5 },
  subRow: { flexDirection: 'row', alignItems: 'baseline' },
  sub: { fontFamily: 'MonaSans-Medium', fontSize: 16 },
  carousel: { marginTop: 24, alignItems: 'center' },
  needle: { width: 2, height: 22, borderRadius: 1, marginBottom: 4 },
  photoRing: { borderRadius: PHOTO / 2 + 4, borderWidth: 1, padding: 3 },
  photo: { width: PHOTO, height: PHOTO, borderRadius: PHOTO / 2 },
  rulerClip: { width: '100%', height: 34, overflow: 'hidden', marginTop: -36 },
  ruler: { position: 'absolute', top: 6, flexDirection: 'row', alignItems: 'flex-start' },
  tick: { width: 1, height: 10, marginRight: TICK_GAP - 1 },
  tickMajor: { height: 18, width: 2, marginRight: TICK_GAP - 2 },
  needleBase: { position: 'absolute', left: SCREEN_W / 2 - 1, top: 0, width: 2, height: 28, borderRadius: 1 },
});
