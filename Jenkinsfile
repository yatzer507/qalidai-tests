// Agente autónomo de QA con Kiro CLI, disparado por Jira (Automation → webhook → Jenkins). Ver docs/JENKINS-KIRO.md.
//   "Por hacer"           → fase diseno          (feature @pendiente + subtareas [Caso])
//   "Control de calidad"  → fase automatizacion  (pasos, ejecución en QA, [Ejecución], bugs en borrador y PR)
// Credenciales de Jenkins (IDs): kiro-api-key (opcional si hay sesión local de Kiro), github-token, jira-base-url,
// jira-email, jira-api-token y jira-webhook-token (el token de la URL del webhook). El agente de Jenkins necesita
// Node 22, Kiro CLI, k6, gh y los navegadores de Playwright (imagen en qe-framework/jenkins).
pipeline {
  agent { label 'qa-kiro' }

  options {
    timeout(time: 90, unit: 'MINUTES')
    timestamps()
    ansiColor('xterm')
    buildDiscarder(logRotator(numToKeepStr: '30', artifactNumToKeepStr: '10'))
    disableConcurrentBuilds()
  }

  triggers {
    GenericTrigger(
      genericVariables: [
        [key: 'ISSUE_KEY', value: '$.issue.key', defaultValue: ''],
        [key: 'JIRA_STATUS', value: '$.issue.fields.status.name', defaultValue: ''],
        // Solo los manda el dashboard (varias historias, tipos y ambiente); Jira envía únicamente la historia y su estado
        [key: 'HOOK_KEYS', value: '$.keys', defaultValue: ''],
        [key: 'HOOK_TYPES', value: '$.types', defaultValue: ''],
        [key: 'HOOK_ENV', value: '$.env', defaultValue: '']
      ],
      causeString: 'Jira: $ISSUE_KEY → $JIRA_STATUS',
      tokenCredentialId: 'jira-webhook-token',
      regexpFilterText: '$JIRA_STATUS',
      regexpFilterExpression: '^(Por hacer|Control de calidad)$',
      printContributedVariables: true,
      printPostContent: false,
      silentResponse: false
    )
  }

  parameters {
    string(name: 'ISSUE_KEYS', defaultValue: '', description: 'Claves de Jira separadas por espacio (vacío = la que manda el webhook)')
    choice(name: 'PHASE', choices: ['auto', 'diseno', 'automatizacion'], description: 'auto = según el estado de la historia en Jira')
    string(name: 'TEST_TYPES', defaultValue: '', description: 'Tipos de prueba (ui,api,a11y,visual,perf,mobile). Vacío = el agente decide')
    choice(name: 'TEST_ENV', choices: ['qa', 'dev', 'staging'], description: 'Ambiente donde se ejecutan las pruebas')
    booleanParam(name: 'SIMULACION', defaultValue: false, description: 'Prueba del pipeline: usa el simulador de Kiro y no toca GitHub ni Jira')
    string(name: 'AGENTS_REF', defaultValue: '', description: 'Rama, etiqueta o commit del repo de agentes (vacío = kiro.config.json)')
  }

  environment {
    CI = 'true'
    AGENTS_REF = "${params.AGENTS_REF}"
    SIMULACION = "${params.SIMULACION}"
  }

  stages {
    stage('Entrada') {
      steps {
        script {
          env.KEYS = (params.ISSUE_KEYS?.trim() ?: (env.HOOK_KEYS ?: env.ISSUE_KEY ?: '')).trim()
          env.TEST_TYPES = (params.TEST_TYPES?.trim() ?: (env.HOOK_TYPES ?: '')).trim()
          env.TEST_ENV = env.HOOK_ENV ?: params.TEST_ENV
          if (!env.KEYS) {
            echo 'Sin historia: la primera corrida solo registra el webhook y los parámetros. No hay nada que probar.'
            currentBuild.description = 'Registro del webhook'
            env.SKIP = 'true'
            return
          }
          currentBuild.description = "${env.KEYS}"
          sh 'npm ci --no-audit --no-fund'
          if (params.PHASE == 'auto') {
            def estado = env.JIRA_STATUS ?: ''
            if (!estado) { error('PHASE=auto necesita el estado que manda el webhook de Jira; elige la fase a mano.') }
            env.FASE = sh(script: 'npm run -s kiro:fase -- "$JIRA_STATUS"', returnStdout: true).trim()
          } else {
            env.FASE = params.PHASE
          }
          currentBuild.displayName = "#${env.BUILD_NUMBER} ${env.FASE} ${env.KEYS}"
        }
      }
    }

    stage('Rama de la historia') {
      when { expression { env.SKIP != 'true' } }
      environment { KEYS_SAFE = "${env.KEYS}" }
      steps {
        sh '''
          echo "$KEYS_SAFE" | grep -qE '^[A-Z][A-Z0-9]+-[0-9]+( +[A-Z][A-Z0-9]+-[0-9]+)*$' || { echo "Claves inválidas"; exit 1; }
          name="qa/$(echo "$KEYS_SAFE" | tr ' ' '-' | tr '[:upper:]' '[:lower:]')"
          # Rama base de las historias (kiro.config.json → ramaBase): la línea Kiro mientras no se fusione a main
          base="$(node -p "require('./kiro.config.json').ramaBase")"
          git fetch --quiet origin "$base"
          if git ls-remote --exit-code --heads origin "$name" > /dev/null; then
            git fetch --quiet origin "$name" && git checkout -B "$name" FETCH_HEAD
          else
            git checkout -B "$name" "origin/$base"
          fi
          echo "$name" > .rama-qa
          echo "$base" > .rama-base
        '''
      }
    }

    stage('Preparar') {
      when { expression { env.SKIP != 'true' } }
      steps {
        script {
          if (!params.SIMULACION) {
            sh 'npx bddgen'
            sh 'npx playwright install chromium'
          }
        }
        withCredentials([string(credentialsId: 'github-token', variable: 'AGENTS_TOKEN')]) {
          sh 'npm run -s kiro:instalar'
        }
      }
    }

    stage('Guardia anti prompt injection') {
      when { expression { env.SKIP != 'true' && !params.SIMULACION } }
      steps {
        withCredentials([
          string(credentialsId: 'jira-base-url', variable: 'JIRA_BASE_URL'),
          string(credentialsId: 'jira-email', variable: 'JIRA_EMAIL'),
          string(credentialsId: 'jira-api-token', variable: 'API_TOKEN_JIRA')
        ]) {
          sh '''
            # shellcheck disable=SC2086
            npm run jira:pull -- $KEYS
            # shellcheck disable=SC2086
            npm run -s guard:prompt -- $KEYS
          '''
        }
      }
    }

    stage('Agente (Kiro CLI)') {
      when { expression { env.SKIP != 'true' } }
      steps {
        withCredentials([
          string(credentialsId: 'kiro-api-key', variable: 'KIRO_API_KEY'),
          string(credentialsId: 'jira-base-url', variable: 'JIRA_BASE_URL'),
          string(credentialsId: 'jira-email', variable: 'JIRA_EMAIL'),
          string(credentialsId: 'jira-api-token', variable: 'API_TOKEN_JIRA')
        ]) {
          sh '''
            # Sin clave en Jenkins, Kiro usa la sesión local (kiro-cli login) si existe
            [ -n "$KIRO_API_KEY" ] || unset KIRO_API_KEY
            [ "$SIMULACION" = true ] && export KIRO_BIN=tools/kiro/simulador.mjs
            npm run kiro:ejecutar -- --claves "$KEYS" --fase "$FASE" --ambiente "$TEST_ENV" ${TEST_TYPES:+--tipos "$TEST_TYPES"}
          '''
        }
      }
    }

    stage('Ejecutar las pruebas en QA') {
      when { expression { env.SKIP != 'true' && !params.SIMULACION && env.FASE == 'automatizacion' } }
      steps {
        sh '''
          grep_expr="@($(echo "$KEYS" | tr ' ' '|'))(?![0-9])"
          rm -rf reports/json reports/k6 test-results
          npx bddgen
          npx playwright test --grep "$grep_expr" --update-snapshots=missing || echo "Hay pruebas fallidas (se reportan en Jira)"
          mkdir -p reports/k6
          for key in $KEYS; do
            for script in perf/"$key"-*.k6.js; do
              [ -f "$script" ] || continue
              k6 run -e TEST_ENV="$TEST_ENV" -e PERF_PROFILE=ci "$script" || echo "k6 falló: $script"
            done
          done
          npm run results
        '''
      }
    }

    stage('Commit y PR') {
      when { expression { env.SKIP != 'true' && !params.SIMULACION } }
      steps {
        withCredentials([string(credentialsId: 'github-token', variable: 'GH_TOKEN')]) {
          sh '''
            set -e
            rama="$(cat .rama-qa)"
            base="$(cat .rama-base)"
            repo="$(git remote get-url origin | sed -E 's#(git@github.com:|https://github.com/)##; s#\\.git$##')"
            auth="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)"
            git config user.name "jenkins-qa-kiro"
            git config user.email "jenkins-qa-kiro@users.noreply.github.com"
            git add -A features requirements src data perf specs snapshots tests || true
            if ! git diff --cached --quiet; then
              git commit -m "test(${FASE}): ${KEYS}"
              git -c "http.extraheader=$auth" push -u origin "$rama"
            fi
            if [ "$(git rev-list --count origin/$base..HEAD)" = 0 ]; then echo "Sin cambios respecto a $base"; exit 0; fi
            npm run coverage || true
            title="test: pruebas para ${KEYS}"
            [ "$FASE" = diseno ] && title="test: casos de prueba para ${KEYS} (diseño, falta automatizar)"
            body="Agente de QA (Kiro CLI + Jenkins), fase **${FASE}**, historias **${KEYS}**.

$(cat reports/coverage/coverage.md 2>/dev/null)

## Informe del agente

$(cat reports/agent/*.md 2>/dev/null)

Ejecución: ${BUILD_URL}"
            owner="${repo%%/*}"
            number=$(gh api "repos/${repo}/pulls?head=${owner}:${rama}&state=open" --jq '.[0].number // empty')
            if [ -n "$number" ]; then
              gh api -X PATCH "repos/${repo}/pulls/${number}" -f title="$title" -f body="$body" --jq .html_url | tee .pr-url
            else
              gh api "repos/${repo}/pulls" -f title="$title" -f head="$rama" -f base="$base" -f body="$body" --jq .html_url | tee .pr-url \
                || echo "No se pudo abrir el PR (¿el token tiene permiso pull_requests: write?). Rama: $rama"
            fi
          '''
        }
      }
    }

    stage('Jira: subtareas y avisos') {
      when { expression { env.SKIP != 'true' && !params.SIMULACION } }
      steps {
        withCredentials([
          string(credentialsId: 'jira-base-url', variable: 'JIRA_BASE_URL'),
          string(credentialsId: 'jira-email', variable: 'JIRA_EMAIL'),
          string(credentialsId: 'jira-api-token', variable: 'API_TOKEN_JIRA')
        ]) {
          sh '''
            if [ "$FASE" = diseno ]; then
              # shellcheck disable=SC2086
              npm run jira:sync -- --fase diseno $KEYS
            else
              # shellcheck disable=SC2086
              npm run jira:sync -- --fase ejecucion $KEYS
              # shellcheck disable=SC2086
              npm run jira:publish -- $KEYS
            fi
            pr="$(cat .pr-url 2>/dev/null || true)"
            # shellcheck disable=SC2086
            npx tsx tools/jira/notify.ts $KEYS --fase "$FASE" ${pr:+--pr "$pr"}
          '''
        }
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'reports/kiro/**, reports/agent/**, reports/coverage/**, reports/jira/**, reports/html/**, test-results/**', allowEmptyArchive: true, fingerprint: true
    }
    failure {
      echo 'Falló el pipeline: revisa reports/kiro/*.resumen.json (código de salida de Kiro) y el log de la etapa.'
    }
  }
}
