import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ourtown.app',
  appName: '우리동네 ON',
  webDir: 'out',
  server: {
    cleartext: true,
    androidScheme: 'http'  // 🌟 [추가] 앱을 https 대신 http 모드로 실행!
  }
};

export default config;
