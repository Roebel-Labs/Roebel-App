import React from 'react';
import { InterestsStep } from '@/components/onboarding/steps';
import { useWizardStep } from '@/components/onboarding/useWizardStep';

export default function WelcomeInterestsStepScreen() {
  const step = useWizardStep('interests');
  return <InterestsStep {...step} />;
}
