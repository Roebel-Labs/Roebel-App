import React from 'react';
import { HometownStep } from '@/components/onboarding/steps';
import { useWizardStep } from '@/components/onboarding/useWizardStep';

export default function WelcomeHometownStepScreen() {
  const step = useWizardStep('hometown');
  return <HometownStep {...step} />;
}
