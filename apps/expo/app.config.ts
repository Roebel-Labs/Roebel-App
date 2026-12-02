import 'dotenv/config';
import type { ExpoConfig } from 'expo/config';

// Several plugins write these iOS strings (expo-camera, expo-audio, webrtc);
// whichever runs last wins, so they all get the same text.
const CAMERA_PERMISSION =
  'Röbel nutzt deine Kamera, um Bestätigungs-QR-Codes zu scannen und wenn du einem Livestream beitrittst.';
const MICROPHONE_PERMISSION =
  'Röbel nutzt dein Mikrofon, wenn du einem Livestream beitrittst.';

// Adaptive-icon background per alternate icon (corner colour of assets/images/app-icons/<id>.png).
const APP_ICON_BACKGROUNDS: Record<string, string> = {
  nacht: '#000106',
  gold: '#05143D',
  pastell: '#DCB5E2',
  sonnenuntergang: '#F36654',
  minze: '#81DCB0',
  winter: '#042552',
};

const config: ExpoConfig = {
  name: 'Röbel',
  slug: 'roebel-onchain',
  // 'roebel' stays first: Linking.createURL (thirdweb redirectUrl) uses the first scheme.
  // 'ortis' is inert until the Ortis rebrand / "Connect with Ortis" (native, so it ships in the binary now).
  scheme: ['roebel', 'ortis'],
  // 3.5.0 = first XMTP-era runtime. runtimeVersion follows appVersion, so this
  // bump FENCES old 3.4.0 builds from ever receiving XMTP-era JS via OTA
  // (2026-07-10: a main-tip preview update onto the 3.4.0 runtime crash-looped
  // a device — never publish post-XMTP JS to pre-XMTP builds).
  //
  // 3.6.0 = first EAS-Observe runtime, same fence for the same reason. The root
  // layout now imports `expo-observe`, whose module resolves through
  // requireNativeModule() at import time and THROWS on a runtime that lacks the
  // native module. OTA-ing this JS onto a 3.5.0 build would white-screen it on
  // launch, and expo-updates does not roll a crashing update back.
  //
  // 3.7.0 = first SDK 56 runtime (RN 0.85, expo-observe 56 API). JS from the
  // SDK 56 tree must never be published to runtime 3.6.0 — same fence again.
  //
  // 3.8.0 = first binary with the Stripe native SDK (in-app Connect onboarding) and
  // the passkey entitlements (webcredentials:id.ortis.app, ortis:// scheme). The JS
  // guards both (lib/stripe-native.ts, passkey preview gate), but 3.7.0 is already
  // released in the stores, so a new version is required anyway.
  //
  // 3.9.0 = first binary with LiveKit/WebRTC (phone guests join a livestream) and
  // background audio (livestream PiP, Hören on the lock screen). 3.8.0 only ever
  // shipped as preview builds without WebRTC, so JS that imports
  // @livekit/react-native must never be published to runtime 3.8.0 or 3.7.0.
  version: '3.10.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  owner: 'max.brych',
  // `extra` is PUBLIC: it ships in every build's and every OTA's manifest. Only values that are
  // safe to publish belong here (public client ids, URLs, publishable keys). Secrets stay on the
  // server (apps/web API routes); see docs/SECURITY_APP_SECRETS_2026-09-27.md.
  extra: {
    eas: {
      projectId: 'cb460582-e228-4a96-8235-92eb13006239'
    },
    SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
    THIRDWEB_CLIENT_ID: process.env.EXPO_PUBLIC_THIRDWEB_CLIENT_ID || '',
    EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '',
    EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN: process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN || '',
    MINIAPP_API_BASE: process.env.EXPO_PUBLIC_MINIAPP_API_BASE || 'https://www.roebel.app',
    posthogApiKey: process.env.EXPO_PUBLIC_POSTHOG_KEY || '',
    posthogHost: process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com',
    sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN || ''
  },
  experiments: {
    typedRoutes: true,
    reactCompiler: true
  },
  plugins: [
    [
      'expo-router',
      {
        asyncRoutes: { android: false, ios: false, default: 'development' }
      }
    ],
    // No RNMapboxMapsVersion pin: @rnmapbox/maps compiles against the native
    // SDK version declared in its own package.json (10.3.5 → 11.23.1). Pinning
    // an older native SDK made :rnmapbox_maps:compileReleaseKotlin fail with
    // "Unresolved reference" on newer style APIs (EAS build 280dbb81).
    '@rnmapbox/maps',
    'expo-secure-store',
    [
      // Embed the fonts in the binary so nothing waits for them at launch
      // (hooks/useFonts.ts skips runtime loading when they are present).
      // File name == PostScript name for every file, so the same
      // fontFamily string resolves on iOS and Android.
      'expo-font',
      {
        fonts: [
          './assets/fonts/Mona-Sans/MonaSans-Regular.ttf',
          './assets/fonts/Mona-Sans/MonaSans-Medium.ttf',
          './assets/fonts/Mona-Sans/MonaSans-SemiBold.ttf',
          './assets/fonts/Mona-Sans/MonaSans-Bold.ttf',
          './assets/fonts/Mona-SemiCondensed/MonaSansSemiCondensed-Regular.ttf',
          './assets/fonts/Mona-SemiCondensed/MonaSansSemiCondensed-Medium.ttf',
          './assets/fonts/Mona-SemiCondensed/MonaSansSemiCondensed-SemiBold.ttf',
          './assets/fonts/Mona-SemiCondensed/MonaSansSemiCondensed-Bold.ttf',
          './assets/fonts/Mona-Mono/MonaSansMono-Regular.ttf',
          './assets/fonts/Mona-Mono/MonaSansMono-Medium.ttf',
          './assets/fonts/Mona-Mono/MonaSansMono-SemiBold.ttf',
          './assets/fonts/Mona-Mono/MonaSansMono-Bold.ttf',
        ],
      },
    ],
    'expo-web-browser',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Röbel nutzt deinen Standort, (1) um zu prüfen, dass du dich im Röbel/Müritz-Gebiet befindest — Voraussetzung für Beiträge im lokalen Bürger-Feed — und (2) um die Karte automatisch auf deine aktuelle Position zu zentrieren. — Röbel uses your location to (1) verify you are within the Röbel/Müritz area before allowing you to post in the local citizen feed, and (2) center the map on your current position when you open the Karte tab.',
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: CAMERA_PERMISSION,
        microphonePermission: MICROPHONE_PERMISSION,
      }
    ],
    [
      'expo-image-picker',
      {
        photosPermission: 'Die App benötigt Zugriff auf deine Fotos um Event-Flyer hochzuladen.'
      }
    ],
    [
      'expo-notifications',
      {
        icon: './assets/images/notification-icon.png',
        color: '#00498B'
      }
    ],
    // Chat extras "Eigenes App-Symbol" (lib/chat-plus/app-icon.ts). Native: needs a new build;
    // the JS side checks for the module, so OTAs onto older builds just hide the picker.
    [
      'expo-alternate-app-icons',
      ['Nacht', 'Gold', 'Pastell', 'Sonnenuntergang', 'Minze', 'Winter'].map((name) => {
        const file = name.toLowerCase();
        return {
          name,
          ios: `./assets/images/app-icons/${file}.png`,
          android: {
            foregroundImage: `./assets/images/app-icons/${file}-fg.png`,
            backgroundColor: APP_ICON_BACKGROUNDS[file],
          },
        };
      }),
    ],
    [
      'expo-calendar',
      {
        calendarPermission: 'Die App benötigt Zugriff auf deinen Kalender um Veranstaltungen zu speichern.',
      }
    ],
    'expo-updates',
    // SDK 56: the top-level `splash` key is gone from ExpoConfig — the plugin
    // is the only way to configure the native splash now.
    [
      'expo-splash-screen',
      {
        // Android-12-style splash = small centered icon on backgroundColor.
        // The adaptive-icon foreground (white windmill on TRANSPARENT) reads
        // as the bare mark on navy — splash.png (full artwork) rendered as a
        // shrunken white disc in the icon slot. AnimatedSplash.tsx picks up
        // from this icon and grows it into the full-size logo.
        image: './assets/images/adaptive-icon.png',
        imageWidth: 200,
        backgroundColor: '#00498B',
      },
    ],
    '@react-native-community/datetimepicker',
    'expo-image',
    'expo-localization',
    [
      'expo-video',
      {
        // Livestream keeps playing in PiP / with the screen locked. iOS PiP
        // needs the `audio` background mode, which this also adds.
        supportsBackgroundPlayback: true,
        supportsPictureInPicture: true,
      },
    ],
    [
      'expo-audio',
      {
        microphonePermission: MICROPHONE_PERMISSION,
        // Hören (podcasts/audiobooks) keeps playing on the lock screen.
        enableBackgroundPlayback: true,
      },
    ],
    // LiveKit: phone guests join a livestream. Adds the livekit/podspecs source
    // for LiveKitWebRTC; the webrtc plugin adds camera/mic permissions.
    '@livekit/react-native-expo-plugin',
    [
      '@config-plugins/react-native-webrtc',
      {
        cameraPermission: CAMERA_PERMISSION,
        microphonePermission: MICROPHONE_PERMISSION,
      },
    ],
    [
      '@sentry/react-native/expo',
      {
        organization: 'robel-labs',
        project: 'react-native',
      }
    ],
    './plugins/withExcludeBouncyCastle',
    './plugins/withRemoveJcenter',
    // XMTP pulls SQLCipher — switch expo-updates off the system SQLite3
    // module or the iOS build fails (see plugin header).
    './plugins/withXmtpThirdPartySQLite',
    // Stripe via CocoaPods, not SPM: SPM needs dynamic frameworks (plugin header).
    './plugins/withStripeDisableSPM',
    [
      'expo-build-properties',
      {
        // SDK 56: compileSdk/targetSdk/buildTools/AGP/NDK pins removed — take
        // Expo's defaults (kickoff rule). NDK 28+ aligns 16KB pages by default,
        // so the FLEXIBLE_PAGE_SIZES CMake arg is gone too.
        android: {
          minSdkVersion: 26,
          newArchEnabled: true,
          // Ship ARM only — x86/x86_64 are emulator-on-Intel ABIs and were
          // ~60 MB of native libs (XMTP + Mapbox) per build. Production keeps
          // 32-bit ARM for older phones (Play delivers one ABI split per
          // device); internal APKs are universal, so they carry arm64 only
          // (all local AVDs are arm64-v8a).
          // The agent profile is the exception: Expo Simulators' default
          // Android image is system-images;android-35;google_apis;x86_64, and
          // an APK without that ABI does not install.
          buildArchs:
            process.env.EAS_BUILD_PROFILE === 'production'
              ? ['armeabi-v7a', 'arm64-v8a']
              : process.env.EAS_BUILD_PROFILE === 'agent'
                ? ['arm64-v8a', 'x86_64']
                : ['arm64-v8a'],
          unstable_networkInspector: false,
          useLegacyPackaging: false,
          extraProguardRules: '-keep class androidx.** { *; }',
        },
        ios: {
          newArchEnabled: true,
          // SDK 56 / RN 0.85 minimum — expo-build-properties rejects <16.4.
          deploymentTarget: '16.4',
          extraPods: [
            {
              name: 'OpenSSL-Universal',
              configurations: ['Release', 'Debug'],
              modular_headers: true,
              version: '3.3.2000'
            }
          ]
        }
      }
    ],
    // Home-screen widget "Mini Apps" (targets/widget). Reads the App Group below.
    '@bacons/apple-targets',
    // Android home-screen widgets (widgets/, task handler in index.js). Every widget is
    // responsive from 4×1 up to 4×4 (size logic: lib/widget-layout.ts). previewImage =
    // the picker preview (assets/widgets/preview-*.png, rendered from real Röbel content
    // by scripts/render-widget-previews.py); the plugin copies it to res/drawable.
    [
      'react-native-android-widget',
      {
        widgets: [
          {
            name: 'MiniApps',
            label: 'Mini Apps',
            description: 'Deine zuletzt geöffneten Mini Apps auf einen Blick.',
            minWidth: '110dp',
            minHeight: '40dp',
            targetCellWidth: 4,
            targetCellHeight: 4,
            maxResizeWidth: '520dp',
            maxResizeHeight: '520dp',
            resizeMode: 'horizontal|vertical',
            previewImage: './assets/widgets/preview-miniapps.png',
            // 30 min (the Android minimum): re-sync so unread dots appear while the app is closed.
            updatePeriodMillis: 1800000,
          },
          {
            // Mittagstisch: one page per restaurant, ‹ › step through (widgets/content-widgets.tsx).
            name: 'Mittagstisch',
            label: 'Mittagstisch',
            description: 'Heutige Gerichte der Röbeler Restaurants.',
            minWidth: '110dp',
            minHeight: '40dp',
            targetCellWidth: 4,
            targetCellHeight: 2,
            maxResizeWidth: '520dp',
            maxResizeHeight: '520dp',
            resizeMode: 'horizontal|vertical',
            previewImage: './assets/widgets/preview-mittagstisch.png',
            updatePeriodMillis: 1800000,
          },
          {
            // Name kept from the "Diese Woche" version so placed widgets survive the update.
            name: 'EventsThisWeek',
            label: 'Events',
            description: 'Die nächsten Events in Röbel.',
            minWidth: '110dp',
            minHeight: '40dp',
            targetCellWidth: 4,
            targetCellHeight: 2,
            maxResizeWidth: '520dp',
            maxResizeHeight: '520dp',
            resizeMode: 'horizontal|vertical',
            previewImage: './assets/widgets/preview-events.png',
            updatePeriodMillis: 1800000,
          },
        ],
      },
    ],
  ],
  ios: {
    bundleIdentifier: 'com.maxbrych.roebelonchain',
    // Team from the AASA file (apps/web/public/.well-known); @bacons/apple-targets signs the widget with it.
    appleTeamId: '88879TXSXK',
    googleServicesFile: process.env.GOOGLE_SERVICES_PLIST ?? './keys/GoogleService-Info.plist',
    // Bump BY HAND every release, like versionCode below. eas.json no longer
    // auto-increments this: with a dynamic config EAS can only write back to
    // app.json, which this file overrides, so it re-incremented from the same
    // stale base on every run — v3.4.0 and v3.5.0 each shipped two production
    // builds sharing one number, and App Store Connect rejects duplicates.
    // Last submitted: 34 (v3.7.0). 35/40 = 3.8.0 preview builds only, never submitted.
    buildNumber: '37',
    // Shared with the widget extension (targets/widget): the app writes the widget
    // payload here (lib/widget-platform.ios.ts). The first EAS build after adding it asks
    // to create the App Group + the widget target's provisioning profile.
    entitlements: {
      'com.apple.security.application-groups': ['group.com.maxbrych.roebelonchain.widgets'],
    },
    supportsTablet: true,
    associatedDomains: [
      'webcredentials:thirdweb.com',
      'webcredentials:id.ortis.app',
      'applinks:thirdweb.com',
      'applinks:roebel.app',
      'applinks:www.roebel.app',
      // Inert until id.ortis.app's AASA declares applinks paths (planned: /connect only).
      'applinks:id.ortis.app'
    ],
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSCalendarsUsageDescription: 'Die App benötigt Zugriff auf deinen Kalender um Veranstaltungen zu speichern.',
      NSLocationWhenInUseUsageDescription:
        'Röbel nutzt deinen Standort, (1) um zu prüfen, dass du dich im Röbel/Müritz-Gebiet befindest — Voraussetzung für Beiträge im lokalen Bürger-Feed — und (2) um die Karte automatisch auf deine aktuelle Position zu zentrieren. — Röbel uses your location to (1) verify you are within the Röbel/Müritz area before allowing you to post in the local citizen feed, and (2) center the map on your current position when you open the Karte tab.',
    }
  },
  android: {
    package: 'com.maxbrych.roebelonchain',
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './keys/google-services.json',
    versionCode: 42,
    adaptiveIcon: {
      foregroundImage: './assets/images/adaptive-icon.png',
      backgroundColor: '#00498B'
    },
    permissions: [
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.READ_CALENDAR',
      'android.permission.WRITE_CALENDAR',
    ],
    // The webrtc config plugin adds "draw over other apps"; LiveKit camera/mic
    // calls don't need it and Play shows it as a scary permission.
    blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW'],
    intentFilters: [
      {
        autoVerify: true,
        action: 'VIEW',
        data: {
          scheme: 'https',
          host: 'thirdweb.com'
        },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // "Connect with Ortis" (future). /connect ONLY — id.ortis.app also serves
      // OIDC login pages that must keep opening in the browser.
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'id.ortis.app', pathPrefix: '/connect' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // Smart Event QR (/e/<id>) deep links — attendance reward
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/e/' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/e/' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // Ortis Studio pairing QR (roebel.app/studio/verbinden?code=…) → in-app confirmation screen
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/studio/verbinden' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/studio/verbinden' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // Event deep links
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/event' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/events' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/event' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/events' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // News deep links
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/news' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/news' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // Proposals
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/proposals' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/proposals' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // Restaurant table ordering (QR codes)
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/order' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/order' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // User profiles
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/profile' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/profile' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // Invite deep links
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/invite' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/invite' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      // Authenticated web routes (/app/*)
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/app/events' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/app/news' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/app/posts' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/app/proposals' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/app/gewerbe' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/app/angebote' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'roebel.app', pathPrefix: '/app/marktplatz' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/app/events' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/app/news' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/app/posts' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/app/proposals' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/app/gewerbe' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/app/angebote' },
        category: ['BROWSABLE', 'DEFAULT']
      },
      {
        autoVerify: true,
        action: 'VIEW',
        data: { scheme: 'https', host: 'www.roebel.app', pathPrefix: '/app/marktplatz' },
        category: ['BROWSABLE', 'DEFAULT']
      },
    ]
  },
  updates: {
    url: 'https://u.expo.dev/cb460582-e228-4a96-8235-92eb13006239',
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/images/favicon.png'
  }
};

export default config;
