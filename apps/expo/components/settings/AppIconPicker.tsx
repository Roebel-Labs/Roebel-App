import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/context/ThemeContext';
import { useSnackbar } from '@/context/SnackbarContext';
import { APP_ICONS } from '@/lib/chat-plus/catalog';
import { appIconAppliesOnLeave, appIconsSupported, currentAppIcon, setAppIcon } from '@/lib/chat-plus/app-icon';
import { updateChatPrefs } from '@/lib/chat-plus/prefs';

/**
 * Grid of alternate app icons (current one ringed). Shared by Chat extras and
 * Profil → Darstellung → App-Symbol. The native module only exists in newer builds;
 * older ones show the grid with a "Nur in neueren App-Versionen" hint.
 */
export function AppIconPicker() {
  const { colors } = useTheme();
  const { showSnackbar } = useSnackbar();
  const [selected, setSelected] = useState(() => currentAppIcon());

  const choose = async (id: string) => {
    if (!appIconsSupported) {
      showSnackbar({ message: 'Eigene App-Symbole gibt es mit dem nächsten App-Update.' });
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    const ok = await setAppIcon(id);
    if (ok) {
      setSelected(id);
      updateChatPrefs({ appIcon: id });
      if (appIconAppliesOnLeave) showSnackbar({ message: 'Das neue App-Symbol erscheint, sobald du die App verlässt.' });
    } else {
      showSnackbar({ message: 'Das App-Symbol konnte nicht geändert werden.' });
    }
  };

  return (
    <View>
      <View style={styles.grid}>
        {APP_ICONS.map((icon) => {
          const isSel = icon.id === selected;
          return (
            <Pressable
              key={icon.id}
              style={styles.cell}
              onPress={() => choose(icon.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSel }}
              accessibilityLabel={`App-Symbol ${icon.name}`}
            >
              <View style={[styles.ring, { borderColor: isSel ? colors.textPrimary : 'transparent' }]}>
                <Image source={icon.preview} style={[styles.icon, { borderColor: colors.border }]} contentFit="cover" />
              </View>
              <Text style={[styles.name, { color: isSel ? colors.textPrimary : colors.textSecondary }]}>{icon.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>
        {appIconsSupported
          ? appIconAppliesOnLeave
            ? 'Das neue Symbol erscheint auf dem Startbildschirm, sobald du die App verlässt.'
            : 'Dein Telefon zeigt nach dem Wechsel kurz einen Hinweis an – das ist normal.'
          : 'Nur in neueren App-Versionen. Mit dem nächsten Update aus dem Store geht es los.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14, paddingTop: 16 },
  cell: { width: '33.33%', alignItems: 'center', paddingVertical: 10 },
  ring: { padding: 4, borderRadius: 30, borderWidth: 2.5, borderCurve: 'continuous' },
  icon: { width: 84, height: 84, borderRadius: 22, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth },
  name: { fontSize: 14, fontFamily: 'MonaSans-Medium', marginTop: 6 },
  hint: { fontSize: 14, fontFamily: 'MonaSans-Regular', paddingHorizontal: 24, paddingTop: 8, lineHeight: 19 },
});
