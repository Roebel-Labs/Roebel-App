import type React from 'react';
import type { StepProps } from '@/components/onboarding/StepShell';
import { NameStep } from './NameStep';
import { BirthdayStep } from './BirthdayStep';
import { CountryStep } from './CountryStep';
import { StateStep } from './StateStep';
import { HometownStep } from './HometownStep';
import { RegionStep } from './RegionStep';
import { InterestsStep } from './InterestsStep';

export { NameStep, BirthdayStep, CountryStep, StateStep, HometownStep, RegionStep, InterestsStep };

/** The Ortis onboarding steps, in wizard order (route = /welcome/<id>). */
export const PLACE_STEP_IDS = ['name', 'birthday', 'country', 'state', 'hometown', 'region', 'interests'] as const;
export type PlaceStepId = (typeof PLACE_STEP_IDS)[number];

export const PLACE_STEP_TITLES: Record<PlaceStepId, string> = {
  name: 'Name',
  birthday: 'Geburtstag',
  country: 'Land',
  state: 'Bundesland',
  hometown: 'Heimatort',
  region: 'Mein Gebiet',
  interests: 'Interessen',
};

export const PLACE_STEP_COMPONENTS: Record<PlaceStepId, React.ComponentType<StepProps & Record<string, unknown>>> = {
  name: NameStep as React.ComponentType<StepProps & Record<string, unknown>>,
  birthday: BirthdayStep,
  country: CountryStep,
  state: StateStep as React.ComponentType<StepProps & Record<string, unknown>>,
  hometown: HometownStep,
  region: RegionStep as React.ComponentType<StepProps & Record<string, unknown>>,
  interests: InterestsStep,
};

export function isPlaceStepId(x: unknown): x is PlaceStepId {
  return typeof x === 'string' && (PLACE_STEP_IDS as readonly string[]).includes(x);
}
