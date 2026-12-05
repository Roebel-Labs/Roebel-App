import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import type { FeedType } from '@/lib/types/feed';

/** Feed post types plus the data-only "Röbel in Zahlen" page (no posts, so not a FeedType). */
export type FeedTabKey = FeedType | 'zahlen';

type Props = {
  activeTab: FeedTabKey;
  onTabChange: (tab: FeedTabKey) => void;
  scrollProgress?: SharedValue<number>;
  /** Per-tab "new content" flag — renders a primary dot on inactive tabs. */
  unread?: Partial<Record<FeedTabKey, boolean>>;
  /** Per-tab label overrides, e.g. the place name for 'zahlen'. */
  labels?: Partial<Record<FeedTabKey, string>>;
};

export const FEED_TABS: { key: FeedTabKey; label: string }[] = [
  { key: 'main', label: 'Für Alle' },
  { key: 'rathaus', label: 'Umfragen' },
  { key: 'app', label: 'App' },
  { key: 'zahlen', label: 'Röbel in Zahlen' },
];
const TABS = FEED_TABS;

type Layout = { x: number; width: number };

export default function FeedTabBar({ activeTab, onTabChange, scrollProgress, unread, labels }: Props) {
  const { colors } = useTheme();
  const [layouts, setLayouts] = useState<Record<number, Layout>>({});
  const scrollRef = useRef<ScrollView>(null);
  const [barWidth, setBarWidth] = useState(0);

  const handleLayout = (index: number) => (e: { nativeEvent: { layout: Layout } }) => {
    const { x, width } = e.nativeEvent.layout;
    setLayouts((prev) => {
      const current = prev[index];
      if (current && current.x === x && current.width === width) return prev;
      return { ...prev, [index]: { x, width } };
    });
  };

  const allMeasured = Object.keys(layouts).length === TABS.length;

  // Interpolation tables are built in RENDER scope, not inside the worklet.
  // Two reasons: (1) they only change when tab layouts change, so per-frame
  // recomputation was waste; (2) CRASH — with React Compiler enabled the
  // compiler hoists the static `(_, i) => i` arrow into a module-level
  // `_temp` function, reanimated captures it in the worklet closure, and a
  // plain function does not survive serialization to the UI runtime:
  // "Array.prototype.map() requires a callable argument" on feed open
  // (Pixel, 2026-08-29). Plain arrays serialize fine. Keep function calls
  // out of auto-workletized hook callbacks, or give them an explicit
  // 'worklet' directive so the compiler bails on the body.
  const input = TABS.map((_, i) => i);
  const xOutput = TABS.map((_, i) => layouts[i]?.x ?? 0);
  const wOutput = TABS.map((_, i) => layouts[i]?.width ?? 0);

  const underlineStyle = useAnimatedStyle(() => {
    'worklet';
    if (!scrollProgress || !allMeasured) {
      return { opacity: 0 };
    }
    return {
      opacity: 1,
      transform: [{ translateX: interpolate(scrollProgress.value, input, xOutput) }],
      width: interpolate(scrollProgress.value, input, wOutput),
    };
  });

  // When the tabs are wider than the screen the bar scrolls: keep the active tab in view.
  const activeIndex = TABS.findIndex((t) => t.key === activeTab);
  const activeLayout = layouts[activeIndex];
  useEffect(() => {
    if (!activeLayout || barWidth <= 0) return;
    const x = Math.max(0, activeLayout.x + activeLayout.width / 2 - barWidth / 2);
    scrollRef.current?.scrollTo({ x, animated: true });
  }, [activeLayout, barWidth]);

  return (
    <View
      style={[styles.container, { borderBottomColor: colors.border }]}
      onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        contentContainerStyle={styles.scrollContent}
      >
      {TABS.map((tab, i) => {
        const isActive = tab.key === activeTab;
        const showDot = !isActive && !!unread?.[tab.key];
        return (
          <Pressable
            key={tab.key}
            onPress={() => onTabChange(tab.key)}
            onLayout={handleLayout(i)}
            style={styles.tab}
          >
            <View style={styles.labelWrap}>
              <Text
                style={[
                  styles.tabLabel,
                  {
                    color: isActive ? colors.primary : colors.textTertiary,
                    fontFamily: isActive ? 'MonaSans-Medium' : 'MonaSans-Regular',
                  },
                ]}
              >
                {labels?.[tab.key] ?? tab.label}
              </Text>
              {showDot && <View style={[styles.dot, { backgroundColor: colors.primary }]} />}
            </View>
          </Pressable>
        );
      })}
      <Animated.View
        pointerEvents="none"
        style={[styles.underline, { backgroundColor: colors.primary }, underlineStyle]}
      />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // flexGrow + center: tabs sit centred while they fit, and scroll once they are wider.
  scrollContent: {
    flexGrow: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    position: 'relative',
    paddingHorizontal: 4,
  },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  labelWrap: {
    position: 'relative',
  },
  tabLabel: {
    fontSize: 15,
  },
  dot: {
    position: 'absolute',
    top: -2,
    right: -9,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  underline: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 2,
    borderRadius: 1,
  },
});
