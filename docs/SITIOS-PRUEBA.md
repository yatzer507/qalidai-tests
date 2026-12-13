# Sitios públicos para practicar cada tipo de prueba

Sirven para ensayar el flujo completo (HU → casos → automatización → evidencia → bugs) sin depender de una app propia.
Cada sitio se configura como un ambiente más: su URL va en `config/environments/<ambiente>.json` o en `BASE_URL` / `API_BASE_URL`,
y sus datos van en `data/<ambiente>/*.json`. Nunca se escriben en el código.

> Reglas de uso: son servicios compartidos y gratuitos. Usa carga **liviana** (perfil `ci` de k6) contra terceros. Las pruebas de carga,
> estrés, picos y resistencia se corren **solo** contra una instancia propia (por ejemplo QuickPizza en local) o contra la API de tu equipo.
> Las de seguridad se corren solo en apps hechas para eso.

| Tipo de prueba               | Sitio                                                                                                                   | Qué permite practicar                                                                                      | Estado en el repo                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| UI e2e (e-commerce)          | [Sauce Demo](https://www.saucedemo.com/)                                                                                | login con usuarios con fallos programados, carrito, checkout, ordenamiento                                 | **En uso** (SCRUM-6 a 9 y 11)                          |
| UI e2e (e-commerce completo) | [Practice Software Testing](https://practicesoftwaretesting.com/)                                                       | catálogo, filtros, carrito, registro, facturas; tiene API REST propia                                      | Recomendado como siguiente                             |
| UI e2e (e-commerce + API)    | [Automation Exercise](https://www.automationexercise.com/)                                                              | registro, compra, formularios de contacto, subida de archivos, lista de APIs                               | Recomendado                                            |
| UI (componentes difíciles)   | [The Internet](https://the-internet.herokuapp.com/)                                                                     | iframes, alertas, drag and drop, tablas dinámicas, autenticación básica, cargas lentas                     | Recomendado para casos de borde                        |
| UI (formularios y widgets)   | [DemoQA](https://demoqa.com/)                                                                                           | formularios, date pickers, tablas web, ventanas y pestañas                                                 | Opcional                                               |
| UI banca / flujos con estado | [ParaBank](https://parabank.parasoft.com/)                                                                              | registro, cuentas, transferencias, préstamos (transiciones de estado y límites)                            | Opcional                                               |
| API REST                     | [DummyJSON](https://dummyjson.com/)                                                                                     | productos, auth con token, paginación con `limit`/`skip`                                                   | **En uso** (SCRUM-10)                                  |
| API REST (CRUD con auth)     | [Restful Booker](https://restful-booker.herokuapp.com/)                                                                 | reservas con token, PUT/PATCH/DELETE, errores 4xx                                                          | Recomendado                                            |
| API REST (OpenAPI)           | [Swagger Petstore](https://petstore.swagger.io/)                                                                        | contrato OpenAPI, validación de esquemas                                                                   | Recomendado para pruebas de contrato                   |
| API REST                     | [ReqRes](https://reqres.in/), [JSONPlaceholder](https://jsonplaceholder.typicode.com/), [GoREST](https://gorest.co.in/) | CRUD, paginación, códigos de error                                                                         | Opcional                                               |
| API GraphQL                  | [Countries GraphQL](https://countries.trevorblades.com/)                                                                | consultas, variables, errores de esquema                                                                   | Opcional                                               |
| Rendimiento (k6)             | [QuickPizza](https://github.com/grafana/quickpizza) (`quickpizza.grafana.com`)                                          | app de demostración de Grafana usada en la documentación de k6; se puede levantar en local para carga real | Recomendado: local para carga, público solo para smoke |
| Accesibilidad                | [Accessibility Tool Audit (GOV.UK)](https://alphagov.github.io/accessibility-tool-audit/test-cases.html)                | página con fallos de accesibilidad conocidos para validar axe                                              | Recomendado                                            |
| Visual                       | Sauce Demo con `visual_user`                                                                                            | diferencias visuales intencionadas para probar las líneas base                                             | Disponible en Sauce Demo                               |
| Mobile (emulación)           | Cualquiera de los anteriores con los proyectos `mobile` (Pixel 7, iPhone 15)                                            | diseño responsivo, toque, viewport                                                                         | **En uso**                                             |
| Mobile nativo                | [Sauce Labs sample app](https://github.com/saucelabs/sample-app-mobile)                                                 | Appium/BrowserStack (requiere cuenta)                                                                      | Futuro                                                 |
| Seguridad                    | [OWASP Juice Shop](https://owasp.org/www-project-juice-shop/) (en local)                                                | OWASP Top 10, inyección, XSS, auth rota                                                                    | Futuro, solo en local                                  |

## Cómo sumar un sitio nuevo

1. Crea o elige la historia en Jira con sus criterios y etiquetas `qa-*`.
2. Agrega el ambiente (`config/environments/<nombre>.json`) o usa `BASE_URL` / `API_BASE_URL` al lanzar desde el dashboard.
3. Agrega los alias de datos en `data/<ambiente>/*.json` (los tres ambientes).
4. Lanza el agente en fase de diseño, revisa los casos en Jira y pasa la historia a Control de calidad.

Fuentes: [awesome-sites-to-test-on](https://github.com/BMayhew/awesome-sites-to-test-on),
[guía de pruebas de carga de APIs de k6](https://grafana.com/docs/k6/latest/testing-guides/api-load-testing/).
