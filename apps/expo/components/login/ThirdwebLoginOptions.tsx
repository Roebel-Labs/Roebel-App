/**
 * The standard sign-in options (Google, Facebook, E-Mail …) from thirdweb's ConnectEmbed, plus
 * the three illustrated benefit rows. Shared by the login bottom sheet (components/LoginDrawer)
 * and the Anmelden screen (app/welcome), so both show exactly the same thing.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { ConnectEmbed, darkTheme, lightTheme } from 'thirdweb/react';
import { client, chain } from '@/constants/thirdweb';
import { wallets } from '@/constants/wallets';
import { useTheme } from '@/context/ThemeContext';

// Ortis look for thirdweb's sign-in block: black/white accent, stone greys, no blue.
// Visual only — wallets, chain and auth flow are untouched.
const ORTIS_LIGHT = lightTheme({
  colors: {
    modalBg: '#FFFFFF',
    primaryText: '#0C0A09',
    secondaryText: '#78716C',
    accentText: '#000000',
    accentButtonBg: '#000000',
    accentButtonText: '#FFFFFF',
    primaryButtonBg: '#000000',
    primaryButtonText: '#FFFFFF',
    secondaryButtonBg: '#FFFFFF',
    secondaryButtonText: '#0C0A09',
    secondaryButtonHoverBg: '#F5F5F4',
    borderColor: '#D6D3D1',
    separatorLine: '#E7E5E4',
    tertiaryBg: '#F5F5F4',
    skeletonBg: '#E7E5E4',
    inputAutofillBg: '#F5F5F4',
    secondaryIconColor: '#78716C',
    selectedTextBg: '#0C0A09',
    selectedTextColor: '#FFFFFF',
  },
});
const ORTIS_DARK = darkTheme({
  colors: {
    modalBg: '#000000',
    primaryText: '#FAFAF9',
    secondaryText: '#A8A29E',
    accentText: '#FFFFFF',
    accentButtonBg: '#FFFFFF',
    accentButtonText: '#0C0A09',
    primaryButtonBg: '#FFFFFF',
    primaryButtonText: '#0C0A09',
    secondaryButtonBg: '#000000',
    secondaryButtonText: '#FAFAF9',
    secondaryButtonHoverBg: '#1C1917',
    borderColor: '#44403C',
    separatorLine: '#292524',
    tertiaryBg: '#1C1917',
    skeletonBg: '#292524',
    inputAutofillBg: '#1C1917',
    secondaryIconColor: '#A8A29E',
    selectedTextBg: '#FAFAF9',
    selectedTextColor: '#0C0A09',
  },
});

export function ThirdwebLoginOptions() {
  const { isDark } = useTheme();
  return (
    <ConnectEmbed
      client={client}
      autoConnect={false}
      theme={isDark ? ORTIS_DARK : ORTIS_LIGHT}
      chain={chain}
      wallets={wallets}
      showThirdwebBranding={false}
      locale={{
        signInWithEmail: 'Mit E-Mail anmelden',
        emailPlaceholder: 'E-Mail-Adresse',
        submitEmail: 'Weiter',
        emailRequired: 'E-Mail-Adresse ist erforderlich',
        invalidEmail: 'Ungültige E-Mail-Adresse',
        verifyCodePlaceholder: 'Bestätigungscode eingeben',
        verifyCodeLabel: 'Geben Sie den Code ein, den Sie per E-Mail erhalten haben',
        verifyCodeButton: 'Bestätigen',
        resendCode: 'Code erneut senden',
      }}
    />
  );
}

const BENEFITS = [
  {
    image: require('@/assets/illustration/small/encryption.png'),
    title: 'Privat und Sicher',
    text: 'Ihre Daten sind verschlüsselt und sicher',
  },
  {
    image: require('@/assets/illustration/small/coin-stack.png'),
    title: 'Tägliche Münzen erhalten',
    text: 'Kaufe Schlüssel und öffne Truhen',
  },
  {
    image: require('@/assets/illustration/small/mecky-thumbs-up.png'),
    title: 'Kommuniziere mit Mecky',
    text: 'Mecky hilft dir bei allen Fragen zu deinem Ort',
  },
];

export function LoginBenefits() {
  const { colors } = useTheme();
  return (
    <View style={styles.list}>
      {BENEFITS.map((b) => (
        <View key={b.title} style={styles.item}>
          <Image source={b.image} style={styles.illustration} resizeMode="contain" />
          <View style={styles.texts}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>{b.title}</Text>
            <Text style={[styles.text, { color: colors.textSecondary }]}>{b.text}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  illustration: { width: 64, height: 64 },
  texts: { flex: 1 },
  title: { fontSize: 16, fontFamily: 'MonaSans-Medium', marginBottom: 4 },
  text: { fontSize: 14, fontFamily: 'MonaSans-Regular' },
});
