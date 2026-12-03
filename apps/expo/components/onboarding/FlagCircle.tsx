import React from 'react';
import { StyleSheet, View } from 'react-native';

type Stripes = { dir: 'h' | 'v'; colors: string[] };
type Cross = { cross: 'nordic' | 'swiss'; bg: string; fg: string };
type Flag = Stripes | Cross;

/** Flags drawn as filled shapes (no emoji): stripes or a cross, clipped to a circle. */
const FLAGS: Record<string, Flag> = {
  DE: { dir: 'h', colors: ['#000000', '#DD0000', '#FFCE00'] },
  NL: { dir: 'h', colors: ['#AE1C28', '#FFFFFF', '#21468B'] },
  AT: { dir: 'h', colors: ['#C8102E', '#FFFFFF', '#C8102E'] },
  PL: { dir: 'h', colors: ['#FFFFFF', '#DC143C'] },
  LU: { dir: 'h', colors: ['#EA141D', '#FFFFFF', '#51ADDA'] },
  DK: { cross: 'nordic', bg: '#C8102E', fg: '#FFFFFF' },
  CH: { cross: 'swiss', bg: '#DA291C', fg: '#FFFFFF' },
};

export function FlagCircle({ code, size, borderColor }: { code: string; size: number; borderColor: string }) {
  const flag = FLAGS[code];
  const ring = { width: size, height: size, borderRadius: size / 2, borderColor };
  if (!flag) return <View style={[styles.ring, ring, { backgroundColor: '#E7E5E4' }]} />;

  if ('dir' in flag) {
    return (
      <View style={[styles.ring, ring, { flexDirection: flag.dir === 'h' ? 'column' : 'row' }]}>
        {flag.colors.map((c, i) => (
          <View key={i} style={{ flex: 1, backgroundColor: c }} />
        ))}
      </View>
    );
  }

  const bar = size * (flag.cross === 'swiss' ? 0.16 : 0.14);
  const swiss = flag.cross === 'swiss';
  const arm = swiss ? size * 0.5 : size;
  // Nordic cross: vertical bar left of centre (at ~40 % of the width).
  const vLeft = swiss ? (size - bar) / 2 : size * 0.36;
  return (
    <View style={[styles.ring, ring, { backgroundColor: flag.bg }]}>
      <View style={{ position: 'absolute', backgroundColor: flag.fg, height: bar, width: arm, top: (size - bar) / 2, left: (size - arm) / 2 }} />
      <View style={{ position: 'absolute', backgroundColor: flag.fg, width: bar, height: arm, left: vLeft, top: (size - arm) / 2 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
});
