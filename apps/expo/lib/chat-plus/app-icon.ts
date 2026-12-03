// Alternate app icons. The native module only exists in builds made after expo-alternate-app-icons
// was added, so it is looked up optionally — an OTA onto an older build reports "unsupported".
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

type AltIconsModule = {
  supportsAlternateIcons: boolean;
  setAlternateAppIcon: (name: string | null) => Promise<string | null>;
  getAppIconName: () => string | null;
};

const mod = requireOptionalNativeModule<AltIconsModule>('ExpoAlternateAppIcons');

export const appIconsSupported = !!mod?.supportsAlternateIcons;

const pascal = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

// Android switches icons by enabling one launcher activity-alias and disabling the others. If the
// alias the app was started through gets disabled, Android removes the running task — the app
// "closes" on tap. So on Android the choice is stored and applied when the app goes to the
// background (the launcher shows the new icon a moment later). iOS switches immediately.
let pendingAndroidIcon: string | null = null;
let backgroundListener: { remove: () => void } | null = null;

function applyNative(id: string): Promise<unknown> {
  return mod!.setAlternateAppIcon(id === 'default' ? null : pascal(id));
}

function ensureBackgroundApply() {
  if (backgroundListener) return;
  backgroundListener = AppState.addEventListener('change', (state) => {
    if (state !== 'background' || pendingAndroidIcon === null) return;
    const id = pendingAndroidIcon;
    pendingAndroidIcon = null;
    applyNative(id).catch(() => {});
  });
}

/** True on Android: the new icon appears after leaving the app (see note above). */
export const appIconAppliesOnLeave = Platform.OS === 'android';

/** 'default' or an icon id from APP_ICONS (a pending Android choice counts as current). */
export function currentAppIcon(): string {
  if (pendingAndroidIcon !== null) return pendingAndroidIcon;
  try {
    const name = mod?.getAppIconName();
    return name ? name.toLowerCase() : 'default';
  } catch {
    return 'default';
  }
}

export async function setAppIcon(id: string): Promise<boolean> {
  if (!mod) return false;
  if (Platform.OS === 'android') {
    let native = 'default';
    try {
      const name = mod.getAppIconName();
      native = name ? name.toLowerCase() : 'default';
    } catch {
      // keep 'default'
    }
    // Choosing the icon that is already active cancels a pending change.
    pendingAndroidIcon = id === native ? null : id;
    ensureBackgroundApply();
    return true;
  }
  try {
    await applyNative(id);
    return true;
  } catch {
    return false;
  }
}
