// "Neu in deinen Chats" — bottom-sheet onboarding for the chat extras. Overview list first; a row
// (or "Los geht's") opens a swipeable page per feature with its animated illustration.
import React, { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import BottomSheet, { BottomSheetBackdrop, BottomSheetView } from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { StageSheetModal } from '@/components/chat/StageSheetModal';
import { useSheetStageIndexLink } from '@/components/ui/SheetStage';
import { BlackPillButton } from '@/components/chat/BlackPillButton';
import { PagerDots } from '@/components/chat/PagerDots';
import { chatFont, useChatTokens } from '@/components/chat/tokens';
import {
  CHAT_PLUS_FEATURES,
  onboardingAnimUrl,
  onboardingStillUrl,
  type ChatPlusFeature,
} from '@/lib/chat-plus/catalog';
import { updateChatPrefs } from '@/lib/chat-plus/prefs';

// Illustrations are drawn on this flat colour; the stage card matches it in light and dark mode.
const STAGE_BG = '#E9EEF5';

export function ChatPlusOnboardingSheet({ onClose }: { onClose: () => void }) {
  const t = useChatTokens();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const sheetRef = useRef<BottomSheet>(null);
  const pagerRef = useRef<FlatList<ChatPlusFeature>>(null);
  const after = useRef<(() => void) | null>(null);
  const [page, setPage] = useState<number | null>(null); // null = overview
  const reduceMotion = useReducedMotion();
  const { animatedIndex, hasStage } = useSheetStageIndexLink();

  const pageWidth = width;
  const sheetHeight = Math.min(height * 0.9, 760);

  const close = useCallback((then?: () => void) => {
    updateChatPrefs({ onboardingSeen: true });
    after.current = then ?? null;
    sheetRef.current?.close();
  }, []);

  const backdrop = useCallback(
    (props: React.ComponentProps<typeof BottomSheetBackdrop>) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={hasStage ? 0 : 0.35} pressBehavior="close" />
    ),
    [hasStage],
  );

  const [startIndex, setStartIndex] = useState(0);
  const openPage = (i: number) => {
    setStartIndex(i);
    setPage(i);
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(e.nativeEvent.contentOffset.x / pageWidth));
  };

  const tryFeature = (f: ChatPlusFeature) => close(f.id === 'pins' ? undefined : () => router.push(f.route as any));

  return (
    <StageSheetModal onRequestClose={() => close()}>
      <BottomSheet
        ref={sheetRef}
        index={0}
        snapPoints={[sheetHeight]}
        enableDynamicSizing={false}
        animatedIndex={animatedIndex}
        enablePanDownToClose
        onClose={() => {
          onClose();
          after.current?.();
        }}
        backdropComponent={backdrop}
        backgroundStyle={{ backgroundColor: t.sheetBackground, borderRadius: 36 }}
        handleIndicatorStyle={{ backgroundColor: t.textTertiary, width: 40 }}
      >
        <BottomSheetView style={[styles.fill, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.topBar}>
            <Pressable
              hitSlop={12}
              accessibilityLabel={page === null ? 'Schließen' : 'Zur Übersicht'}
              onPress={() => (page === null ? close() : setPage(null))}
            >
              <Feather name={page === null ? 'x' : 'chevron-left'} size={26} color={t.icon} />
            </Pressable>
          </View>

          {page === null ? (
            <View style={styles.fill}>
              <View style={[styles.heroStage, { backgroundColor: STAGE_BG }]}>
                <Image
                  source={{ uri: reduceMotion ? onboardingStillUrl('stickers') : onboardingAnimUrl('stickers') }}
                  placeholder={{ uri: onboardingStillUrl('stickers') }}
                  style={styles.heroImage}
                  contentFit="contain"
                  autoplay={!reduceMotion}
                />
              </View>
              <Text style={[styles.title, { color: t.textPrimary }]}>Neu in deinen Chats</Text>
              <Text style={[styles.subtitle, { color: t.textSecondary }]}>
                Mehr Möglichkeiten, die Röbel App zu deiner zu machen – kostenlos.
              </Text>
              <View style={[styles.list, { backgroundColor: t.groupedBackground }]}>
                {CHAT_PLUS_FEATURES.map((f, i) => (
                  <Pressable
                    key={f.id}
                    onPress={() => openPage(i)}
                    accessibilityRole="button"
                    accessibilityLabel={f.title}
                    style={({ pressed }) => [styles.listRow, pressed && { opacity: 0.6 }]}
                  >
                    <Feather name={f.icon as keyof typeof Feather.glyphMap} size={20} color={t.icon} />
                    <View
                      style={[
                        styles.listRowBody,
                        i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: t.separator } : null,
                      ]}
                    >
                      <Text style={[styles.listRowText, { color: t.textPrimary }]}>{f.title}</Text>
                      <Feather name="chevron-right" size={18} color={t.textTertiary} />
                    </View>
                  </Pressable>
                ))}
              </View>
              <View style={styles.fill} />
              <BlackPillButton label="Los geht's" onPress={() => openPage(0)} style={styles.cta} />
            </View>
          ) : null}

          {page !== null ? (
          <View style={styles.fill}>
            <FlatList
              ref={pagerRef}
              data={CHAT_PLUS_FEATURES}
              keyExtractor={(f) => f.id}
              initialScrollIndex={startIndex}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={onScrollEnd}
              getItemLayout={(_, i) => ({ length: pageWidth, offset: pageWidth * i, index: i })}
              renderItem={({ item, index }) => (
                <View style={{ width: pageWidth, paddingHorizontal: 22 }}>
                  <View style={[styles.stage, { backgroundColor: STAGE_BG }]}>
                    {Math.abs(index - (page ?? 0)) <= 1 ? (
                      <Image
                        source={{ uri: reduceMotion ? onboardingStillUrl(item.id) : onboardingAnimUrl(item.id) }}
                        placeholder={{ uri: onboardingStillUrl(item.id) }}
                        style={styles.stageImage}
                        contentFit="contain"
                        autoplay={!reduceMotion}
                        accessibilityIgnoresInvertColors
                      />
                    ) : null}
                  </View>
                  <Text style={[styles.pageTitle, { color: t.textPrimary }]}>{item.title}</Text>
                  <Text style={[styles.pageBody, { color: t.textSecondary }]}>{item.body}</Text>
                </View>
              )}
            />
            <View style={styles.footer}>
              <BlackPillButton label={CHAT_PLUS_FEATURES[page].cta} onPress={() => tryFeature(CHAT_PLUS_FEATURES[page])} style={styles.cta} />
              <PagerDots count={CHAT_PLUS_FEATURES.length} index={page} style={styles.dots} />
            </View>
          </View>
          ) : null}
        </BottomSheetView>
      </BottomSheet>
    </StageSheetModal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topBar: { paddingHorizontal: 20, paddingBottom: 4, flexDirection: 'row' },
  heroStage: { alignSelf: 'center', width: 132, height: 132, borderRadius: 40, borderCurve: 'continuous', overflow: 'hidden' },
  heroImage: { width: '100%', height: '100%' },
  title: { fontSize: 28, fontFamily: chatFont.bold, letterSpacing: -0.5, textAlign: 'center', marginTop: 14 },
  subtitle: { fontSize: 16, fontFamily: chatFont.regular, textAlign: 'center', paddingHorizontal: 32, marginTop: 6, lineHeight: 21 },
  list: { marginHorizontal: 18, marginTop: 18, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, gap: 14 },
  listRowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingRight: 14 },
  listRowText: { flex: 1, fontSize: 16, fontFamily: chatFont.regular },
  cta: { marginHorizontal: 20, marginTop: 12 },
  stage: { width: '100%', aspectRatio: 1, borderRadius: 32, borderCurve: 'continuous', overflow: 'hidden', marginTop: 8 },
  stageImage: { width: '100%', height: '100%' },
  pageTitle: { fontSize: 26, fontFamily: chatFont.bold, letterSpacing: -0.4, textAlign: 'center', marginTop: 22 },
  pageBody: { fontSize: 16, fontFamily: chatFont.regular, textAlign: 'center', marginTop: 8, lineHeight: 22, paddingHorizontal: 8 },
  footer: { gap: 14 },
  dots: { marginTop: 2 },
});
