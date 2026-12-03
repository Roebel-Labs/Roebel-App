import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, useColorScheme, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

// The Ortis mark (master: assets/images/ortis-mark.svg). The outer ring is drawn twice:
// inside the SVG (fades out early) and as a native bordered View (styles.ring), because
// react-native-svg rasterises once at layout size and a scaled SVG ring goes blurry at
// full zoom, while native borders are redrawn sharp at any scale.
const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="77.7 77.7 362.6 362.6"><path d="M252.473 77.6992H265.509C268.587 78.2163 272.588 78.1328 275.821 78.4314C282.758 79.0983 289.654 80.1532 296.474 81.5911C340.014 90.7942 378.652 115.681 405.038 151.517C421.767 174.26 432.968 200.586 437.753 228.41C438.585 233.253 439.216 238.128 439.639 243.023C439.765 244.56 440.074 251.032 440.299 252.014V266.026C439.765 268.997 439.83 273.307 439.519 276.462C438.821 283.461 437.727 290.413 436.243 297.288C426.789 341.029 401.492 379.727 365.221 405.937C342.828 422.121 317.035 432.982 289.81 437.686C285.056 438.511 280.27 439.145 275.467 439.582C273.889 439.718 267.661 440.042 266.595 440.299H251.256C249.876 439.989 244.969 439.786 243.296 439.634C238.175 439.182 233.075 438.515 228.009 437.635C200.549 432.861 174.556 421.836 152.037 405.411C115.981 379.064 90.9142 340.34 81.6385 296.658C80.1765 289.718 79.0952 282.703 78.3993 275.644C78.1095 272.522 78.2196 268.475 77.6993 265.515V252.532C77.8787 251.717 77.9074 250.718 77.938 249.873C78.1941 242.808 78.9993 235.857 80.1741 228.878C85.0268 200.218 96.673 173.138 114.138 149.903C140.391 115.032 178.353 90.8129 221.04 81.7013C227.95 80.2306 234.937 79.1488 241.968 78.4608C245.077 78.1661 249.44 78.148 252.286 77.7285L252.473 77.6992ZM134.955 334.223C142.048 327.105 152.528 319.191 160.943 313.8C190.192 294.733 224.385 284.654 259.299 284.806C260.934 284.803 262.57 284.815 264.205 284.843C309.914 286.169 349.462 303.373 383.069 334.132C387.278 326.896 390.392 320.981 393.551 313.14C405.18 284.091 407.163 252.075 399.204 221.814C389.264 184.503 364.893 152.677 331.464 133.352C307.998 119.789 281.189 113.107 254.103 114.071C215.425 115.334 178.867 132.047 152.607 160.472C126.483 188.619 112.636 226.005 114.121 264.376C114.808 283.85 119.43 302.982 127.709 320.62C130.146 325.785 132.53 329.49 134.955 334.223ZM306.226 329.345C313.903 343.451 320.223 358.256 325.099 373.558C326.287 377.276 327.906 382.375 328.763 386.178C333.982 383.153 339.058 380.111 343.924 376.517C344.572 376.039 347.119 374.203 347.627 373.712C352.291 370.099 356.108 366.719 360.407 362.668C346.937 349.405 333.054 339.548 315.342 332.559C313.446 331.811 308.131 329.653 306.226 329.345ZM258.985 322.013C243.11 344.453 231.745 366.839 224.591 393.556L259.265 393.558C270.589 393.558 282.129 393.437 293.432 393.565C287.591 372 278.438 351.473 266.297 332.716C264.697 330.225 260.724 323.996 258.985 322.013ZM211.543 329.32C189.501 336.838 174.162 346.268 157.549 362.671C160.054 365.044 162.618 367.354 165.237 369.599C166.899 371.002 169.005 372.567 170.567 373.937C177.229 378.905 182.06 382.053 189.237 386.196C192.787 372.623 197.472 359.371 203.24 346.583C204.439 343.874 205.69 341.188 206.992 338.527C207.462 337.567 211.547 329.827 211.602 329.382L211.543 329.32Z" fill="#000000"/><path d="M258.181 150.187C293.206 149.736 321.978 177.741 322.472 212.765C322.966 247.79 294.997 276.596 259.973 277.134C224.887 277.673 196.02 249.643 195.525 214.557C195.03 179.471 223.094 150.639 258.181 150.187Z" fill="#000000"/></svg>`;

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const HALF_DIAGONAL = Math.sqrt(SCREEN_W * SCREEN_W + SCREEN_H * SCREEN_H) / 2;

// Logo box at scale 1. At START_SCALE it matches the native splash icon, so
// the hand-off from the native splash is seamless (calibrated on SDK 56).
const LOGO_SIZE = Math.round(SCREEN_W * 0.5);
const START_SCALE = 0.6;

// The Ortis ring is 10 % of the mark's diameter thick; the hole radius is the
// ring's stroke centre line. The ring stroke covers the seam between frame and hole.
const RING_W = 0.1 * LOGO_SIZE;
const HOLE_R = LOGO_SIZE / 2 - RING_W / 2;
// The mark is rasterised at this multiple of its on-screen size, so it
// stays sharp until it has faded out (by ~2x zoom).
const MARK_RES = 2;
// Background frame thickness around the hole: covers the whole screen even at the
// smallest scale (the hole sits in the centre, so a half diagonal suffices;
// doubled for margin).
const FRAME_W = Math.ceil(HALF_DIAGONAL * 2);
// Zoom until the hole is wider than the screen corners -> the app is fully
// visible and the ring has flown off-screen.
const END_SCALE = (HALF_DIAGONAL * 1.15) / HOLE_R;

/**
 * AnimatedSplash — X-style reveal on top of the native expo-splash-screen.
 *
 * Same background + Ortis mark as the native splash (white/black in light,
 * black/white in dark — follows the system scheme like the native splash), so
 * the hand-off is invisible. Then:
 *   1. the background inside the ring fades to transparent (the app shows through
 *      the ring) while the logo dips slightly,
 *   2. the whole mark zooms in with acceleration until the hole is bigger
 *      than the screen; the figure fades out early, the (native, always
 *      sharp) ring carries the zoom.
 *
 * The app underneath is already mounted and interactive-ready when this
 * starts, so nothing waits on it. ~520 ms total; the app is visible from
 * ~100 ms on. `onFinish` fires when the zoom completes so the parent can
 * unmount the overlay.
 */
export default function AnimatedSplash({ onFinish }: { onFinish: () => void }) {
  const dark = useColorScheme() === 'dark';
  const bg = dark ? '#000000' : '#FFFFFF';
  const fg = dark ? '#FFFFFF' : '#000000';
  const markXml = dark ? MARK_SVG.replace(/fill="#000000"/g, 'fill="#FFFFFF"') : MARK_SVG;
  const scale = useRef(new Animated.Value(START_SCALE)).current;
  const discOpacity = useRef(new Animated.Value(1)).current;
  const markOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(discOpacity, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.sequence([
        // Small anticipation dip, like the X app.
        Animated.timing(scale, {
          toValue: START_SCALE * 0.9,
          duration: 160,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: END_SCALE,
          duration: 360,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      // The figure leaves early (while still small); the ring carries the zoom.
      Animated.timing(markOpacity, {
        toValue: 0,
        duration: 150,
        delay: 180,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) onFinish();
    });
  }, [scale, discOpacity, markOpacity, onFinish]);

  return (
    <View pointerEvents="none" style={styles.overlay}>
      <Animated.View style={[styles.logoBox, { transform: [{ scale }] }]}>
        {/* Background everywhere except a round hole inside the ring. */}
        <View style={[styles.frame, { borderColor: bg }]} />
        {/* Background fill of the hole — fades out to reveal the app. */}
        <Animated.View style={[styles.disc, { opacity: discOpacity, backgroundColor: bg }]} />
        <View style={[styles.ring, { borderColor: fg }]} />
        <Animated.View style={[styles.mark, { opacity: markOpacity }]}>
          <SvgXml xml={markXml} width={LOGO_SIZE * MARK_RES} height={LOGO_SIZE * MARK_RES} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoBox: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    position: 'absolute',
    width: (HOLE_R + FRAME_W) * 2,
    height: (HOLE_R + FRAME_W) * 2,
    borderRadius: HOLE_R + FRAME_W,
    borderWidth: FRAME_W,
  },
  ring: {
    position: 'absolute',
    width: HOLE_R * 2 + RING_W,
    height: HOLE_R * 2 + RING_W,
    borderRadius: HOLE_R + RING_W / 2,
    borderWidth: RING_W,
  },
  mark: {
    position: 'absolute',
    width: LOGO_SIZE * MARK_RES,
    height: LOGO_SIZE * MARK_RES,
    transform: [{ scale: 1 / MARK_RES }],
  },
  disc: {
    position: 'absolute',
    width: HOLE_R * 2 + 2,
    height: HOLE_R * 2 + 2,
    borderRadius: HOLE_R + 1,
  },
});
