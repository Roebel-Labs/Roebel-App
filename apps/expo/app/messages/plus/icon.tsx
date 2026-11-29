import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { PlusScreen, plusStyles } from '@/components/messages/plus/PlusScreen';
import { chatFont, useChatTokens } from '@/components/chat/tokens';
import { useSnackbar } from '@/context/SnackbarContext';
import { APP_ICONS } from '@/lib/chat-plus/catalog';
import { appIconsSupported, currentAppIcon, setAppIcon } from '@/lib/chat-plus/app-icon';
import { updateChatPrefs } from '@/lib/chat-plus/prefs';

export default function AppIconScreen() {
  const t = useChatTokens();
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
    } else {
      showSnackbar({ message: 'Das App-Symbol konnte nicht geändert werden.' });
    }
  };

  return (
    <PlusScreen title="App-Symbol" subtitle="So erscheint die Röbel App auf deinem Startbildschirm.">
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
              <View style={[styles.ring, { borderColor: isSel ? t.textPrimary : 'transparent' }]}>
                <Image source={icon.preview} style={styles.icon} contentFit="cover" />
              </View>
              <Text style={[styles.name, { color: isSel ? t.textPrimary : t.textSecondary }]}>{icon.name}</Text>
            </Pressable>
          );
        })}
      </View>
      {!appIconsSupported ? (
        <Text style={[plusStyles.hint, { color: t.textSecondary }]}>
          Diese App-Version kann ihr Symbol noch nicht wechseln. Mit dem nächsten Update aus dem Store geht es los.
        </Text>
      ) : (
        <Text style={[plusStyles.hint, { color: t.textSecondary }]}>
          Dein Telefon zeigt nach dem Wechsel kurz einen Hinweis an – das ist normal.
        </Text>
      )}
    </PlusScreen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14, paddingTop: 16 },
  cell: { width: '33.33%', alignItems: 'center', paddingVertical: 10 },
  ring: { padding: 4, borderRadius: 30, borderWidth: 2.5, borderCurve: 'continuous' },
  icon: { width: 84, height: 84, borderRadius: 22, borderCurve: 'continuous' },
  name: { fontSize: 14, fontFamily: chatFont.medium, marginTop: 6 },
});
