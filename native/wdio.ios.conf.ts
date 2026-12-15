import { resolveApp } from './config/app';
import { sharedConfig } from './wdio.shared.conf';

/**
 * iOS local: Appium 4 + XCUITest contra un simulador de Xcode (solo macOS).
 * Requisitos: `npx appium driver install xcuitest` y `npm run native:app -- ios` (build de simulador).
 */
export const config: WebdriverIO.Config = {
  ...sharedConfig('ios', false),
  port: 4723,
  services: [
    ['appium', { command: 'appium', args: { relaxedSecurity: true, log: './reports/native/appium.log' } }],
  ],
  capabilities: [
    {
      platformName: 'iOS',
      'appium:automationName': 'XCUITest',
      'appium:deviceName': process.env.IOS_DEVICE_NAME ?? 'iPhone 16',
      ...(process.env.IOS_PLATFORM_VERSION
        ? { 'appium:platformVersion': process.env.IOS_PLATFORM_VERSION }
        : {}),
      'appium:app': resolveApp('ios'),
      'appium:newCommandTimeout': 240,
      'appium:wdaLaunchTimeout': 240_000,
    },
  ],
};
