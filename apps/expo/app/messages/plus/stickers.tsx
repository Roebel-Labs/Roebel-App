import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { PlusScreen, SectionTitle, plusStyles } from '@/components/messages/plus/PlusScreen';
import { chatFont, useChatTokens } from '@/components/chat/tokens';
import { FREE_STICKERS } from '@/lib/chat-plus/stickers';

export default function StickersScreen() {
  const t = useChatTokens();
  const [hero, ...rest] = FREE_STICKERS;
  return (
    <PlusScreen title="Röbel-Sticker" subtitle="Die Röbel-Freunde – animiert und für alle kostenlos.">
      <View style={styles.hero}>
        <Image source={{ uri: hero.asset_url }} style={styles.heroImage} contentFit="contain" autoplay />
      </View>
      <SectionTitle>Röbel-Freunde · 12 Sticker</SectionTitle>
      <View style={styles.grid}>
        {[hero, ...rest].map((s) => (
          <View key={s.id} style={styles.cell}>
            <Image source={{ uri: s.asset_url }} style={styles.sticker} contentFit="contain" autoplay />
            <Text style={[styles.name, { color: t.textSecondary }]} numberOfLines={1}>
              {s.name}
            </Text>
          </View>
        ))}
      </View>
      <Text style={[plusStyles.hint, { color: t.textSecondary }]}>
        Im Chat findest du sie über das Smiley-Symbol im Eingabefeld – ganz oben unter „Röbel-Freunde“. Sie
        funktionieren auch in Kommentaren und Beiträgen.
      </Text>
    </PlusScreen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: 8 },
  heroImage: { width: 200, height: 200 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 },
  cell: { width: '25%', alignItems: 'center', paddingVertical: 8 },
  sticker: { width: 76, height: 76 },
  name: { fontSize: 12, fontFamily: chatFont.medium, marginTop: 2 },
});
