import { resolveApp } from './config/app';
import { sharedConfig } from './wdio.shared.conf';

/**
 * Android local: Appium 4 (lo levanta @wdio/appium-service) contra un emulador o un equipo por USB.
 * Requisitos: Android SDK con un emulador encendido (`adb devices`) y `npm run native:app`.
 */
export const config: WebdriverIO.Config = {
  ...sharedConfig('android', false),
  port: 4723,
  services: [
    ['appium', { command: 'appium', args: { relaxedSecurity: true, log: './reports/native/appium.log' } }],
  ],
  capabilities: [
    {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:deviceName': process.env.ANDROID_DEVICE_NAME ?? 'Android Emulator',
      ...(process.env.ANDROID_PLATFORM_VERSION
        ? { 'appium:platformVersion': process.env.ANDROID_PLATFORM_VERSION }
        : {}),
      'appium:app': resolveApp('android'),
      'appium:autoGrantPermissions': true,
      'appium:newCommandTimeout': 240,
      'appium:uiautomator2ServerInstallTimeout': 240_000,
      'appium:adbExecTimeout': 120_000,
    },
  ],
};
