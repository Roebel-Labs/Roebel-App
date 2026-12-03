import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PLACE_STEP_COMPONENTS, isPlaceStepId, type PlaceStepId } from '@/components/onboarding/steps';

/**
 * Profil → Mein Ort & Interessen → one row. Renders the SAME step component as the onboarding
 * wizard in edit mode (header "Fertig", no step dots); saving goes back.
 */
export default function PlaceStepEditScreen() {
  const router = useRouter();
  const { step } = useLocalSearchParams<{ step?: string }>();
  const id: PlaceStepId = isPlaceStepId(step) ? step : 'hometown';
  const Step = PLACE_STEP_COMPONENTS[id];
  const back = () => router.back();
  const extra =
    id === 'state'
      ? { onChangeCountry: () => router.push('/settings/place/country' as any) }
      : id === 'region'
        ? { onEditHome: () => router.push('/settings/place/hometown' as any) }
        : {};
  return <Step mode="edit" onDone={back} onBack={back} {...extra} />;
}
