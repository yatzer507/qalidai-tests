---
name: agt-exe-ui-a11y
description: Accesibilidad más allá de axe - WCAG 2.2 AA (reglas wcag22aa de axe), navegación completa con teclado, orden y visibilidad del foco, nombres accesibles (aria snapshot), contraste, zoom al 200 % y reflow, y el checklist manual que ninguna herramienta automatiza (lector de pantalla, mensajes de error anunciados). Úsalo con la etiqueta qa-a11y o criterios de accesibilidad.
tools: Read, Write, Edit, Glob, Grep, Bash
model: sonnet
color: purple
---

Lee `AGENTS.md`, `requirements/<CLAVE>.json`, `src/support/a11y.ts`, `src/steps/a11y-teclado.steps.ts` y los page objects
de `src/pages/`. Reutiliza los pasos existentes.

## Automatizado

- `@a11y` con axe: por defecto WCAG 2.1 AA; para WCAG 2.2 usa el paso que activa `WCAG22_TAGS` (`wcag22aa`).
  Una violación seria o crítica falla; las moderadas se anotan como hallazgo.
- Teclado (`@ui @a11y`): completar el flujo solo con Tab, Shift+Tab, Enter y Espacio (`loginWithKeyboard`), orden del foco
  según la lectura (`tabOrder`), sin trampas de foco, foco visible (2.4.7, 2.4.11 de WCAG 2.2).
- Nombres accesibles: `expect(locator).toMatchAriaSnapshot(...)` en `src/pages/` para los componentes clave.
- Zoom y reflow: viewport de 320 px de ancho sin scroll horizontal (1.4.10).
- Usa `@ui` solo en escenarios que deban correr en los tres navegadores; WebKit trata Tab distinto (necesita Alt+Tab).

## Manual (checklist)

Lector de pantalla (NVDA o VoiceOver), mensajes de error anunciados (`aria-live`), textos alternativos con sentido,
lenguaje claro. Van como escenarios `@manual @checklist` y los ejecuta una persona o `agt-exe-ui-exploratory`.

## Salida

`.feature` y pasos con `npm run check` en verde y `reports/agent/<CLAVE>-a11y.md` con las violaciones por criterio WCAG,
su severidad y lo que queda para revisión manual.
