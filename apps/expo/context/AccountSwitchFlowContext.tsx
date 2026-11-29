/**
 * Branded account switch: a full-screen overlay (Röbel mark + "Wechsle zu {Name}") covers the
 * switch, holds for at least MIN_VISIBLE_MS, then lands on the new account's Profil.
 * Pure timing/decision logic lives in lib/account-switch-flow.ts.
 */
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { usePathname } from 'expo-router';
import { useAccount } from '@/context/AccountContext';
import { useUser } from '@/context/UserContext';
import { useSnackbar } from '@/context/SnackbarContext';
import { useTheme } from '@/context/ThemeContext';
import { fontFamily } from '@/constants/theme';
import RoebelLogo from '@/components/brand/RoebelLogo';
import {
  createSwitchRunner,
  OVERLAY_FADE_IN_MS,
  OVERLAY_FADE_OUT_MS,
  parseSwitchKey,
} from '@/lib/account-switch-flow';
import { setCreatorMode } from '@/lib/navigation/creator-mode';
import { goToTab } from '@/lib/navigation/goToTab';

/** `key` is an account id, or the personal account's Anbieter key (see switchTargets). */
type FlowValue = { switchTo: (key: string) => Promise<void>; isSwitching: boolean };

const AccountSwitchFlowContext = createContext<FlowValue>({ switchTo: async () => {}, isSwitching: false });

export function useAccountSwitchFlow(): FlowValue {
  return useContext(AccountSwitchFlowContext);
}

export function AccountSwitchFlowProvider({ children }: { children: React.ReactNode }) {
  const { switchAccount, ownedAccounts } = useAccount();
  const { user } = useUser();
  const { showSnackbar } = useSnackbar();
  const pathname = usePathname();
  const [target, setTarget] = useState<string | null>(null);

  // The runner is created once; it reads the latest values through refs.
  const latest = useRef({ switchAccount, pathname, showSnackbar, ownedAccounts });
  latest.current = { switchAccount, pathname, showSnackbar, ownedAccounts };

  const runner = useMemo(
    () =>
      createSwitchRunner({
        switchAccount: async (key) => {
          const { accountId, creator } = parseSwitchKey(key);
          await latest.current.switchAccount(accountId);
          // Anbieter mode belongs to the personal account; switching to an org leaves it as it was.
          const target = latest.current.ownedAccounts.find((a) => a.id === accountId);
          if (target?.account_type === 'personal') setCreatorMode(creator);
        },
        now: () => Date.now(),
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        onStart: (id) => setTarget(id),
        onDone: () => {
          // Profil exists in every shell; the bar recomputes from the new account on its own.
          goToTab('profile', latest.current.pathname);
          setTarget(null);
        },
        onError: () => {
          setTarget(null);
          latest.current.showSnackbar({ message: 'Wechsel fehlgeschlagen' });
        },
      }),
    []
  );

  const switchTo = useCallback((id: string) => runner.run(id), [runner]);

  const parsed = target ? parseSwitchKey(target) : null;
  const targetAccount = parsed ? ownedAccounts.find((a) => a.id === parsed.accountId) : null;
  const baseName =
    targetAccount?.account_type === 'personal'
      ? user?.display_name || user?.username || targetAccount?.name
      : targetAccount?.name;
  const targetName = baseName && parsed?.creator ? `${baseName} · Anbieter` : baseName;

  const value = useMemo(() => ({ switchTo, isSwitching: target !== null }), [switchTo, target]);

  return (
    <AccountSwitchFlowContext.Provider value={value}>
      {children}
      {target ? <SwitchOverlay name={targetName ?? null} /> : null}
    </AccountSwitchFlowContext.Provider>
  );
}

function SwitchOverlay({ name }: { name: string | null }) {
  const { colors, isDark } = useTheme();
  return (
    <Animated.View
      entering={FadeIn.duration(OVERLAY_FADE_IN_MS)}
      exiting={FadeOut.duration(OVERLAY_FADE_OUT_MS)}
      style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: colors.background }]}
      accessibilityViewIsModal
      accessibilityLiveRegion="polite"
    >
      <View style={styles.center}>
        <RoebelLogo size={72} color={isDark ? '#FFFFFF' : '#000000'} animated />
        <Text style={[styles.text, { color: colors.textSecondary }]} numberOfLines={2}>
          {name ? `Wechsle zu ${name}` : 'Account wird gewechselt'}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 1000, elevation: 1000, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', paddingHorizontal: 32 },
  text: { marginTop: 20, fontFamily: fontFamily.medium, fontSize: 15, textAlign: 'center' },
});
