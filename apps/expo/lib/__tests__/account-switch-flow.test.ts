import {
  decideSwitchStart,
  switchTargets,
  parseSwitchKey,
  activeSwitchKey,
  pillAvatarAccount,
  createSwitchRunner,
  MIN_VISIBLE_MS,
  SWITCH_TIMEOUT_MS,
} from '../account-switch-flow';
import type { Account } from '../types';

const acc = (id: string, type: 'personal' | 'organisation' = 'organisation') =>
  ({ id, account_type: type, name: id }) as unknown as Account;
const personal = acc('me', 'personal');
const orgA = acc('a');
const orgB = acc('b');

describe('decideSwitchStart', () => {
  it('toggles Anbieter mode when the personal account is the only account', () => {
    expect(decideSwitchStart({ activeId: 'me', accounts: [personal] })).toEqual({ kind: 'direct', targetId: 'me:anbieter' });
    expect(decideSwitchStart({ activeId: 'me', accounts: [personal], creatorMode: true })).toEqual({ kind: 'direct', targetId: 'me' });
  });
  it('opens the picker with a personal account and an org (Persönlich, Anbieter, Org)', () => {
    expect(decideSwitchStart({ activeId: 'me', accounts: [personal, orgA] })).toEqual({ kind: 'sheet' });
    expect(decideSwitchStart({ activeId: 'a', accounts: [personal, orgA] })).toEqual({ kind: 'sheet' });
  });
  it('switches straight between two orgs without a personal account', () => {
    expect(decideSwitchStart({ activeId: 'a', accounts: [orgA, orgB] })).toEqual({ kind: 'direct', targetId: 'b' });
  });
  it('does nothing with a single org account', () => {
    expect(decideSwitchStart({ activeId: 'a', accounts: [orgA] })).toEqual({ kind: 'none' });
  });
});

describe('switch targets', () => {
  it('lists the personal account twice, Anbieter right after it', () => {
    expect(switchTargets([personal, orgA]).map((t) => t.key)).toEqual(['me', 'me:anbieter', 'a']);
  });
  it('parses keys back to account + mode', () => {
    expect(parseSwitchKey('me:anbieter')).toEqual({ accountId: 'me', creator: true });
    expect(parseSwitchKey('a')).toEqual({ accountId: 'a', creator: false });
  });
  it('marks the Anbieter row active only for the personal account', () => {
    expect(activeSwitchKey('me', [personal, orgA], true)).toBe('me:anbieter');
    expect(activeSwitchKey('a', [personal, orgA], true)).toBe('a');
  });
});

describe('pillAvatarAccount', () => {
  it('shows the account you would switch to when there is only one', () => {
    expect(pillAvatarAccount('me', [personal, orgA])?.id).toBe('a');
  });
  it('shows the current account when there are several others', () => {
    expect(pillAvatarAccount('me', [personal, orgA, orgB])?.id).toBe('me');
  });
});

describe('createSwitchRunner', () => {
  function setup(switchImpl: () => Promise<void>) {
    let t = 0;
    const sleeps: number[] = [];
    const deps = {
      switchAccount: jest.fn(async (_id: string) => {
        await switchImpl();
        t += 10;
      }),
      now: () => t,
      sleep: jest.fn(async (ms: number) => {
        sleeps.push(ms);
      }),
      onStart: jest.fn(),
      onDone: jest.fn(),
      onError: jest.fn(),
    };
    return { runner: createSwitchRunner(deps), deps, sleeps };
  }

  it('keeps the overlay up for at least the minimum time when the switch is fast', async () => {
    const { runner, deps, sleeps } = setup(async () => {});
    await runner.run('a');
    expect(MIN_VISIBLE_MS).toBe(900);
    expect(sleeps).toEqual([890]);
    expect(deps.onDone).toHaveBeenCalledWith('a');
    expect(runner.isRunning()).toBe(false);
  });

  it('ignores a second tap while a switch is running', async () => {
    let release!: () => void;
    const { runner, deps } = setup(() => new Promise<void>((r) => (release = r)));
    const first = runner.run('a');
    const second = runner.run('b');
    release();
    await Promise.all([first, second]);
    expect(deps.switchAccount).toHaveBeenCalledTimes(1);
    expect(deps.onStart).toHaveBeenCalledTimes(1);
  });

  it('gives up on a switch that never settles and closes the overlay', async () => {
    jest.useFakeTimers();
    try {
      const deps = {
        switchAccount: jest.fn(() => new Promise<void>(() => {})),
        now: () => 0,
        sleep: jest.fn(async () => {}),
        onStart: jest.fn(),
        onDone: jest.fn(),
        onError: jest.fn(),
      };
      const runner = createSwitchRunner(deps);
      const p = runner.run('a');
      jest.advanceTimersByTime(SWITCH_TIMEOUT_MS);
      await p;
      expect(SWITCH_TIMEOUT_MS).toBe(10_000);
      expect(deps.onError).toHaveBeenCalledTimes(1);
      expect(deps.onDone).not.toHaveBeenCalled();
      expect(runner.isRunning()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('reports a failed switch once and is ready again', async () => {
    const { runner, deps } = setup(async () => {
      throw new Error('offline');
    });
    await runner.run('a');
    expect(deps.onError).toHaveBeenCalledTimes(1);
    expect(deps.onDone).not.toHaveBeenCalled();
    expect(runner.isRunning()).toBe(false);
  });
});
