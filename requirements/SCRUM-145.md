# SCRUM-145: [Técnica] App móvil nativa: inicio de sesión, registro y formularios

## Historia

Como cliente que usa la app móvil (Android o iOS) quiero iniciar sesión, registrarme y completar formularios con validaciones claras, para usar la app sin errores ni pérdida de datos.

## Criterios de aceptación

- AC1: Con un correo válido y una clave de al menos 8 caracteres, la app confirma el inicio de sesión.
- AC2: Si el correo no tiene un formato válido, la app lo indica y no inicia sesión.
- AC3: La clave debe tener al menos 8 caracteres: con 7 se rechaza y con 8 se acepta.
- AC4: El registro exige repetir la misma clave; si no coincide, la app lo indica.
- AC5: Lo escrito en un formulario se conserva al enviar la app a segundo plano y volver.

## Riesgo

- Impacto: 4
- Probabilidad: 3

## Notas

Pruebas de app nativa con WebdriverIO + Appium (escenarios @native) sobre la app de demostración de WebdriverIO (native-demo-app v2.2.0) hasta tener la app propia (.apk/.ipa). Corren en emulador Android en el CI y en dispositivos reales de BrowserStack App Automate cuando haya cuenta.
