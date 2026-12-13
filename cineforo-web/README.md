# CineForo Web (FrontEnd en Angular)

FrontEnd de CineForo: **Angular 22 + Bootstrap 5 + Bootstrap Icons**.
Se comunica con los 3 microservicios (usuarios-ms, foro-ms, moderacion-ms) mediante `HttpClient`.
Las respuestas se guardan en **arreglos (listas) de Angular** dentro de signals, solo en memoria: la fuente de
los datos es siempre Oracle. En `localStorage` solo quedan preferencias no sensibles (bio, género favorito y
marcas de spoiler); **nunca contraseñas**. Si los microservicios no responden, el pie de página lo indica.

## Pruebas unitarias (Karma + Jasmine) y SonarQube

```bash
npm test             # modo observación en Chrome
npm run test:ci      # una ejecución, Chrome sin ventana, cobertura en coverage/cineforo-web
npm run sonar        # envía el análisis a SonarQube (requiere $env:SONAR_TOKEN)
```

| Archivo de pruebas | Qué prueba |
|---|---|
| `servicios/foro-facade.service.spec.ts` | Reglas de la fachada: carga, sesión, registro, temas, comentarios, moderación, administración, errores 401/403/404/409/500 y sin conexión |
| `servicios/api.service.spec.ts` | Método HTTP, URL y cuerpo de cada endpoint de los 3 microservicios; traducción de errores (incluye respuestas inesperadas) |
| `servicios/sesion-almacen.spec.ts` | Sesión por rol, sessionStorage, preferencias en localStorage (sin contraseñas) |
| `interceptores/usuario.interceptor.spec.ts` | Header `X-Usuario-Id` (Chain of Responsibility) |
| `guards/guards.spec.ts` | authGuard, rolGuard e invitadoGuard |
| `validadores/validadores.spec.ts` | Contraseña segura, confirmación, edad mínima, solo espacios, valores ocupados |
| `componentes/componentes.spec.ts` | Mensajes de error, reglas de contraseña, tarjeta, barra, pie de página y App |
| `paginas/*.spec.ts` | Login, registro, recuperar, perfil, inicio, categoría, tema, publicar/editar tema, moderación, administración; **doble envío** |
| `app.routes.spec.ts` | Todas las rutas con el router real y sus guards |

Doble de prueba: `testing/api-falsa.ts` reemplaza a `ApiService` y simula los 3 microservicios en memoria.

## Ejecutar

```bash
npm install
npm start          # http://localhost:4200  (proxy.conf.json reenvía /api a los puertos 8081-8083)
```

Usuarios de ejemplo (clave `Cine2026!`): `admin_cineforo` (ADMINISTRADOR), `ana_moderadora` (MODERADOR),
`juan_cinefilo`, `maria_series`, `pedro_anime`, `camila_resenas` (USUARIO).

## Páginas

| Ruta | Página | Acceso |
|---|---|---|
| `/` | Inicio: categorías, buscador y temas recientes | Todos |
| `/login` | Inicio de sesión | Invitados |
| `/registro` | Registro de usuarios | Invitados |
| `/recuperar` | Recuperar contraseña (email → código → nueva clave) | Todos |
| `/perfil` | Modificación de perfil y contraseña, mis temas | Conectados |
| `/categoria/:id` | Temas de una categoría con buscador | Todos |
| `/tema/:id` | Tema con comentarios (aviso de spoiler), edición en línea de comentarios | Todos (comentar: conectados) |
| `/nuevo-tema` | Publicar un tema | Conectados |
| `/tema/:id/editar` | Editar un tema | Autor, MODERADOR, ADMINISTRADOR |
| `/moderacion` | Banear y restaurar temas o comentarios, historial | MODERADOR, ADMINISTRADOR |
| `/admin` | Roles, estado y eliminación de usuarios; crear, editar y eliminar categorías | ADMINISTRADOR |

## Patrones de diseño

| Patrón | Dónde |
|---|---|
| **Facade** | `servicios/foro-facade.service.ts`: única puerta de entrada de las páginas; oculta almacenamiento y sesión y concentra las reglas por rol |
| **Observer** | `servicios/sesion.service.ts`: la sesión es un *signal*; barra, guards y páginas reaccionan solas al iniciar o cerrar sesión |
| **Singleton** | Servicios `providedIn: 'root'` (una sola instancia para toda la app) |
| **Chain of Responsibility** | `interceptores/usuario.interceptor.ts`: cada petición HTTP pasa por el interceptor, que agrega `X-Usuario-Id` |

## Validaciones

- Formularios reactivos con mensajes por campo (`componentes/campo-error.ts`).
- Contraseña con **7 reglas** (`validadores/validadores.ts`): mínimo 8, máximo 20, mayúscula, minúscula,
  número, carácter especial y sin espacios; lista en vivo de requisitos.
- Confirmación de contraseña, email válido y único, nombre de usuario único y con patrón,
  edad mínima de 13 años, términos obligatorios, textos sin solo espacios, largos mínimos y máximos.

## Diseño responsivo (grilla de 12 columnas)

| Tamaño | Ancho | Ejemplo |
|---|---|---|
| Móvil | < 576 px | 1 columna, menú hamburguesa |
| Tablet | 576 – 991 px | 2 columnas |
| Escritorio | ≥ 992 px | 3 a 5 columnas, menú completo |

## Docker

```bash
docker build -t cineforo-web .
docker compose up -d cineforo-web   # nginx sirve Angular y reenvía /api a los microservicios
```
