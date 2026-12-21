import {defineConfig} from '@playwright/test';

// Exercise the actual copy synchronized by Capacitor. Native authentication,
// system pickers and device storage still require a signed iPhone run.
export default defineConfig({
  testDir:'../tests', testMatch:['balance-chart.spec.ts','wallet-import.spec.ts'],
  workers:1,timeout:60000,
  projects:[{name:'ios-bundle',use:{
    baseURL:'http://127.0.0.1:3021',locale:'en-SG',browserName:'webkit',
    launchOptions:process.env.WEBKIT_PATH?{executablePath:process.env.WEBKIT_PATH}:{},
    viewport:{width:390,height:844},isMobile:true,hasTouch:true
  }}],
  webServer:{command:'python3 -m http.server 3021 --bind 127.0.0.1 --directory ios/App/App/public',url:'http://127.0.0.1:3021'}
});
