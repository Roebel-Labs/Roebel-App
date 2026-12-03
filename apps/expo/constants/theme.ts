/**
 * Central Theme Tokens — Single Source of Truth
 *
 * All design tokens (colors, typography, spacing, radii) are defined here.
 * Consumed by:
 *   - ThemeContext (programmatic access via useTheme())
 *   - useThemeColor hook (backward compat)
 */

// ─── Typography ──────────────────────────────────────────────

/**
 * Typography — Mona Sans (GitHub, SIL OFL 1.1).
 *   - body / UI .... Mona Sans
 *   - headlines .... Mona Sans SemiCondensed (Bold)
 *   - mono ......... Mona Sans Mono
 *
 * Fonts are embedded at build time (expo-font plugin, app.config.ts). The
 * legacy `Inter-*` aliases are gone — use these tokens (e.g.
 * `fontFamily.heading`) or the Mona Sans names directly.
 */
export const fontFamily = {
  // Body / UI
  regular: 'MonaSans-Regular',
  medium: 'MonaSans-Medium',
  semiBold: 'MonaSans-SemiBold',
  bold: 'MonaSans-Bold',
  // Headlines — Mona Sans SemiCondensed
  heading: 'MonaSansSemiCondensed-Bold',
  headingSemiBold: 'MonaSansSemiCondensed-SemiBold',
  // Monospace — code, addresses, tabular numbers
  mono: 'MonaSansMono-Regular',
  monoMedium: 'MonaSansMono-Medium',
} as const;

export const fontSize = {
  xs: 12,
  sm: 13,
  base: 14,
  md: 15,
  lg: 16,
  xl: 18,
  '2xl': 20,
  '3xl': 22,
  '4xl': 32,
} as const;

// ─── Spacing ─────────────────────────────────────────────────

export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

// ─── Border Radii ────────────────────────────────────────────

export const borderRadius = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
} as const;

// ─── Colors ──────────────────────────────────────────────────

export const lightColors = {
  // Backgrounds
  background: '#ffffff',
  /** Stage behind sheets and stacked cards (profile header + card zone). */
  backdrop: '#F0F0F0',
  surface: '#F5F5F4',
  surfaceSecondary: '#f5f5f5',
  feedBackground: '#F0F0F0',
  /** Bottom sheets and dialogs — elevated above the page (lighter than it in dark mode). */
  sheet: '#ffffff',
  /** Dimming overlay behind sheets and dialogs. */
  scrim: 'rgba(0, 0, 0, 0.38)',

  // Text
  textPrimary: '#000000',
  textSecondary: '#78716C',
  textTertiary: '#A8A29E',
  textInverted: '#ffffff',

  // Brand
  primary: '#000000',
  primaryLight: '#F5F5F4',
  onPrimary: '#ffffff',

  // Borders
  border: '#E7E5E4',
  borderSecondary: '#ECEAE8',
  borderTertiary: '#F2F1EF',

  // Semantic
  error: '#DC2626',
  errorBackground: '#FEE2E2',
  warning: '#92400E',
  warningBackground: '#FEF3C7',
  success: '#16a34a',
  successBackground: '#E8F5E9',
  link: '#1C1917',

  // Component-specific
  tabIconDefault: '#A8A29E',
  tabIconActive: '#000000',
  cardPlaceholder: '#E7E5E4',
  skeleton: '#E7E5E4',
  pressedOverlay: '#FAFAF9',
  switchTrackOff: '#D6D3D1',
  categoryBackground: '#F5F5F4',
  disabled: '#D6D3D1',
  disabledText: '#A8A29E',

  // Extended / shadcn-aligned (mirrors Figma "Röbel Design System" collection)
  foreground: '#0A0A0A',
  card: '#FFFFFF',
  cardForeground: '#0A0A0A',
  popover: '#FFFFFF',
  popoverForeground: '#0A0A0A',
  primaryForeground: '#FFFFFF',
  secondary: '#F5F5F5',
  secondaryForeground: '#171717',
  muted: '#F5F5F5',
  mutedForeground: '#78716C',
  accent: '#F5F5F5',
  accentForeground: '#171717',
  destructive: '#EF4444',
  destructiveForeground: '#FAFAFA',
  input: '#E5E5E5',
  ring: '#000000',
  info: '#3B82F6',
  infoBackground: '#DBEAFE',
  infoForeground: '#FFFFFF',
  successForeground: '#FFFFFF',
  warningForeground: '#171717',
  chart1: '#E76E50',
  chart2: '#2A9D90',
  chart3: '#274754',
  chart4: '#E8C468',
  chart5: '#F4A462',
} as const;

/**
 * "Dim" — the soft grey dark theme (was the only dark theme before the
 * pure-black "Dark" theme below was added).
 */
export const dimColors = {
  // Backgrounds — the agent chat's palette (2026-11-24): near-black page #0B0B0C, cards lifted to
  // #1C1C1E with a soft halo (chat "Für dich" card), chips/inputs #26262A.
  background: '#0B0B0C',
  /** Stage behind sheets and stacked cards — darker than the surface so the sheet lifts. */
  backdrop: '#000000',
  surface: '#26262A',
  surfaceSecondary: '#1F1F22',
  feedBackground: '#0B0B0C',
  /** Sheets/dialogs sit a few steps above the #18191B page. */
  sheet: '#141416',
  scrim: 'rgba(0, 0, 0, 0.55)',

  // Text
  textPrimary: '#e8eaed',
  textSecondary: '#A8A29E',
  textTertiary: '#78716C',
  textInverted: '#202124',

  // Brand
  primary: '#FFFFFF',
  primaryLight: '#2E2B28',
  onPrimary: '#0C0A09',

  // Borders
  border: '#2C2C30',
  borderSecondary: '#5f6368',
  borderTertiary: '#5f6368',

  // Semantic
  error: '#f87171',
  errorBackground: '#450a0a',
  warning: '#fbbf24',
  warningBackground: '#422006',
  success: '#4ade80',
  successBackground: '#1a3a2a',
  link: '#E7E5E4',

  // Component-specific
  tabIconDefault: '#A8A29E',
  tabIconActive: '#FFFFFF',
  cardPlaceholder: '#26262A',
  skeleton: '#222225',
  pressedOverlay: '#26262A',
  switchTrackOff: '#5f6368',
  categoryBackground: '#2E2B28',
  disabled: '#5f6368',
  disabledText: '#78716C',

  // Extended / shadcn-aligned (mirrors Figma "Röbel Design System" collection)
  foreground: '#E8EAED',
  card: '#1C1C1E',
  cardForeground: '#E8EAED',
  popover: '#1C1C1E',
  popoverForeground: '#E8EAED',
  primaryForeground: '#0C0A09',
  secondary: '#26262A',
  secondaryForeground: '#E8EAED',
  muted: '#26262A',
  mutedForeground: '#A8A29E',
  accent: '#26262A',
  accentForeground: '#E8EAED',
  destructive: '#7F1D1D',
  destructiveForeground: '#E8EAED',
  input: '#2C2C30',
  ring: '#FFFFFF',
  info: '#5C9AF8',
  infoBackground: '#1E3A8A',
  infoForeground: '#E8EAED',
  successForeground: '#E8EAED',
  warningForeground: '#171717',
  chart1: '#2563EB',
  chart2: '#2DBA8E',
  chart3: '#E6892E',
  chart4: '#A858CE',
  chart5: '#DD3870',
} as const;

/**
 * "Dark" — pure black (#000) for OLED screens. Derived from Dim: every
 * background layer goes to #000 and the surfaces/borders drop one step so
 * they still read against black. Text, brand and semantic colors stay as Dim.
 */
export const darkColors = {
  ...dimColors,

  // Backgrounds — no stage darker than black exists, so backdrop == background.
  background: '#000000',
  backdrop: '#000000',
  surface: '#202327',
  surfaceSecondary: '#16181C',
  feedBackground: '#000000',
  /** iOS elevated system background — lifts sheets off pure black. */
  sheet: '#1C1C1E',
  scrim: 'rgba(0, 0, 0, 0.6)',

  // Brand — primary stays white (inherited from Dim); stone tint for the light variant.
  primaryLight: '#1C1917',
  categoryBackground: '#1C1917',

  // Borders
  border: '#2F3336',
  borderSecondary: '#3E4144',
  borderTertiary: '#3E4144',

  // Component-specific
  cardPlaceholder: '#202327',
  skeleton: '#202327',
  pressedOverlay: '#16181C',
  switchTrackOff: '#3E4144',
  disabled: '#3E4144',

  // Extended / shadcn-aligned
  card: '#000000',
  popover: '#000000',
  secondary: '#1A1B1E',
  muted: '#1A1B1E',
  accent: '#1A1B1E',
  input: '#2F3336',
} as const;

/** Token names from the light palette; values widened so every palette fits. */
export type ColorTokens = { readonly [K in keyof typeof lightColors]: string };
export type ColorKey = keyof ColorTokens;

/** A concrete palette; `dim` and `dark` both render with a dark color scheme. */
export type ThemeVariant = 'light' | 'dim' | 'dark';

export const colors = {
  light: lightColors,
  dim: dimColors,
  dark: darkColors,
} as const;
