import React from 'react';
import { PlusScreen } from '@/components/messages/plus/PlusScreen';
import { AppIconPicker } from '@/components/settings/AppIconPicker';

export default function AppIconScreen() {
  return (
    <PlusScreen title="App-Symbol" subtitle="So erscheint Ortis auf deinem Startbildschirm.">
      <AppIconPicker />
    </PlusScreen>
  );
}
