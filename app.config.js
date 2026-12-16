/**
 * Expo dynamic config
 * Safe for:
 * - Local APK builds (Gradle)
 * - EAS builds
 * - Play Store production
 * - ensure my expo.dev also support 100% of these env vars
 */
export default ({ config }) => {
  if (process.env.EXPO_ENABLE_NEON_CLIENT === '1') {
    throw new Error('Direct Neon mobile access is disabled. Use a trusted backend API.');
  }
  const extra = { ...config.extra };
  for (const key of [
    'NEON_URL',
    'CLERK_SECRET',
    'CLERK_SECRET_KEY',
    'CLERK_DELETE_API_KEY',
    'DELETE_API_KEY',
  ]) {
    delete extra[key];
  }
  return {
    ...config,

    // App versioning
    version: '2.5.2',

    // Required for Clerk + OAuth (no proxy)
    scheme: 'dhandiary',

    name: 'DhanDiary',
    slug: 'dhandiary',

    android: {
      ...config.android,
      package: 'com.ellowdigital.dhandiary',
      versionCode: 252,
    },

    ios: {
      ...config.ios,
      buildNumber: '252',
    },

    extra: {
      ...extra,

      /**
       * ✅ PUBLIC CLIENT VARIABLES
       * Must be prefixed with EXPO_PUBLIC_
       */
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? null,

      // Direct database access in a mobile bundle is prohibited.
      EXPO_ENABLE_NEON_CLIENT: '0',
      NEON_URL: null,
    },
  };
};
