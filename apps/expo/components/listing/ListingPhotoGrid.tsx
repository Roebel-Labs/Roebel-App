/**
 * Photo input for a listing (product or service): the first photo is the full-width Titelbild,
 * the rest fill a 2-column grid of large tiles. Every photo has a trash button; a tap opens the
 * app's lightbox. Used by the create wizard and by the edit screen.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import ImageZoomModal from '@/components/ImageZoomModal';
import { useTheme } from '@/context/ThemeContext';
import { fontFamily } from '@/constants/theme';
import { uploadMediaFile } from '@/lib/upload-media';

const GAP = 10;
const RADIUS = 16;

type Props = {
  photos: string[];
  onAdd: (url: string) => void;
  onRemove: (index: number) => void;
  walletAddress: string;
  max?: number;
};

export default function ListingPhotoGrid({ photos, onAdd, onRemove, walletAddress, max = 5 }: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [pending, setPending] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const room = max - photos.length - pending;
  const cell = width > 0 ? (width - GAP) / 2 : 0;

  const pick = async () => {
    if (room <= 0) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: room,
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.length) return;
    const assets = result.assets.slice(0, room);
    setPending((n) => n + assets.length);
    let failed = 0;
    await Promise.all(
      assets.map(async (asset) => {
        try {
          const url = await uploadMediaFile(asset.uri, walletAddress, 'image', 'marketplace');
          if (url) onAdd(url);
          else failed++;
        } catch {
          failed++;
        } finally {
          setPending((n) => n - 1);
        }
      })
    );
    if (failed > 0) Alert.alert('Upload fehlgeschlagen', failed === 1 ? 'Ein Foto konnte nicht hochgeladen werden.' : `${failed} Fotos konnten nicht hochgeladen werden.`);
  };

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  // Empty: one big drop zone in the Titelbild's shape.
  if (photos.length === 0 && pending === 0) {
    return (
      <View onLayout={onLayout}>
        <Pressable
          onPress={pick}
          accessibilityRole="button"
          accessibilityLabel="Fotos hinzufügen"
          style={[styles.empty, { borderColor: colors.border, backgroundColor: colors.surface }]}
        >
          <Ionicons name="images-outline" size={40} color={colors.textSecondary} />
          <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>Fotos hinzufügen</Text>
          <Text style={[styles.emptySub, { color: colors.textSecondary }]}>Bis zu {max} Fotos</Text>
        </Pressable>
      </View>
    );
  }

  const tiles: React.ReactNode[] = [];
  photos.forEach((uri, index) => {
    const cover = index === 0;
    tiles.push(
      <View key={uri} style={cover ? styles.cover : { width: cell, height: cell }}>
        <Pressable
          onPress={() => setLightboxIndex(index)}
          accessibilityRole="imagebutton"
          accessibilityLabel={cover ? 'Titelbild ansehen' : `Foto ${index + 1} ansehen`}
          style={styles.fill}
        >
          <Image source={{ uri }} style={[styles.fill, styles.radius]} contentFit="cover" transition={150} />
        </Pressable>
        {cover ? (
          <View style={styles.coverBadge} pointerEvents="none">
            <Text style={styles.coverBadgeText}>Titelbild</Text>
          </View>
        ) : null}
        <Pressable
          onPress={() => onRemove(index)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Foto entfernen"
          style={styles.trash}
        >
          <Ionicons name="trash-outline" size={18} color="#222222" />
        </Pressable>
      </View>
    );
  });
  for (let i = 0; i < pending; i++) {
    const cover = photos.length === 0 && i === 0;
    tiles.push(
      <View
        key={`pending-${i}`}
        style={[cover ? styles.cover : { width: cell, height: cell }, styles.radius, styles.center, { backgroundColor: colors.surface }]}
      >
        <ActivityIndicator color={colors.textSecondary} />
      </View>
    );
  }
  if (room > 0) {
    tiles.push(
      <Pressable
        key="add"
        onPress={pick}
        accessibilityRole="button"
        accessibilityLabel="Weitere Fotos hinzufügen"
        style={[{ width: cell, height: cell }, styles.add, { borderColor: colors.border, backgroundColor: colors.surface }]}
      >
        <Ionicons name="add" size={32} color={colors.textSecondary} />
        <Text style={[styles.addText, { color: colors.textSecondary }]}>Hinzufügen</Text>
      </Pressable>
    );
  }

  return (
    <View onLayout={onLayout} style={styles.grid}>
      {width > 0 ? tiles : null}
      <ImageZoomModal
        visible={lightboxIndex !== null}
        images={photos}
        initialIndex={lightboxIndex ?? 0}
        onClose={() => setLightboxIndex(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  cover: { width: '100%', aspectRatio: 4 / 3 },
  fill: { width: '100%', height: '100%' },
  radius: { borderRadius: RADIUS, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  coverBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  coverBadgeText: { fontFamily: fontFamily.semiBold, fontSize: 13, color: '#222222' },
  trash: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    borderRadius: RADIUS,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addText: { fontFamily: fontFamily.medium, fontSize: 14 },
  empty: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: RADIUS,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyTitle: { fontFamily: fontFamily.semiBold, fontSize: 17, marginTop: 6 },
  emptySub: { fontFamily: fontFamily.regular, fontSize: 14 },
});
