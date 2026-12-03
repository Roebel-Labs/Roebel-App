import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useUser } from '@/context/UserContext';
import { getPlacePrefs, isRoebelHome } from '@/lib/place-prefs';
import { PLACE_STEP_IDS, type PlaceStepId } from '@/components/onboarding/steps';

/**
 * Wizard navigation for the Ortis place steps (app/welcome/<id>.tsx). Apple users skip the
 * name step (name comes from Sign in with Apple). After the last step the existing flow
 * continues: role → citizen-data only for a Röbel Heimatort (those steps are Röbel-specific),
 * everyone else goes straight to follow → consent.
 */
export function useWizardStep(id: PlaceStepId) {
  const router = useRouter();
  const { user } = useUser();
  const steps = PLACE_STEP_IDS.filter((s) => !(s === 'name' && user?.auth_provider === 'apple'));
  const stepIndex = Math.max(0, steps.indexOf(id));

  const onDone = useCallback(async () => {
    const next = steps[stepIndex + 1];
    if (next) {
      router.push(`/welcome/${next}` as any);
      return;
    }
    const prefs = await getPlacePrefs();
    router.push((isRoebelHome(prefs) ? '/welcome/role' : '/welcome/follow') as any);
    // steps is derived from props each render; stepIndex captures the position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, stepIndex, steps.length]);

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/welcome' as any);
  }, [router]);

  return { mode: 'wizard' as const, stepIndex, stepCount: steps.length, onDone, onBack };
}
