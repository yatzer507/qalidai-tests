---
name: skl-req-prd-analysis
description: Revisa una historia (PRD) antes de diseñar pruebas y convierte huecos y ambigüedades en preguntas y un borrador de comentario para Jira. Úsala después del intake y antes de agt-dsn-scenario-architect.
---

# Revisión del PRD (skl-req-prd-analysis)

Las preguntas reemplazan a los supuestos.

1. `npm run prd:revisar -- <CLAVE>` → `reports/prd/<CLAVE>.md` y `.json` con veredicto (`lista`, `con-preguntas`,
   `bloqueada`) y hallazgos deterministas: palabras no medibles, rendimiento sin cifra, sin caminos de error, sin roles,
   datos sin límites, criterios largos o duplicados, pantalla sin diseño.
2. Lee la historia y agrega tu criterio en el `.md`: reglas de negocio que se contradicen, estados no descritos,
   interacción con otras historias (revisa `features/` y la línea base). Cada hallazgo es una pregunta concreta.
3. Borrador primero: muestra el comentario a una persona. Solo con su aprobación:
   `npm run prd:revisar -- <CLAVE> --publicar` (publica con el marcador `[qalidai-prd]`).
4. Si está `bloqueada`, no diseñes: espera respuesta. Si está `con-preguntas`, diseña marcando el supuesto en la
   descripción del escenario y vuelve a él cuando respondan.
