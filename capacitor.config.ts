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
      backgroundColor: '#F4F6F5',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#F4F6F5',
    },
  },
}

export default config
