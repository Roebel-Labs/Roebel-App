import React, { useEffect, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  Easing,
} from 'react-native-reanimated';

/**
 * Crossfade-style refresh when `swapKey` changes, WITHOUT remounting: the same view dips to low
 * opacity / slightly smaller and comes back. Keyed `entering`/`exiting` layout animations crashed
 * Reanimated on Android (preserveMountedTags) when a wheel changed the key several times a second.
 */
export function SwapFade({
  swapKey,
  style,
  children,
}: {
  swapKey: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const p = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    p.set(0);
    p.set(withTiming(1, { duration: reduce ? 140 : 240, easing: Easing.out(Easing.cubic) }));
  }, [swapKey, reduce, p]);
  const animated = useAnimatedStyle(() => {
    const v = p.get();
    return reduce
      ? { opacity: 0.3 + 0.7 * v }
      : { opacity: 0.25 + 0.75 * v, transform: [{ scale: 0.97 + 0.03 * v }, { translateY: (1 - v) * 6 }] };
  });
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}
