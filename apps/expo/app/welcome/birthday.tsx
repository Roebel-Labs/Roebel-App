import React from 'react';
import { BirthdayStep } from '@/components/onboarding/steps';
import { useWizardStep } from '@/components/onboarding/useWizardStep';

export default function WelcomeBirthdayStepScreen() {
  const step = useWizardStep('birthday');
  return <BirthdayStep {...step} />;
}
