/**
 * Account switch flow (pure parts): what a tap on "Account wechseln" does, and the timing of the
 * branded switch overlay (like Airbnb's "Switching to traveling").
 *
 *   one other target    → overlay → switch
 *   two or more others  → picker sheet → overlay → switch
 *
 * Targets are accounts, with the personal account listed twice (Persönlich + Anbieter).
 */
import type { Account } from './types';

/** The overlay stays up at least this long so the switch reads as a deliberate moment. */
export const MIN_VISIBLE_MS = 900;
export const OVERLAY_FADE_IN_MS = 150;
export const OVERLAY_FADE_OUT_MS = 200;
/** RN fetch has no timeout: a black-holed switch must not leave the full-screen overlay up forever. */
export const SWITCH_TIMEOUT_MS = 10_000;

export type SwitchStart = { kind: 'direct'; targetId: string } | { kind: 'sheet' } | { kind: 'none' };

/**
 * A row in "Account wechseln". The personal account appears twice: as itself and in "Anbieter"
 * mode (Dashboard + Chat shell, see lib/navigation/creator-mode.ts). `key` is what switchTo takes.
 */
export type SwitchTarget = { key: string; account: Account; creator: boolean };

const CREATOR_SUFFIX = ':anbieter';

export function switchTargets(accounts: Account[]): SwitchTarget[] {
  return accounts.flatMap((account) =>
    account.account_type === 'personal'
      ? [
          { key: account.id, account, creator: false },
          { key: account.id + CREATOR_SUFFIX, account, creator: true },
        ]
      : [{ key: account.id, account, creator: false }]
  );
}

export function parseSwitchKey(key: string): { accountId: string; creator: boolean } {
  return key.endsWith(CREATOR_SUFFIX)
    ? { accountId: key.slice(0, -CREATOR_SUFFIX.length), creator: true }
    : { accountId: key, creator: false };
}

/** Key of the row that is currently active (the personal account's mode decides which of its two rows). */
export function activeSwitchKey(activeId: string | null, accounts: Account[], creatorMode: boolean): string | null {
  if (!activeId) return null;
  const active = accounts.find((a) => a.id === activeId);
  return active?.account_type === 'personal' && creatorMode ? activeId + CREATOR_SUFFIX : activeId;
}

export function decideSwitchStart(input: { activeId: string | null; accounts: Account[]; creatorMode?: boolean }): SwitchStart {
  const activeKey = activeSwitchKey(input.activeId, input.accounts, !!input.creatorMode);
  const others = switchTargets(input.accounts).filter((t) => t.key !== activeKey);
  if (others.length === 0) return { kind: 'none' };
  if (others.length === 1) return { kind: 'direct', targetId: others[0].key };
  return { kind: 'sheet' };
}

/** Avatar on the pill: the one account you would switch to, otherwise the current one. */
export function pillAvatarAccount(activeId: string | null, accounts: Account[]): Account | null {
  const others = accounts.filter((a) => a.id !== activeId);
  if (others.length === 1) return others[0];
  return accounts.find((a) => a.id === activeId) ?? null;
}

type RunnerDeps = {
  switchAccount: (id: string) => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  onStart: (id: string) => void;
  onDone: (id: string) => void;
  onError: (err: unknown) => void;
};

/** One switch at a time; the overlay is held for at least MIN_VISIBLE_MS. */
export function createSwitchRunner(deps: RunnerDeps): { run(id: string): Promise<void>; isRunning(): boolean } {
  let running = false;
  return {
    isRunning: () => running,
    async run(id: string) {
      if (running) return;
      running = true;
      const startedAt = deps.now();
      deps.onStart(id);
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Account switch timed out')), SWITCH_TIMEOUT_MS);
        });
        try {
          await Promise.race([deps.switchAccount(id), timeout]);
        } finally {
          clearTimeout(timer);
        }
        const remaining = MIN_VISIBLE_MS - (deps.now() - startedAt);
        if (remaining > 0) await deps.sleep(remaining);
        running = false;
        deps.onDone(id);
      } catch (err) {
        running = false;
        deps.onError(err);
      }
    },
  };
}
