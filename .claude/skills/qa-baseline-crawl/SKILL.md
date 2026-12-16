---
name: qa-baseline-crawl
description: Recorre las pantallas de la app un rol a la vez, de forma reanudable, y guarda lo que muestra cada una con captura para la línea base. Úsala al incorporar una app nueva o cuando cambie mucho la navegación.
---

# Recorrido de pantallas (qa-baseline-crawl)

1. Roles y rutas en `config/linea-base.json` → `crawl` (los usuarios son alias de `data/<ambiente>/users.json`).
   Agrega en `rutasExtra` las pantallas a las que se llega sin enlace (SPA, botones).
2. Un rol a la vez: `npm run baseline:crawl -- --rol estandar`. Si se corta: `-- --rol estandar --reanudar`.
3. Solo lee: navega y observa (títulos, botones, enlaces, campos, landmarks); no envía formularios ni borra nada.
4. Revisa `reports/conocimiento/crawl-<rol>.json` y las capturas en `reports/conocimiento/capturas/<rol>/`.
5. `npm run conocimiento:actualizar` para llevarlo a la línea base.
