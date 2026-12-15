# App nativa (`@native`)

Los escenarios `@native` prueban la app instalada (`.apk`, `.aab`, `.ipa`) con **WebdriverIO + Appium 4 y
Cucumber**, sobre los mismos `.feature` en español que la web. Playwright solo maneja navegadores, así que
excluye `@native` (`playwright.config.ts`); `@mobile` sigue siendo la web en un navegador móvil.

La trazabilidad no cambia: cobertura y riesgo leen los `.feature`, y los resultados nativos se escriben en
`reports/json/native-<plataforma>/` con el formato de Playwright, así `npm run results`, `jira:sync` (subtareas
`[Caso]` y `[Ejecución]` con captura) y el dashboard los tratan igual que a la web.

## Estructura

```text
features/SCRUM-145-app-nativa.feature  # escenarios @native (historia técnica de ejemplo)
data/<ambiente>/native.json            # usuarios, textos y mensajes por alias
native/
├── config/app.ts                      # qué app y qué plataforma (variables NATIVE_*)
├── config/devices.json                # dispositivos reales de BrowserStack por plataforma
├── screens/                           # Screen Objects: los selectores viven solo aquí
├── steps/                             # pasos de Cucumber en lenguaje de negocio
├── support/hooks.ts                   # evidencia y resultados por escenario
├── wdio.shared.conf.ts                # común: features, tags, reportes
├── wdio.android.conf.ts               # Appium local + UiAutomator2
├── wdio.ios.conf.ts                   # Appium local + XCUITest (simulador, macOS)
└── wdio.browserstack.conf.ts          # BrowserStack App Automate
src/support/native-results.ts          # conversión al JSON de Playwright (con pruebas unitarias)
tools/native/app.mjs                   # baja la app de demostración (npm run native:app)
tools/native/upload.mjs                # sube tu app a BrowserStack (npm run native:upload)
```

## Comandos

| Comando                                        | Qué hace                                                  |
| ---------------------------------------------- | --------------------------------------------------------- |
| `npm run native:app`                           | Baja la app de demostración de WebdriverIO v2.2.0         |
| `npm run test:native`                          | Emulador o equipo Android (`adb devices`, `ANDROID_HOME`) |
| `npm run test:native:ios`                      | Simulador iOS (macOS con Xcode y driver XCUITest)         |
| `npm run test:native:browserstack`             | Dispositivos reales de BrowserStack App Automate          |
| `npm run native:upload -- app.apk [custom_id]` | Sube la app a BrowserStack y devuelve su `bs://`          |
| `NATIVE_TAGS=@SCRUM-145 npm run test:native`   | Filtra escenarios además de `@native`                     |

## Con tu app (.apk / .ipa)

1. Define la ruta o el id en `.env`: `NATIVE_APP_ANDROID=/ruta/app.apk`, `NATIVE_APP_IOS=/ruta/app.ipa` o
   `bs://...`. Las apps no se versionan (`apps/`, `*.apk`, `*.ipa` están en `.gitignore`).
2. Cambia los selectores de `native/screens/` y los mensajes de `data/<ambiente>/native.json` por los de tu app.
   Pide al equipo de desarrollo un `testID` / `accessibilityLabel` en cada control: así `~id` funciona igual
   en Android e iOS.
3. iOS: para dispositivos reales hace falta un **`.ipa` firmado** (desarrollo o ad-hoc); BrowserStack lo vuelve
   a firmar. Para simulador se usa el build `.app` (o `.zip`), no el `.ipa`.

## BrowserStack App Automate

1. Secrets del repo: `BROWSERSTACK_USERNAME` y `BROWSERSTACK_ACCESS_KEY`.
2. `npm run native:upload -- app.apk sprint-12` y guarda el `bs://` en la variable de repo `NATIVE_APP_ANDROID`
   (o `NATIVE_APP_IOS`), o pásalo en el campo _app_ del workflow **App nativa** (manual).
3. Dispositivos en `native/config/devices.json`; un dispositivo por paralelo (`BROWSERSTACK_PARALLELS`).
4. Condiciones reales opcionales: `NATIVE_NETWORK_PROFILE` (p. ej. `3g-umts-good`, `no-network`; plan pago),
   `NATIVE_GPS` (`lat,long`) y `NATIVE_GEO_IP` (país; solo Enterprise).

Referencias: [WebdriverIO en App Automate](https://www.browserstack.com/docs/app-automate/appium/getting-started/nodejs/webdriverio/integrate-your-tests),
[simular red](https://www.browserstack.com/docs/app-automate/appium/test-real-user-conditions/simulate-network-conditions).

## Problemas conocidos

- Emulador Android recién encendido: puede mostrar "X no responde" encima de la app. `TabBar.open` lo cierra con
  "Esperar" (`NativeAlert.dismissSystemDialogs`).
- Acentos y eñes: UiAutomator2 no los escribe de forma fiable en un campo de React Native del emulador. Usa datos
  ASCII en los campos o pruébalos en dispositivos reales de BrowserStack.
- Al fallar un escenario se guarda captura y árbol de la pantalla; en el CI el árbol sale también en el log.

## CI

- `ci.yml`, job **native-android (emulador)**: en cada PR y en la regresión diaria, emulador Android 14 con la
  app de demostración; sus resultados entran en la trazabilidad y en Jira como el resto.
- `native.yml` (manual): BrowserStack (Android o iOS, con perfil de red) o simulador iOS en macOS. Sin los
  secrets de BrowserStack, el job se salta con un aviso.
