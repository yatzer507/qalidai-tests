# Planes de prueba (specs/)

Aquí el agente `agt-exe-ui-planner` guarda el plan de cada historia (`specs/<CLAVE>.md`) después de explorar la app
con el navegador. El plan alimenta a `agt-exe-ui-synthesizer`, que verifica los selectores en vivo.
Los casos oficiales siguen siendo los `.feature`; estos planes son el registro de la exploración.
