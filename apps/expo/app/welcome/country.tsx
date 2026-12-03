import React from 'react';
import { CountryStep } from '@/components/onboarding/steps';
import { useWizardStep } from '@/components/onboarding/useWizardStep';

export default function WelcomeCountryStepScreen() {
  const step = useWizardStep('country');
  return <CountryStep {...step} />;
}
