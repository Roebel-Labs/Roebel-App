import React from 'react';
import { StateStep } from '@/components/onboarding/steps';
import { useWizardStep } from '@/components/onboarding/useWizardStep';

export default function WelcomeStateStepScreen() {
  const step = useWizardStep('state');
  // "Ändern" = back to the country step (the previous one).
  return <StateStep {...step} onChangeCountry={step.onBack} />;
}
