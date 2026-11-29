/**
 * "Anbieter" mode of the personal account: the same personal account, but with the working shell
 * (Austausch · Dashboard · Chat · Profil) for people who sell or offer services as themselves.
 * It is a device-local view preference, not a separate account; "Account wechseln" toggles it.
 */
import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'personal_creator_mode.v1';

let value = false;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function getCreatorMode(): boolean {
  return value;
}

export function setCreatorMode(on: boolean): void {
  loaded = true;
  if (value === on) return;
  value = on;
  emit();
  AsyncStorage.setItem(KEY, on ? '1' : '0').catch(() => {});
}

function loadCreatorMode(): void {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY)
    .then((v) => {
      if (v === '1' && !value) {
        value = true;
        emit();
      }
    })
    .catch(() => {});
}

export function useCreatorMode(): boolean {
  useEffect(loadCreatorMode, []);
  return useSyncExternalStore(subscribe, getCreatorMode, getCreatorMode);
}
