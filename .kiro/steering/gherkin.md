---
inclusion: fileMatch
fileMatchPattern: ['features/**/*.feature', 'requirements/*.json']
---

# Gherkin y cobertura

Al escribir o editar un `.feature` aplica las reglas de Gherkin de `AGENTS.md` y las de `config/qa-rules.json`
(tags obligatorios, técnica ISTQB, riesgo, manual/automatizado, criterios calificados en features compartidos).
Después de cada cambio corre `npx gherkin-lint && npm run coverage` y corrige hasta que no haya errores.

<!-- markdownlint-disable MD018 -->

#[[file:config/qa-rules.json]] #[[file:docs/REGLAS.md]]
