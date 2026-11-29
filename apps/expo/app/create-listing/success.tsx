import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';
import { useCreateListingWizard } from '@/context/CreateListingWizardContext';
import { fontFamily } from '@/constants/theme';
import { MARKETPLACE_CATEGORY_LABELS } from '@/lib/map/constants';

function priceLabel(price: string, priceType: string): string {
  if (priceType === 'free') return 'Zu verschenken';
  const n = parseFloat(String(price).replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return priceType === 'negotiable' ? 'VB' : '';
  const formatted = n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  return priceType === 'negotiable' ? `${formatted} VB` : formatted;
}

/**
 * Success after publishing a listing, in the style of the booking success screen: the new listing
 * as a preview card. "Anzeige ansehen" opens it; "Im Feed teilen" starts a post with it attached.
 */
export default function CreateListingSuccessScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, variant } = useTheme();
  const { state } = useCreateListingWizard();

  const isService = state.listingType === 'service';
  const bg = variant === 'light' ? '#F8F5F1' : colors.background;
  const cover = state.mediaUrls[0];
  const price = priceLabel(state.price, state.priceType);
  const category = state.category ? MARKETPLACE_CATEGORY_LABELS[state.category] ?? null : null;
  const place = [category, state.neighborhood].filter(Boolean).join(' · ');

  const openListing = () => {
    if (state.newListingId) router.replace(`/marketplace/${state.newListingId}` as any);
    else router.replace('/marketplace');
  };

  const shareInFeed = () => {
    router.replace({
      pathname: '/create',
      params: {
        linkedListingId: state.newListingId,
        linkedListingTitle: state.title,
        linkedListingPrice: state.priceType === 'free' ? '0' : state.price,
        linkedListingPriceType: state.priceType,
        linkedListingCategory: state.category,
        linkedListingCondition: state.condition,
        linkedListingMediaUrls: JSON.stringify(state.mediaUrls),
        linkedListingNeighborhood: state.neighborhood,
      },
    } as any);
  };

  return (
    <View style={[styles.root, { backgroundColor: bg, paddingTop: insets.top + 70, paddingBottom: insets.bottom + 16 }]}>
      <Text style={[styles.h1, { color: colors.textPrimary }]}>
        {isService ? 'Dein Angebot\nist live' : 'Deine Anzeige\nist live'}
      </Text>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>
        {isService ? 'Nachbarn finden es jetzt unter Dienstleistungen.' : 'Nachbarn finden sie jetzt im Marktplatz.'}
      </Text>

      <Pressable
        onPress={openListing}
        accessibilityRole="button"
        accessibilityLabel={`${state.title}, ansehen`}
        style={[
          styles.card,
          { backgroundColor: colors.surface },
          variant === 'light' ? styles.cardShadow : { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
        ]}
      >
        <View style={styles.imageWrap}>
          {cover ? (
            <Image source={{ uri: cover }} style={styles.image} contentFit="cover" accessible={false} />
          ) : (
            <View style={[styles.image, { backgroundColor: colors.cardPlaceholder }]} />
          )}
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Live</Text>
          </View>
        </View>
        <View style={styles.info}>
          <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={2}>
            {state.title}
          </Text>
          {price ? <Text style={[styles.price, { color: colors.textPrimary }]}>{price}</Text> : null}
          {place ? <Text style={[styles.meta, styles.metaGap, { color: colors.textSecondary }]}>{place}</Text> : null}
        </View>
      </Pressable>

      <View style={styles.flex} />
      <Pressable onPress={openListing} style={[styles.cta, { backgroundColor: colors.textPrimary }]} accessibilityRole="button">
        <Text style={[styles.ctaText, { color: colors.background }]}>{isService ? 'Angebot ansehen' : 'Anzeige ansehen'}</Text>
      </Pressable>
      <Pressable onPress={shareInFeed} style={styles.secondary} accessibilityRole="button">
        <Text style={[styles.secondaryText, { color: colors.textPrimary }]}>Im Feed teilen</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', paddingHorizontal: 24, gap: 12 },
  flex: { flex: 1 },
  h1: { fontFamily: fontFamily.heading, fontSize: 34, lineHeight: 39, textAlign: 'center' },
  sub: { fontFamily: fontFamily.regular, fontSize: 16, textAlign: 'center' },
  card: { marginTop: 22, width: '82%', maxWidth: 320, borderRadius: 28, padding: 14, gap: 12 },
  cardShadow: { boxShadow: '0px 10px 30px rgba(0,0,0,0.08)' } as any,
  imageWrap: { borderRadius: 18, overflow: 'hidden' },
  image: { width: '100%', aspectRatio: 1.35 },
  badge: { position: 'absolute', top: 12, left: 12, backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  badgeText: { fontFamily: fontFamily.semiBold, fontSize: 13, color: '#222222' },
  info: { paddingHorizontal: 4, paddingBottom: 6, gap: 3 },
  title: { fontFamily: fontFamily.bold, fontSize: 17, lineHeight: 22 },
  price: { fontFamily: fontFamily.semiBold, fontSize: 15, lineHeight: 20 },
  meta: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20 },
  metaGap: { marginTop: 6 },
  cta: { width: '100%', height: 54, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: fontFamily.semiBold, fontSize: 17 },
  secondary: { width: '100%', height: 48, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: fontFamily.semiBold, fontSize: 16, textDecorationLine: 'underline' },
});
