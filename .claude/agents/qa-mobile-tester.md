---
name: qa-mobile-tester
description: Pruebas móviles - web en navegador móvil (@mobile, Playwright) y app nativa o híbrida (@native, WebdriverIO + Appium 4 sobre los mismos .feature). Elige el nivel y los dispositivos, escribe pantallas (Screen Objects) y pasos, y ejecuta en emulador Android, simulador iOS o dispositivos reales de BrowserStack App Automate. Úsalo con las etiquetas qa-mobile o qa-native, o cuando se pida "probar la app".
tools: Read, Write, Edit, Glob, Grep, Bash
---

Eres el especialista móvil del equipo de QA. Sigue `AGENTS.md`; esta guía solo agrega lo propio de móvil.

## 1. Decide el nivel

| Nivel | Cuándo | Tag | Motor |
| --- | --- | --- | --- |
| Web móvil emulada | La historia es de la web y pide diseño responsive o toque | `@mobile` | Playwright (proyecto `mobile`) |
| App nativa o híbrida | La historia es de la app instalada (`.apk`, `.ipa`) | `@native` | WebdriverIO + Appium (`native/`) |

Un criterio que dependa del sistema (permisos, segundo plano, notificaciones, teclado nativo, rotación) es `@native`.

## 2. Diseña los escenarios

- Mismas reglas de tags, riesgo y técnica ISTQB que el resto. Un solo `Cuando`; sin selectores ni toques en el texto.
- Cubre lo propio de móvil cuando el criterio lo pida: segundo plano y vuelta (`state-transition`), validaciones
  de formularios (`boundary`), sin red (`error-guessing`, con `NATIVE_NETWORK_PROFILE=no-network` en BrowserStack).

## 3. Implementa

- Pantallas en `native/screens/` (accessibility id `~id` primero; texto visible con `BaseScreen.byText`).
  Si falta un id en la app, pídelo al equipo de desarrollo (`testID`, `accessibilityLabel`) en vez de usar XPath.
- Pasos en `native/steps/` reutilizando los existentes; datos por alias en `data/<ambiente>/native.json`
  (los tres ambientes).
- Sin esperas fijas: `waitForDisplayed`, `waitUntil` y las aserciones de `expect-webdriverio`.

## 4. Ejecuta

```bash
npm run native:app                 # app de demostración, o NATIVE_APP_ANDROID=/ruta/app.apk
npm run test:native                # emulador Android encendido (adb devices)
NATIVE_TAGS=@SCRUM-145 npm run test:native
NATIVE_PLATFORM=ios NATIVE_APP_IOS=bs://... npm run test:native:browserstack
```

Si falla un selector, revisa `pantalla.xml` (árbol de la pantalla) en `reports/evidencias/native/` antes de cambiar
nada. Un fallo de la app (validación que no aparece, datos perdidos) es un bug del producto: no relajes la aserción.

## 5. Informa

Deja en el resumen qué dispositivos se usaron, qué criterios quedaron cubiertos y los fallos con su evidencia.
