---
name: skl-gov-ship
description: Cierra el trabajo de QA: verifica con npm run check, hace commit, abre el PR y lo revisa contra AGENTS.md sin aprobarlo ni fusionarlo. Úsala al terminar una historia o una reparación.
---

# Ship (skl-gov-ship)

Solo una persona firma.

1. `npm run check` debe pasar (ESLint, Gherkin, k6, Markdown, tipos, prettier, unitarias, datos, cobertura y flujo).
   Si cambiaste agentes, skills o scripts, `npm run flujo:check` te dice si falta ubicarlos en `config/flujo-qa.json`.
2. `npm run qa:estado -- --resumen "..." --siguiente "..."` y commit (Conventional Commits, cabecera ≤ 100).
3. Abre el PR con: historias, criterios cubiertos, riesgo, evidencia (enlace a la ejecución), borradores de bug y
   preguntas abiertas del PRD.
4. Pide la revisión de `agt-gov-pr-reviewer` (etiqueta `revision-ia`). Corrige lo que señale.
5. No apruebes, no fusiones y no liberes: avisa a la persona que está listo para su revisión.
