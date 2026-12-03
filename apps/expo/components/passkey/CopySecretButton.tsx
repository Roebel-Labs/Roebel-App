/**
 * Copies a secret (the 12 words or the private key) to the clipboard and clears the clipboard
 * again after CLEAR_AFTER_MS, but only if it still holds that secret (something copied in the
 * meantime is left alone). Also cleared on unmount. The label says it will be cleared.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { BigButton } from '@/components/passkey/PasskeyUi';

export const CLEAR_AFTER_MS = 60_000;

async function clearIfStill(secret: string) {
  try {
    if ((await Clipboard.getStringAsync()) === secret) await Clipboard.setStringAsync('');
  } catch {
    // Best effort: a failed read leaves the clipboard as it is.
  }
}

export default function CopySecretButton({ secret, label }: { secret: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedSecret = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (copiedSecret.current) void clearIfStill(copiedSecret.current);
    },
    [],
  );

  const copy = async () => {
    if (!secret) return;
    try {
      await Clipboard.setStringAsync(secret);
    } catch {
      return;
    }
    copiedSecret.current = secret;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void clearIfStill(secret);
      copiedSecret.current = null;
      setCopied(false);
    }, CLEAR_AFTER_MS);
  };

  return (
    <BigButton
      label={copied ? 'Kopiert – wird nach 60 Sekunden gelöscht' : label}
      kind="secondary"
      onPress={() => void copy()}
    />
  );
}
