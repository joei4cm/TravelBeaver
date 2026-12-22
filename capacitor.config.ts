const config = {
  appId: 'com.joei4cm.travelbeaver',
  appName: '海狸旅行',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#F6F2EA',
      showSpinner: false,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#F6F2EA',
    },
  },
}

export default config
