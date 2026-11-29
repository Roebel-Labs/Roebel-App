// Personal chat preferences ("Chat Plus"): designs, sounds, pins, lists, default reactions,
// focus schedules and the app icon. Stored per device in AsyncStorage; read with useChatPrefs().
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@chat_plus_prefs_v1';

export const MAX_PINNED = 10;
export const DEFAULT_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export type FocusMode = 'mute' | 'hide';

export interface FocusSchedule {
  id: string;
  name: string;
  /** 0 = Sonntag … 6 = Samstag */
  days: number[];
  /** 'HH:MM' local time; end < start means the window runs past midnight. */
  start: string;
  end: string;
  mode: FocusMode;
  /** null = alle Chats, sonst eine Chat-Liste */
  listId: string | null;
  enabled: boolean;
}

export interface ChatList {
  id: string;
  name: string;
  conversationIds: string[];
  theme?: string;
  sound?: string;
}

export interface ChatPrefs {
  onboardingSeen: boolean;
  theme: string;
  wallpaper: boolean;
  chatThemes: Record<string, string>;
  reactions: string[];
  pinned: string[];
  lists: ChatList[];
  sound: string;
  chatSounds: Record<string, string>;
  focus: FocusSchedule[];
  appIcon: string;
}

const DEFAULTS: ChatPrefs = {
  onboardingSeen: false,
  theme: 'standard',
  wallpaper: true,
  chatThemes: {},
  reactions: DEFAULT_REACTIONS,
  pinned: [],
  lists: [],
  sound: 'standard',
  chatSounds: {},
  focus: [],
  appIcon: 'default',
};

let state: ChatPrefs = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

async function load() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) state = { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    // keep defaults
  }
  loaded = true;
  emit();
}
void load();

export function getChatPrefs(): ChatPrefs {
  return state;
}

export function isChatPrefsLoaded(): boolean {
  return loaded;
}

export function updateChatPrefs(patch: Partial<ChatPrefs> | ((p: ChatPrefs) => Partial<ChatPrefs>)) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...next };
  emit();
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useChatPrefs(): ChatPrefs {
  return useSyncExternalStore(subscribe, getChatPrefs, getChatPrefs);
}

export function useChatPrefsLoaded(): boolean {
  return useSyncExternalStore(subscribe, isChatPrefsLoaded, isChatPrefsLoaded);
}

export const newId = () => Math.random().toString(36).slice(2, 10);

// ─── Derived lookups ────────────────────────────────────────────────────

/** Per-chat override → first list with a design → global design. */
export function themeIdFor(p: ChatPrefs, conversationId: string): string {
  return (
    p.chatThemes[conversationId] ??
    p.lists.find((l) => l.theme && l.conversationIds.includes(conversationId))?.theme ??
    p.theme
  );
}

export function soundIdFor(p: ChatPrefs, conversationId: string): string {
  return (
    p.chatSounds[conversationId] ??
    p.lists.find((l) => l.sound && l.conversationIds.includes(conversationId))?.sound ??
    p.sound
  );
}

export function togglePinned(conversationId: string): 'pinned' | 'unpinned' | 'full' {
  const p = getChatPrefs();
  if (p.pinned.includes(conversationId)) {
    updateChatPrefs({ pinned: p.pinned.filter((id) => id !== conversationId) });
    return 'unpinned';
  }
  if (p.pinned.length >= MAX_PINNED) return 'full';
  updateChatPrefs({ pinned: [conversationId, ...p.pinned] });
  return 'pinned';
}

export function toggleInList(listId: string, conversationId: string) {
  updateChatPrefs((p) => ({
    lists: p.lists.map((l) =>
      l.id !== listId
        ? l
        : {
            ...l,
            conversationIds: l.conversationIds.includes(conversationId)
              ? l.conversationIds.filter((id) => id !== conversationId)
              : [...l.conversationIds, conversationId],
          },
    ),
  }));
}

// ─── Focus schedules ────────────────────────────────────────────────────

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export function isScheduleActive(s: FocusSchedule, now = new Date()): boolean {
  if (!s.enabled) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  const start = toMinutes(s.start);
  const end = toMinutes(s.end);
  const today = now.getDay();
  const yesterday = (today + 6) % 7;
  if (start === end) return s.days.includes(today);
  if (start < end) return s.days.includes(today) && mins >= start && mins < end;
  // Over midnight: the evening part belongs to today, the morning part to yesterday's schedule.
  return (s.days.includes(today) && mins >= start) || (s.days.includes(yesterday) && mins < end);
}

/** Strongest active focus rule for a chat: 'hide' beats 'mute'. */
export function focusFor(p: ChatPrefs, conversationId: string, now = new Date()): FocusMode | null {
  let result: FocusMode | null = null;
  for (const s of p.focus) {
    if (!isScheduleActive(s, now)) continue;
    if (s.listId) {
      const list = p.lists.find((l) => l.id === s.listId);
      if (!list?.conversationIds.includes(conversationId)) continue;
    }
    if (s.mode === 'hide') return 'hide';
    result = 'mute';
  }
  return result;
}

export function activeSchedules(p: ChatPrefs, now = new Date()): FocusSchedule[] {
  return p.focus.filter((s) => isScheduleActive(s, now));
}
