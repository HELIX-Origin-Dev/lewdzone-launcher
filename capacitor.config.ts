import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.helixorigin.lewdzone.launcher',
  appName: 'LewdZone Launcher',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  android: {
    backgroundColor: '#0b0c12',
    allowMixedContent: false,
    captureInput: true,
  },
};

export default config;
