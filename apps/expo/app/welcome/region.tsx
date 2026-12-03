import React from 'react';
import { RegionStep } from '@/components/onboarding/steps';
import { useWizardStep } from '@/components/onboarding/useWizardStep';

export default function WelcomeRegionStepScreen() {
  const step = useWizardStep('region');
  // Pencil next to "Hauptort" = back to the Heimatort step (the previous one).
  return <RegionStep {...step} onEditHome={step.onBack} />;
}
