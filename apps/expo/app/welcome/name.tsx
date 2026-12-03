import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { NameStep } from '@/components/onboarding/steps';
import { useWizardStep } from '@/components/onboarding/useWizardStep';
import { useWelcomeWizard } from '@/context/WelcomeWizardContext';
import { isSingleStep } from '@/lib/profile-completion';

export default function WelcomeNameScreen() {
  const router = useRouter();
  const step = useWizardStep('name');
  const { dispatch } = useWelcomeWizard();
  // Opened from the profile's "Profil vervollständigen" card: save this one step and go back.
  const single = isSingleStep(useLocalSearchParams<{ single?: string }>().single);
  const onName = (n: string) => dispatch({ type: 'SET_DISPLAY_NAME', payload: n });

  if (single) {
    return <NameStep mode="edit" onDone={() => router.back()} onBack={() => router.back()} onName={onName} />;
  }
  return <NameStep {...step} onName={onName} />;
}
