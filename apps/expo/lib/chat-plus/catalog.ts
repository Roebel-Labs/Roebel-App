// Static catalogue for the chat extras: designs, sounds, app icons and the onboarding pages.

export const CHAT_PLUS_ORIGIN = 'https://www.roebel.app/chat-plus';

export interface ChatTheme {
  id: string;
  name: string;
  /** Own-bubble colour; null = app default. */
  color: string | null;
}

export const CHAT_THEMES: ChatTheme[] = [
  { id: 'standard', name: 'Standard', color: null },
  { id: 'roebel', name: 'Röbel-Blau', color: '#00498B' },
  { id: 'mueritz', name: 'Müritz', color: '#0B6E99' },
  { id: 'see', name: 'Seeblau', color: '#1F5FAD' },
  { id: 'nacht', name: 'Nacht', color: '#3B3F5C' },
  { id: 'schiefer', name: 'Schiefer', color: '#55595F' },
  { id: 'lavendel', name: 'Lavendel', color: '#6B3FA0' },
  { id: 'flieder', name: 'Flieder', color: '#8A3D8F' },
  { id: 'himbeere', name: 'Himbeere', color: '#C2255C' },
  { id: 'kirsche', name: 'Kirsche', color: '#A61E3A' },
  { id: 'ziegel', name: 'Backstein', color: '#A3361F' },
  { id: 'kupfer', name: 'Kupfer', color: '#B4541E' },
  { id: 'bernstein', name: 'Bernstein', color: '#A9761A' },
  { id: 'raps', name: 'Rapsfeld', color: '#9C8500' },
  { id: 'moos', name: 'Moos', color: '#4E6B2C' },
  { id: 'wiese', name: 'Wiese', color: '#3F7F2A' },
  { id: 'kiefer', name: 'Kiefer', color: '#1E6B4E' },
  { id: 'petrol', name: 'Petrol', color: '#0F6B6B' },
  { id: 'schilf', name: 'Schilf', color: '#7A6650' },
  { id: 'eiche', name: 'Eiche', color: '#5E4030' },
];

export function themeColor(id: string): string | null {
  return CHAT_THEMES.find((th) => th.id === id)?.color ?? null;
}

export interface ChatSound {
  id: string;
  name: string;
  /** null = Systemton */
  source: number | null;
}

export const CHAT_SOUNDS: ChatSound[] = [
  { id: 'standard', name: 'Systemton', source: null },
  { id: 'glocke', name: 'Kirchglocke', source: require('@/assets/audio/chat/glocke.wav') },
  { id: 'tropfen', name: 'Tropfen', source: require('@/assets/audio/chat/tropfen.wav') },
  { id: 'welle', name: 'Müritzwelle', source: require('@/assets/audio/chat/welle.wav') },
  { id: 'windspiel', name: 'Windspiel', source: require('@/assets/audio/chat/windspiel.wav') },
  { id: 'blubb', name: 'Blubb', source: require('@/assets/audio/chat/blubb.wav') },
  { id: 'ping', name: 'Ping', source: require('@/assets/audio/chat/ping.wav') },
  { id: 'harfe', name: 'Harfe', source: require('@/assets/audio/chat/harfe.wav') },
  { id: 'klopfen', name: 'Klopfen', source: require('@/assets/audio/chat/klopfen.wav') },
  { id: 'fanfare', name: 'Fanfare', source: require('@/assets/audio/chat/fanfare.wav') },
  { id: 'leise', name: 'Ganz leise', source: require('@/assets/audio/chat/leise.wav') },
];

export interface AppIconOption {
  id: string;
  name: string;
  preview: number;
}

/** `id` = the alternate-icon name registered in app.config.ts ('default' = primary icon). */
export const APP_ICONS: AppIconOption[] = [
  { id: 'default', name: 'Klassisch', preview: require('@/assets/images/icon.png') },
  { id: 'nacht', name: 'Nacht', preview: require('@/assets/images/app-icons/nacht.png') },
  { id: 'gold', name: 'Gold', preview: require('@/assets/images/app-icons/gold.png') },
  { id: 'pastell', name: 'Pastell', preview: require('@/assets/images/app-icons/pastell.png') },
  { id: 'sonnenuntergang', name: 'Abendrot', preview: require('@/assets/images/app-icons/sonnenuntergang.png') },
  { id: 'minze', name: 'Minze', preview: require('@/assets/images/app-icons/minze.png') },
  { id: 'winter', name: 'Winter', preview: require('@/assets/images/app-icons/winter.png') },
];

export type ChatPlusFeatureId =
  | 'themes'
  | 'stickers'
  | 'icons'
  | 'sounds'
  | 'lists'
  | 'pins'
  | 'reactions'
  | 'focus';

export interface ChatPlusFeature {
  id: ChatPlusFeatureId;
  title: string;
  body: string;
  /** Feather glyph for the overview list. */
  icon: string;
  /** Settings screen the "Ausprobieren" button opens. */
  route: string;
  cta: string;
}

export const CHAT_PLUS_FEATURES: ChatPlusFeature[] = [
  {
    id: 'stickers',
    title: 'Röbel-Sticker',
    body: 'Zwölf animierte Sticker mit Möwe, Storch, Mühle und Co. – für alle kostenlos.',
    icon: 'smile',
    route: '/messages/plus/stickers',
    cta: 'Sticker ansehen',
  },
  {
    id: 'icons',
    title: 'Eigenes App-Symbol',
    body: 'Wähle, wie die Röbel App auf deinem Startbildschirm aussieht.',
    icon: 'grid',
    route: '/messages/plus/icon',
    cta: 'Symbol wählen',
  },
  {
    id: 'themes',
    title: 'Chat-Designs',
    body: 'Gib deinen Chats deine Farbe – für alle Chats oder nur für einzelne.',
    icon: 'droplet',
    route: '/messages/plus/theme',
    cta: 'Design wählen',
  },
  {
    id: 'sounds',
    title: 'Eigene Töne',
    body: 'Kirchglocke, Müritzwelle oder Windspiel: Jeder Chat kann anders klingen.',
    icon: 'bell',
    route: '/messages/plus/sounds',
    cta: 'Töne anhören',
  },
  {
    id: 'lists',
    title: 'Chat-Listen',
    body: 'Sortiere Chats in Listen und gib allen Chats einer Liste auf einmal Design und Ton.',
    icon: 'layers',
    route: '/messages/plus/lists',
    cta: 'Liste anlegen',
  },
  {
    id: 'pins',
    title: 'Mehr Chats anpinnen',
    body: 'Bis zu zehn Chats bleiben oben in deiner Übersicht. Halte einen Chat gedrückt.',
    icon: 'map-pin',
    route: '/messages',
    cta: 'Verstanden',
  },
  {
    id: 'reactions',
    title: 'Deine Reaktionen',
    body: 'Lege fest, welche sechs Emojis beim Gedrückthalten einer Nachricht erscheinen.',
    icon: 'heart',
    route: '/messages/plus/reactions',
    cta: 'Reaktionen wählen',
  },
  {
    id: 'focus',
    title: 'Fokuszeiten',
    body: 'Schütze deine Ruhe: Chats nach Zeitplan stummschalten oder ausblenden.',
    icon: 'moon',
    route: '/messages/plus/focus',
    cta: 'Fokuszeit anlegen',
  },
];

export const onboardingAnimUrl = (id: ChatPlusFeatureId) => `${CHAT_PLUS_ORIGIN}/onboarding/${id}.webp`;
export const onboardingStillUrl = (id: ChatPlusFeatureId) => `${CHAT_PLUS_ORIGIN}/onboarding/${id}-still.webp`;
export const WALLPAPER_SOURCE = require('@/assets/images/chat-wallpaper.png');
