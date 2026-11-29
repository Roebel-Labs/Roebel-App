import React from 'react';
import { Text, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { useCreateListingWizard } from '@/context/CreateListingWizardContext';
import { useUser } from '@/context/UserContext';
import WizardFooter from '@/components/WizardFooter';
import StoryProgress from '@/components/StoryProgress';
import ListingPhotoGrid from '@/components/listing/ListingPhotoGrid';

const MAX_IMAGES = 5;

export default function PhotosScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { state, dispatch } = useCreateListingWizard();
  const { user } = useUser();

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <StoryProgress step={4} totalSteps={6} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>Zeig, was du anbietest</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Bis zu {MAX_IMAGES} Fotos. Das erste wird als Titelbild verwendet.
        </Text>

        <ListingPhotoGrid
          photos={state.mediaUrls}
          onAdd={(url) => dispatch({ type: 'ADD_PHOTO', payload: url })}
          onRemove={(index) => dispatch({ type: 'REMOVE_PHOTO', payload: index })}
          walletAddress={user?.wallet_address ?? ''}
          max={MAX_IMAGES}
        />
      </ScrollView>

      <WizardFooter onBack={() => router.back()} onNext={() => router.push('/create-listing/location')} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollView: { flex: 1, paddingHorizontal: 24, paddingTop: 24 },
  content: { paddingBottom: 32 },
  title: { fontSize: 26, fontFamily: 'MonaSans-Bold', marginBottom: 8 },
  subtitle: { fontSize: 15, fontFamily: 'MonaSans-Regular', marginBottom: 24 },
});
