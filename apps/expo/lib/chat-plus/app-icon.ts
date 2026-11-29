// Alternate app icons. The native module only exists in builds made after expo-alternate-app-icons
// was added, so it is looked up optionally — an OTA onto an older build reports "unsupported".
import { requireOptionalNativeModule } from 'expo-modules-core';

type AltIconsModule = {
  supportsAlternateIcons: boolean;
  setAlternateAppIcon: (name: string | null) => Promise<string | null>;
  getAppIconName: () => string | null;
};

const mod = requireOptionalNativeModule<AltIconsModule>('ExpoAlternateAppIcons');

export const appIconsSupported = !!mod?.supportsAlternateIcons;

const pascal = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** 'default' or an icon id from APP_ICONS. */
export function currentAppIcon(): string {
  try {
    const name = mod?.getAppIconName();
    return name ? name.toLowerCase() : 'default';
  } catch {
    return 'default';
  }
}

export async function setAppIcon(id: string): Promise<boolean> {
  if (!mod) return false;
  try {
    await mod.setAlternateAppIcon(id === 'default' ? null : pascal(id));
    return true;
  } catch {
    return false;
  }
}
