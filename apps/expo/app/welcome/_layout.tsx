import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSegments } from 'expo-router';
import { TransitionStack } from '@/lib/navigation/TransitionStack';
import { WelcomeWizardProvider, useWelcomeWizard } from '@/context/WelcomeWizardContext';
import { useTheme } from '@/context/ThemeContext';

// The Ortis place steps (name … interests) draw their own header (components/onboarding/StepShell).
const STEP_SCREENS = ['role', 'citizen-data', 'follow', 'consent'];

function WizardHeader() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const lastSegment = segments[segments.length - 1] || '';
  const { openExit } = useWelcomeWizard();

  if (!STEP_SCREENS.includes(lastSegment)) return null;

  return (
    <View style={[styles.header, { backgroundColor: colors.background, paddingTop: insets.top + 8 }]}>
      <Pressable onPress={openExit} style={styles.cancelButton}>
        <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Abbrechen</Text>
      </Pressable>
    </View>
  );
}

export default function WelcomeLayout() {
  return (
    <WelcomeWizardProvider>
      <WizardHeader />
      <TransitionStack screenOptions={{ headerShown: false }}>
        <TransitionStack.Screen name="index" />
        <TransitionStack.Screen name="name" />
        <TransitionStack.Screen name="birthday" />
        <TransitionStack.Screen name="country" />
        <TransitionStack.Screen name="state" />
        <TransitionStack.Screen name="hometown" />
        <TransitionStack.Screen name="region" options={{ gestureEnabled: false }} />
        <TransitionStack.Screen name="interests" />
        <TransitionStack.Screen name="role" />
        <TransitionStack.Screen name="citizen-data" />
        <TransitionStack.Screen name="follow" />
        <TransitionStack.Screen name="consent" />
      </TransitionStack>
    </WelcomeWizardProvider>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  cancelButton: {
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  cancelText: {
    fontSize: 15,
    fontFamily: 'MonaSans-Medium',
  },
});
