import { faseDesdeEstado } from '../lib/kiro';

/**
 * Convierte el estado de Jira en la fase del agente. Lo usa el Jenkinsfile.
 *   npm run -s kiro:fase -- "Control de calidad"   →  automatizacion   (código 3 si el estado no dispara al agente)
 */
const fase = faseDesdeEstado(process.argv[2]);
if (!fase) {
  console.error(
    `El estado "${process.argv[2] ?? ''}" no dispara al agente (solo "Por hacer" y "Control de calidad").`,
  );
  process.exit(3);
}
console.log(fase);
