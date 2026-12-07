// Capacitor Cross-Platform Android & iOS Build Configuration for VYGRAM
const config = {
  appId: 'app.vygram.mobile',
  appName: 'VYGRAM',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#07070B',
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#07070B',
    },
  },
  android: {
    buildOptions: {
      keystorePath: 'android/release-keystore.jks',
      keystoreAlias: 'vygram-release',
      releaseType: 'AAB',
    },
  },
  ios: {
    contentInset: 'automatic',
    scheme: 'VYGRAM',
  },
};

export default config;
