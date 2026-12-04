import {
  useAnimatedScrollHandler,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

type Options = {
  headerTranslateY?: SharedValue<number>;
  headerHeight?: number;
  chromeHidden?: SharedValue<number>;
};

// X-style parallax chrome: the header physically tracks the scroll instead
// of flipping between shown/hidden. Collapsing runs at PARALLAX_RATE (< 1)
// so the feed body visibly overtakes and slides above the retreating
// header; revealing runs at full finger speed so chrome comes back
// instantly on scroll-up. When the gesture ends mid-way the header snaps
// to the nearest edge so it never parks half-visible.
const PARALLAX_RATE = 0.55;

/** Scroll handler shared by every Austausch tab page (FeedList, Röbel in Zahlen). */
export function useFeedChromeScroll({ headerTranslateY, headerHeight = 0, chromeHidden }: Options) {
  const prevScrollY = useSharedValue(0);
  // Guards the reset-at-top timing so bounce frames don't restart it.
  const resettingAtTop = useSharedValue(false);

  const snapToNearestEdge = () => {
    'worklet';
    if (!headerTranslateY || headerHeight <= 0) return;
    const v = headerTranslateY.value;
    if (v > -headerHeight && v < 0) {
      headerTranslateY.value = withTiming(v < -headerHeight / 2 ? -headerHeight : 0, {
        duration: 180,
      });
    }
  };

  return useAnimatedScrollHandler({
    onScroll: (e) => {
      if (!headerTranslateY || headerHeight <= 0) return;
      const y = e.contentOffset.y;
      const dy = y - prevScrollY.value;
      prevScrollY.value = y;

      if (y <= 0) {
        // At the top / overscroll: chrome always fully visible.
        if (chromeHidden) chromeHidden.value = 0;
        if (headerTranslateY.value !== 0 && !resettingAtTop.value) {
          resettingAtTop.value = true;
          headerTranslateY.value = withTiming(0, { duration: 160 });
        }
        return;
      }
      resettingAtTop.value = false;

      // Direction latch for the bottom nav + FAB (small dead zone so frame
      // jitter can't flap it): down hides, up shows — Max's spec, feed only.
      if (chromeHidden) {
        if (dy > 4 && y > headerHeight) chromeHidden.value = 1;
        else if (dy < -4) chromeHidden.value = 0;
      }

      if (dy > 0) {
        // Never collapse further than the content above the fold allows —
        // prevents the header vanishing on a tiny first scroll.
        const limit = Math.min(headerHeight, y);
        headerTranslateY.value = Math.max(
          -limit,
          headerTranslateY.value - dy * PARALLAX_RATE,
        );
      } else if (dy < 0) {
        headerTranslateY.value = Math.min(0, headerTranslateY.value - dy);
      }
    },
    onEndDrag: () => {
      snapToNearestEdge();
    },
    onMomentumEnd: () => {
      snapToNearestEdge();
    },
  });
}
