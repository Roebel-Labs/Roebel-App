import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

type Variant = 'wheel' | 'arc';

interface Props<T> {
  items: readonly T[];
  /** Size of one item along the scroll axis. */
  itemSize: number;
  /** Visible length of the wheel along the scroll axis. */
  length: number;
  horizontal?: boolean;
  index: number;
  onIndexChange: (index: number) => void;
  renderItem: (item: T, index: number, active: boolean) => React.ReactNode;
  keyOf: (item: T, index: number) => string;
  /** 'arc': off-centre items drop down and tilt along a circle (Bundesland carousel). */
  variant?: Variant;
  /** Cross-axis size (height for horizontal, width for vertical). */
  crossSize: number;
  style?: ViewStyle;
  /** Items that can't be selected (scroll snaps back to the nearest enabled one). */
  isDisabled?: (item: T, index: number) => boolean;
  /** UI-thread mirror of the scroll position, in items (for rulers/needles). */
  progress?: SharedValue<number>;
  /** 'strong': neighbours shrink + fade more steeply (country carousel). */
  falloff?: 'normal' | 'strong';
  /** Endless carousel: renders LOOP_COPIES copies and silently recentres when it settles.
   *  `progress` is then unbounded (use its fractional part). */
  loop?: boolean;
}

const LOOP_COPIES = 7;

function WheelItem({
  index,
  offset,
  itemSize,
  horizontal,
  variant,
  reduce,
  falloff,
  children,
}: {
  index: number;
  offset: SharedValue<number>;
  itemSize: number;
  horizontal: boolean;
  variant: Variant;
  reduce: boolean;
  falloff: 'normal' | 'strong';
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const d = offset.value / itemSize - index; // >0 = item is before the centre
    const a = Math.abs(d);
    const strong = falloff === 'strong';
    const scale = strong
      ? interpolate(a, [0, 1, 2, 3], [1, 0.62, 0.42, 0.3], Extrapolation.CLAMP)
      : interpolate(a, [0, 1, 3], [1, 0.72, 0.5], Extrapolation.CLAMP);
    const opacity = strong
      ? interpolate(a, [0, 1, 2, 3], [1, 0.5, 0.2, 0], Extrapolation.CLAMP)
      : interpolate(a, [0, 1, 2.5], [1, 0.45, 0.12], Extrapolation.CLAMP);
    if (reduce) return { opacity };
    if (variant === 'arc') {
      return {
        opacity,
        transform: [
          { translateY: interpolate(a, [0, 1, 2, 3], [0, 18, 58, 116], Extrapolation.CLAMP) },
          { rotate: `${interpolate(-d, [-3, 3], [-36, 36], Extrapolation.CLAMP)}deg` },
          { scale },
        ],
      };
    }
    return horizontal ? { opacity, transform: [{ scale }] } : { opacity, transform: [{ scale }] };
  });
  return (
    <Animated.View
      style={[
        horizontal ? { width: itemSize, height: '100%' } : { height: itemSize, width: '100%' },
        styles.center,
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Snapping wheel/carousel on the UI thread: the centred item is big and sharp, neighbours scale
 * down and fade (blur is approximated by scale + opacity so it stays smooth on Android).
 * Haptic selection tick per item; reduced motion → fades only.
 */
export function SnapWheel<T>({
  items,
  itemSize,
  length,
  horizontal = false,
  index,
  onIndexChange,
  renderItem,
  keyOf,
  variant = 'wheel',
  crossSize,
  style,
  isDisabled,
  progress,
  falloff = 'normal',
  loop = false,
}: Props<T>) {
  const reduce = useReducedMotion();
  const ref = useAnimatedRef<Animated.ScrollView>();
  const n = items.length;
  // Loop: start in the middle copy so there is room to scroll both ways.
  const base = loop ? Math.floor(LOOP_COPIES / 2) * n : 0;
  const rendered = loop ? LOOP_COPIES * n : n;
  const offset = useSharedValue((base + index) * itemSize);
  const lastIndex = useSharedValue(index);
  const pad = (length - itemSize) / 2;
  const indexRef = useRef(index);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);
  const placed = useRef(false);

  const tick = useCallback(
    (i: number) => {
      Haptics.selectionAsync().catch(() => {});
      if (i !== indexRef.current) onIndexChange(i);
    },
    [onIndexChange],
  );

  const scrollToRaw = useCallback(
    (raw: number, animated: boolean) => {
      const pos = raw * itemSize;
      (ref.current as unknown as { scrollTo: (o: object) => void } | null)?.scrollTo(
        horizontal ? { x: pos, animated } : { y: pos, animated },
      );
    },
    [itemSize, horizontal, ref],
  );

  const settle = useCallback(
    (raw: number) => {
      if (loop) {
        // Drifted out of the middle copies: jump to the same item in the centre copy (invisible).
        if (raw < 2 * n || raw >= (LOOP_COPIES - 2) * n) scrollToRaw(base + (((raw % n) + n) % n), false);
        return;
      }
      const i = raw;
      if (!isDisabled?.(items[i], i)) return;
      // Snap back to the closest enabled item.
      let best = i;
      let bestD = Infinity;
      items.forEach((it, j) => {
        if (!isDisabled(it, j) && Math.abs(j - i) < bestD) {
          best = j;
          bestD = Math.abs(j - i);
        }
      });
      const pos = best * itemSize;
      (ref.current as unknown as { scrollTo: (o: object) => void } | null)?.scrollTo(
        horizontal ? { x: pos, animated: true } : { y: pos, animated: true },
      );
    },
    [items, isDisabled, itemSize, horizontal, ref, loop, n, base, scrollToRaw],
  );

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const v = horizontal ? e.contentOffset.x : e.contentOffset.y;
      offset.value = v;
      // Shared values are written on the UI thread by design.
      // eslint-disable-next-line react-hooks/immutability
      if (progress) progress.value = v / itemSize;
      const raw = Math.max(0, Math.min(rendered - 1, Math.round(v / itemSize)));
      // Compare the item (not the copy), so a loop recentre jump causes no tick.
      const i = raw % n;
      if (i !== lastIndex.value) {
        lastIndex.value = i;
        runOnJS(tick)(i);
      }
    },
    onMomentumEnd: (e) => {
      const v = horizontal ? e.contentOffset.x : e.contentOffset.y;
      const raw = Math.max(0, Math.min(rendered - 1, Math.round(v / itemSize)));
      runOnJS(settle)(raw);
    },
  });

  // External index changes (tap on a label, "Ändern") scroll the wheel there.
  useEffect(() => {
    const cur = Math.round(offset.value / itemSize);
    const curItem = ((cur % n) + n) % n;
    if (curItem === index) return;
    // Loop: take the shorter way round.
    let delta = index - curItem;
    if (loop) {
      if (delta > n / 2) delta -= n;
      if (delta < -n / 2) delta += n;
    }
    scrollToRaw(cur + delta, !reduce);
  }, [index, itemSize, reduce, offset, loop, n, scrollToRaw]);

  return (
    <View style={[horizontal ? { width: '100%', height: crossSize } : { height: length, width: crossSize }, style]}>
      <Animated.ScrollView
        ref={ref}
        horizontal={horizontal}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        snapToInterval={itemSize}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentOffset={horizontal ? { x: (base + index) * itemSize, y: 0 } : { x: 0, y: (base + index) * itemSize }}
        onContentSizeChange={() => {
          // Android ignores contentOffset on first layout — place the wheel once, unanimated.
          if (placed.current) return;
          placed.current = true;
          scrollToRaw(base + indexRef.current, false);
        }}
        contentContainerStyle={horizontal ? { paddingHorizontal: pad } : { paddingVertical: pad }}
      >
        {Array.from({ length: rendered }, (_, k) => {
          const i = k % n;
          const item = items[i];
          return (
          <WheelItem
            key={loop ? `${Math.floor(k / n)}-${keyOf(item, i)}` : keyOf(item, i)}
            index={k}
            offset={offset}
            itemSize={itemSize}
            horizontal={horizontal}
            variant={variant}
            reduce={reduce}
            falloff={falloff}
          >
            {renderItem(item, i, i === index)}
          </WheelItem>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
