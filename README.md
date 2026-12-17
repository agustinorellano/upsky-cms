# UP SKY CMS · puesta en marcha

Panel de administración para que el cliente edite **Catálogo**, **Para negocios** (precios por mayor y "Cómo funciona") y **Eventos**.
Es independiente del sitio: HTML estático + Supabase (base de datos, login e imágenes).

## 1. Crear el proyecto en Supabase
1. Crear una cuenta en supabase.com y un proyecto nuevo (región São Paulo, la más cercana a Argentina).
2. **SQL Editor**: pegar `schema.sql` (cambiando `CAMBIAR_EMAIL` por el email del cliente) y ejecutar.
3. **Authentication > Users > Add user**: crear el usuario con ese email y una contraseña fuerte. Marcar "Auto confirm".
4. **Authentication > Providers > Email**: desactivar "Allow new users to sign up" (nadie más puede registrarse).
5. **Project Settings > API**: copiar la URL y la clave *publishable/anon*. **No usar la clave secret/service_role.**

## 2. Configurar el panel
Completar `supabase-config.js` con la URL, la clave anon, el email del cliente y la URL del sitio (la URL y la clave ya están cargadas). Después, ejecutar `seed.sql` una sola vez para cargar los datos actuales del sitio.

## 3. Publicar el panel
Subirlo a Netlify o Vercel (este repositorio) en una dirección aparte del sitio, por ejemplo `panel.upsky.com.ar`. Tiene `noindex`: no aparece en buscadores.

## 4. Seguridad
- Las políticas RLS (en `schema.sql`) dejan al público **solo leer** lo marcado como visible. Escribir exige iniciar sesión con el email del administrador.
- La clave anon es pública por diseño. La clave secret nunca va en el panel ni en el sitio.
- Cambiar la contraseña desde Supabase si se comparte con alguien.

## Datos que maneja cada sección (tabla `items`, columna `data`)
| Sección | Campos |
|---|---|
| `productos` | nombre, presentacion, tipo, precio, max_por_pedido, desc_desde_5, desc_desde_10, etiqueta, colores, destacado, descripcion, imagen_1..4 |
| `mayorista` | nombre, presentacion, unidades, precio, nota, imagen_1 |
| `pasos_negocios` | titulo, texto |
| `eventos` | nombre, categoria, lugar, fecha, hora, etiquetas, descripcion, imagen_1 |

El sitio lee con: `GET {URL}/rest/v1/items?section=eq.eventos&order=position` (cabecera `apikey` con la clave anon). Solo devuelve lo visible.


## Equipo del sitio (usuarios con roles)

Hasta **3 personas** pueden entrar al panel (el acceso de soporte de la agencia no cuenta). Dos roles, solo para el contenido del sitio:

| Rol | Puede |
|---|---|
| **Administrador** | Todo, y además gestionar el equipo (sección *Equipo*) y ver *Mi plan*. |
| **Editor** | Editar contenido, imágenes y promociones; ver estadísticas e historial. |

- Quién puede entrar lo define la tabla `team_members` (`migrations/005_usuarios.sql`). Una cuenta de Supabase que no esté en esa lista no puede escribir nada.
- El administrador crea el acceso desde **Equipo**: elige un email y una contraseña inicial, y se la comparte (WhatsApp o como prefiera). Al entrar, la persona tiene que cambiarla. No depende del correo de Supabase.
- Las cuentas las crea la función `supabase/functions/team` (se despliega con `supabase functions deploy team`; la clave de servicio la pone la plataforma, no hay que cargarla). Solo la usa un administrador.
- El límite de 3, el acceso de soporte y "siempre queda un administrador" los impone también la base de datos (trigger `team_guard`).
- El login ahora pide **email y contraseña**. "¿Olvidaste tu contraseña?" envía un enlace; si el correo de Supabase no llega, un administrador puede generar una nueva desde *Equipo*.

## Comunidad (videos)

Sección **Comunidad** del panel: se sube un video (MP4, WebM o MOV, vertical, hasta 30 MB) y aparece en el carrusel del Inicio. Para **bajarlo** de la web se apaga "Mostrar en la web" (queda guardado) o se elimina (se borra también el archivo). La portada se genera sola con el primer cuadro. Requiere `migrations/007_comunidad.sql` (ya aplicada) y que los CSP de ambos sitios permitan `media-src https://*.supabase.co`.

## Notificaciones push

La campana de la barra superior activa las notificaciones en el dispositivo de cada persona del equipo (celular o computadora). Avisos: clics a WhatsApp, productos en el carrito (máximo uno cada 15 minutos por tipo) y agenda (evento de mañana, promoción que termina en 24 h, publicación programada que salió; se revisa cada hora). Cada persona elige cuáles recibir.

- `migrations/009_notificaciones_push.sql` (ya aplicada): tablas `push_subscriptions`, `push_config` (privada) y `push_log`, el aviso desde `analytics_events` y la tarea horaria `push-agenda`.
- `supabase/functions/push`: se despliega con `--no-verify-jwt` (valida ella misma la sesión del equipo o el secreto interno). Genera sola las claves VAPID la primera vez y las guarda en `push_config`; no hay que cargar ningún secreto a mano.
- `sw.js` y `manifest.webmanifest`: service worker y manifiesto del panel. En iPhone hay que agregar el panel a la pantalla de inicio para recibir avisos.

## Competencia (análisis con IA)

Se cargan hasta 5 competidores con sus links. La función `supabase/functions/competencia` lee las webs, tiendas y YouTube con la herramienta de lectura web de Claude, suma el material que cargó el cliente (textos pegados y capturas de Instagram, TikTok, etc., que no se pueden leer solos) y guarda un informe en `competitor_reports`: resumen de la categoría, tendencias, oportunidades, ideas y el detalle de cada competidor.

- **Cupo:** 2 análisis por mes (`ai_usage`). Se reserva al empezar y se devuelve si el análisis falla. Para darle uno extra a un cliente: `update ai_usage set bonus = bonus + 1 where month = 'AAAA-MM';`
- **Clave de Claude:** secreto `ANTHROPIC_API_KEY` en Supabase (Edge Functions → Secrets). Sin ella la función avisa con un mensaje claro y no gasta cupo.
- **Costo estimado:** el uso real de cada informe queda en `competitor_reports.usage` (tokens y costo estimado en dólares).
- **Despliegue:** `supabase functions deploy competencia --no-verify-jwt`. `migrations/011_competencia_ia.sql` ya está aplicada.
- La tabla `competitor_snapshots` (números cargados a mano) quedó sin uso en el panel.

### Estado de la función: "En fábrica" y área de pruebas
Mientras Competencia se termina de probar, se controla desde `supabase-config.js` → `labs: { competencia: '…' }`:
- `'fabrica'` (por defecto hoy): el cliente ve Competencia en el menú con la marca **En fábrica** y una pantalla que explica lo que viene. No se consulta ningún dato ni se puede generar nada. También se ajustan los "primeros pasos", la ayuda y "Mi plan" ("próximamente").
- `'oculto'`: el cliente no ve nada de Competencia.
- `'activo'` (o sin la línea): todos la usan.

La cuenta de **soporte** siempre ve la función completa, con la marca **En pruebas** y una nota, para trabajarla sin que el cliente la vea. Prueba: `node tests/panel-labs.test.mjs`.

## Estado del sitio (monitoreo y errores)

**Quién lo ve:** solo la cuenta de **soporte** (`is_support`). Los administradores y editores del cliente no ven la pantalla, ni el aviso de caída, y la base tampoco les deja leer los chequeos (migración `025_estado_solo_soporte.sql`).

Migración `012_estado_del_sistema.sql` y función `salud` (`supabase functions deploy salud --no-verify-jwt`).

- **Chequeo cada 5 minutos** (pg_cron → función `salud`): sitio, panel, base de datos, contenido público y archivos. El resultado queda en `health_checks` (se conservan 14 días). El administrador lo ve en *Estado del sitio*.
- **Aviso a soporte:** si algo falla dos veces seguidas llega una notificación a las cuentas con `is_support` (una vez por hora y por problema) y otra cuando se recupera. El cliente no recibe estos avisos.
- **Errores del panel:** los errores de JavaScript se registran con la función `report_error` (solo equipo, textos recortados, tope de 40 por 10 minutos, agrupados por mensaje y pantalla) en `app_errors`. Solo soporte los ve y los marca como resueltos. Un error nuevo también avisa a soporte.
- **Si el monitoreo mismo se cae**, el panel lo muestra ("no está reportando") cuando pasan más de 20 minutos sin chequeos.
- Dirección del sitio y del panel a vigilar: constantes `SITE` y `PANEL` en `supabase/functions/salud/index.ts`.

## Cobro de la suscripción (Mercado Pago · migración `018`)
"Mi plan" cobra la suscripción **sin salir del panel**: muestra el formulario de tarjeta de Mercado Pago (*Card Payment Brick*), y la función `pagos` crea la suscripción asociada al plan ("suscripción con plan asociado"). Los datos de la tarjeta los procesa Mercado Pago: el panel solo recibe un *token* y lo envía a la función.

**Pagar en dólares o en pesos.** "Mi plan" tiene un selector **Dólares / Pesos** (con la bandera de cada país al elegirlo). *Dólares* = transferencia de USD 120: pasos, alias, CBU, CUIT, nº de cuenta, banco y QR con botones "Copiar". *Pesos* = suscripción con tarjeta de Mercado Pago (formulario dentro del panel, o el enlace al plan si el cobro dentro del panel todavía no está conectado). El botón **Enviar comprobante** (WhatsApp) está siempre. Los datos se cargan en `supabase-config.js`: `transfer` = `{ usd, alias, cbu, cuenta, cuit, titular, banco, whatsapp, qr }` y `mpLink`. Si faltan alias y CBU, no aparece el selector (queda solo Mercado Pago).

- **Quién**: solo administradores. El plan (nombre y monto) se lee de Mercado Pago: lo que cambies allá se ve acá.
- **Estado real**: tablas `billing_subscriptions` y `billing_payments` (solo las escribe la función; los administradores las leen). "Mi plan" muestra estado, próximo cobro e historial; permite cancelar.
- **Avisos**: si un cobro se rechaza, o la suscripción queda pausada o cancelada, llega una notificación a la cuenta de soporte.
- **Seguridad**: el token de acceso de Mercado Pago vive solo en los secretos de la función. De los avisos (webhooks) la función solo toma el id y vuelve a consultar a Mercado Pago, así que un aviso falso no cambia nada. `vercel.json` permite solo los dominios de Mercado Pago que necesita el formulario.

**Puesta en marcha**
1. En Mercado Pago → *Tus integraciones* → tu aplicación: copiá la **Public Key** y el **Access Token** (de producción).
2. En Supabase → *Edge Functions* → *Secrets*: `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY` y, opcional, `MP_PLAN_ID` (si no está, se usa el plan activo llamado "Primeros pasos | CMS", o el que indique `MP_PLAN_REASON`) y `MP_WEBHOOK_SECRET` (clave de *Webhooks*).
3. Desplegar: `supabase functions deploy pagos --no-verify-jwt`.
4. En Mercado Pago → *Webhooks*: URL `https://<proyecto>.supabase.co/functions/v1/pagos` con los eventos *Planes y suscripciones* (`subscription_preapproval`, `subscription_authorized_payment`).
5. Probar con usuarios y tarjetas de prueba de Mercado Pago antes de cobrar de verdad.

Pruebas: `node tests/pagos.test.mjs` (función) y `node tests/panel-pagos.test.mjs` (panel, con el formulario simulado).

## Textos del sitio, contacto y aviso (migración `019`)
El cliente edita desde el panel lo que antes estaba fijo en la web. Todo se guarda en la tabla `items` (secciones `textos`, `contacto` y `aviso`), así que hereda historial con deshacer, roles (administrador y editor), aviso de cambios sin guardar y publicación programada.

- **Textos del sitio** (se editan desde **Contenido → Editor del sitio**; la lista ya no está en el menú): una tarjeta por página (Inicio, Catálogo, Eventos, Para negocios) y los **Términos y condiciones**. Cada campo muestra su texto original, un contador y "Volver al original"; si queda vacío el sitio usa el original. Los títulos con una parte en rosa tienen un campo aparte, marcado "se ve en rosa", con vista del resultado. Los Términos se escriben con un formato simple (`## Título`, `- lista`, `**negrita**`, `[texto](destino)`, `{{email}}`…), piden una confirmación aparte al guardar y actualizan solos la fecha de "última actualización".
- **Menú de usuario → Datos de contacto** (WhatsApp, mail, dirección, Instagram): se validan y actualizan todos los links y textos del sitio, el carrito, el asistente, el botón de arrepentimiento y los Términos.
- **Marketing → Aviso del sitio**: una cinta con un mensaje corto arriba de todas las páginas, con botón opcional (Catálogo, Eventos, Para negocios, Producto, Contacto o WhatsApp), vista previa en vivo y fechas de inicio y fin. Un solo registro: se enciende y se apaga.
- **En el sitio** (repo `upsky-energydrink`, `prototype/site-config.js`): aplica los textos marcados con `data-txt="pagina.clave"`, los datos de contacto (`data-contact` y los links de WhatsApp, mail e Instagram) y la cinta. Todo entra como texto, nunca como HTML. Guarda lo último recibido para no parpadear y, si no hay conexión, deja la página como está.

### Newsletter: popup y suscriptores (migración `021`)
- **Marketing → Popup de newsletter**: la ventana que invita a dejar el mail (foto, título, texto, botón, mensaje de éxito y aviso legal). Se configura cuándo aparece (a los N segundos, cuando la persona se va, o lo primero que pase), cuántos días no vuelve si la cierran y desde/hasta qué fecha. Con vista previa mientras se escribe. **Arranca apagado**; para encenderlo hacen falta el título y el aviso legal (que dice para qué se usa el mail y cómo pedir la baja).
- **Marketing → Suscriptores**: la lista de mails con fecha y página de origen; buscar, **descargar en CSV** (para Excel, protegido contra fórmulas) y **eliminar** (con confirmación, para las bajas). Es la única parte que ve la lista: la tabla `newsletter_subscribers` es privada.
- **En la web**: `prototype/newsletter.js` (se carga en las páginas públicas, no en las legales ni dentro del editor). El mail se guarda con la función `newsletter_subscribe`: normaliza el mail, no repite, responde siempre "ok" (nadie puede averiguar quién está suscripto), tiene un campo escondido contra robots y un tope de 2.000 altas por día. Diálogo accesible (foco atrapado, Escape, texto para lectores de pantalla). Todo el contenido entra como texto.
- Enviar los mails queda fuera del panel: se descarga la lista y se usa en la herramienta de envío (Mailchimp, Brevo…).

### Avisos con número en el menú
Cada sección del menú muestra un círculo con la cantidad de avisos sin ver (9+ si son más), que se apaga al entrar. Los grupos cerrados suman los de sus secciones y el avatar suma los del menú de usuario. Hoy cuentan: suscriptores nuevos, errores abiertos y caídas (soporte/administrador), informe de competencia listo, promos por terminar, eventos de hoy y mañana, publicaciones programadas y suscripción pausada. Pruebas: `node tests/panel-newsletter.test.mjs` (panel) y `node tests/newsletter.test.mjs` (popup, en el repo de la web).

### Preguntas frecuentes (migración `020`)
**Contenido → Preguntas frecuentes** es una lista (sección `faq` de `items`) con las preguntas de la web: cada una tiene pregunta, respuesta y **dónde se muestra** (Inicio, "Todo lo que querés saber", o página del producto, "¿Más dudas?"). Se pueden agregar, ordenar arrastrando (el orden de la lista es el de la web), duplicar, ocultar, programar y editar en lote, como el resto del contenido. Las respuestas aceptan `**negrita**`, `[texto](catalogo.html)`, `[WhatsApp](wa)` y `{{email}}`/`{{whatsapp}}`; una línea en blanco separa párrafos. Si no queda ninguna visible, la web conserva las de siempre. Los títulos de la sección ("Todo lo que querés saber") se editan en el Editor del sitio. En el Editor, tocar una pregunta en la vista previa abre su formulario. No incluye al asistente (el chat), que tiene sus propias respuestas.

### Editor del sitio (vista previa en vivo)
**Contenido → Editor del sitio** muestra la web real a un lado y los textos al otro, para editar viéndola:
- Páginas: Inicio, Catálogo, Eventos, Para negocios y Términos; vista de escritorio o celular.
- Al escribir, la web cambia al instante (sin guardar). Al tocar un texto de la web, se abre su campo; al entrar a un campo, se marca ese lugar en la web.
- Tres pestañas: **Esta página**, **Aviso** (la cinta de arriba de la web) y **Contacto**. Todo queda como borrador hasta **Publicar cambios**, que valida, pide la confirmación de los Términos y guarda; **Descartar** vuelve a lo publicado. Salir con cambios pide confirmación.
- En celular se alterna entre **Ver** y **Editar**.
- Si la web no puede mostrarse en el marco (todavía no tiene publicada la versión con el editor), se avisa y se puede editar igual desde los campos.

Cómo funciona: la web se carga con `?editor=1` dentro de un marco con `sandbox`; panel y web se hablan por `postMessage` y cada uno solo acepta mensajes del otro (la web, solo del panel `https://upsky-cms.vercel.app`). Para que esto funcione, **el sitio debe permitir ser enmarcado solo por el panel** (`frame-ancestors` en su `vercel.json`) y el panel debe permitir la web en `frame-src` (ya está en su `vercel.json`). La web enmarcada no cuenta visitas. Prueba: `node tests/panel-editor.test.mjs` (necesita el repo de la web al lado, o `SITE_DIR`).

Pruebas: `node tests/panel-textos.test.mjs` (panel) y, en el repo del sitio, `node tests/site-config.test.mjs`.

## Pruebas

```
node tests/salud.test.mjs          # lógica de la función salud (base y red simuladas)
node tests/panel-estado.test.mjs   # panel completo con base simulada (necesita Playwright)
```

`vendor/supabase-js-2.58.0.js` es la librería oficial de Supabase (MIT) servida desde el mismo dominio, sin depender de un CDN.

## Estadísticas

Migración `014_estadisticas_ampliadas.sql` (reemplaza `analytics_summary`). Además de visitas, WhatsApp y carrito, el panel muestra:

- **Comparación con el período anterior** (solo cuando ya hay datos de los dos períodos completos; si no, lo explica).
- **Recorrido de las visitas:** visitaron → miraron productos → agregaron al carrito → pidieron por WhatsApp.
- **Qué hacen al entrar:** rebote (una página y ningún clic), visitas con más de una página y páginas por visita.
- **Mejores días y horarios** (hora de Argentina, franjas de 3 horas).

Todo son conteos: no hay datos personales. Pruebas: `node tests/panel-estadisticas.test.mjs`.

### Origen, detalle y resumen semanal (migración `015`)

- **De dónde llegan:** en la primera visita de cada sesión el sitio guarda solo el dominio de origen (o la etiqueta `utm_source` si el enlace la trae), nunca la dirección completa. El panel muestra además qué porcentaje terminó en carrito o WhatsApp. Para campañas, agregar `?utm_source=instagram` (o el nombre que quieras) a los enlaces.
- **Lo más visto en detalle:** fichas de producto (`/p/...`) y de evento. **Videos:** los de Comunidad arrancan solos al aparecer en pantalla, así que se cuentan los que llegaron a verse, no quién tocó play.
- **Robots y pruebas automáticas no se cuentan** (filtro en `analytics.js` del sitio).
- **Resumen semanal:** los lunes a las 9:00 (Argentina) llega una notificación a quien lo tenga activado en los ajustes de avisos. No se envía si no hubo visitas.
- Pruebas: `node tests/panel-estadisticas.test.mjs`.

## Marketing → Links y QR (migración `016`)

Genera links (y su QR) para compartir una sección, un producto o un evento en Instagram, newsletter, carteles, etc. Cada link lleva `?utm_source=<canal>&utm_campaign=<nombre-código>`; el sitio guarda esas dos etiquetas en la primera visita de cada sesión (sin datos personales) y el panel cuenta, por link, las visitas y el porcentaje que pidió o agregó al carrito.

- Tabla `marketing_links` (la crea y edita el equipo; quién lo creó lo pone la base). Función `links_stats` para la medición.
- QR generado en el navegador con `vendor/qrcode-generator-1.4.4.js` (MIT, copia local). Se descarga en PNG o SVG.
- Requiere la versión del sitio que registra `utm_campaign` (rama `analytics-campana`); hasta entonces los links funcionan pero no suman visitas.
- Pruebas: `NODE_PATH=<playwright>:<jsqr> node tests/panel-links.test.mjs` (`jsqr` solo se usa para comprobar que el QR descargado se lee y apunta al link correcto).

### Estilo del QR, marcos y banners (migraciones `017`)

- **Estilo de marca:** el QR puede ser negro o magenta de UP SKY (`#d11266`, el oscuro de la marca, que se lee bien sobre blanco), con módulos cuadrados o redondeados (los tres cuadrados de las esquinas quedan siempre nítidos) y el rayo del logo en el centro. Con logo se usa la corrección de errores más alta (H) y el rayo tapa ~5 % del código. El rayo está dibujado en vector (`ML_BOLT`), así que sale perfecto a cualquier tamaño.
- **Marcos para imprimir** (PNG al doble de tamaño, con fondo transparente fuera del marco): Etiqueta, Marco de escaneo, Celular y Globo. **Banners:** horizontal 1200×630, cuadrado, historia 1080×1920 y cartel A4 2480×3508, con la identidad de las portadas para compartir del sitio.
- **Salidas:** PNG del QR (≥ 1200 px), PNG del marco o banner, y **SVG vectorial del QR** (con color, forma y rayo) para imprenta. Por defecto: sin marco, negro, cuadrado y sin logo.
- Cada link guarda su estilo, marco y textos (tabla `marketing_links`); se pueden cambiar después desde “Ver QR y diseño”.
- Assets: `assets/upsky-logo.png` (logo completo, para los fondos oscuros) y `vendor/qrcode-generator-1.4.4.js` (MIT).
- Las pruebas decodifican los QR descargados (PNG y SVG) con `jsqr` para comprobar que, con cualquier combinación de estilo y marco, se leen y apuntan al link correcto. Antes de una impresión grande conviene escanear una prueba impresa con un celular.

## Así se ve en el sitio (Popup, Aviso y Promociones)

En esas tres secciones el botón de la barra dice **Ver cómo queda en el sitio** y el formulario tiene el mismo botón. Abre la **web real** en un marco (`?editor=1&pv=1`) y le manda, con `postMessage`, la pieza que se está escribiendo (`{t:'pv', kind:'popup'|'aviso'|'promo', data}`), aunque no esté guardada ni publicada: el popup aparece completo sobre la web, el aviso arriba de todo y la promo con su banner y los precios con descuento en el catálogo. En el popup, "suscribirse" no guarda ningún mail. Si la web no responde en unos segundos (todavía no tiene la función), avisa que hay que publicar su última versión. El **Editor del sitio** no cambia, y el resto de las secciones sigue con la "Vista previa del sitio" de siempre. Pruebas: `node tests/panel-pieza.test.mjs` (panel) y `node tests/vista-previa.test.mjs` (web).

## Menú más liviano

- **Entradas reunidas en pestañas:** *Editor del sitio* (pestañas Editor visual · Preguntas frecuentes), *Avisos y newsletter* (Aviso del sitio · Popup de newsletter · Suscriptores) y *Links y QR* (Crear links y QR · Resultados de campañas). Pasó de 18 a 12 entradas; todo sigue donde estaba, sólo que a una pestaña de distancia. En el celular, la hoja "Más" muestra las mismas entradas agrupadas.
- **Grupos:** al empezar solo *Contenido* está abierto; *Marketing* y *Análisis* se abren al tocarlos (lo que cada persona abre o cierra se recuerda en su navegador, y los globitos de avisos se ven igual en el grupo cerrado).
- **Esconder el menú (compu):** la flecha arriba del menú lo esconde y el botón de las tres rayas, arriba a la izquierda, lo vuelve a mostrar. Se recuerda en el navegador. En el celular manda la barra de abajo.
- Pruebas: `node tests/panel-menu.test.mjs`.

## Notificaciones agendadas

Marketing → Avisos y newsletter → pestaña **Notificaciones**: el equipo agenda un aviso (título, mensaje opcional, día y hora, y si se repite todos los días o todas las semanas). Llega a los dispositivos del equipo con las notificaciones activadas que no hayan apagado **Avisos agendados** (campanita). Atajos de horario, vista de "así le llega", lista de agendadas con **Cancelar**, e historial de enviadas/canceladas con **Eliminar** (hasta 50 agendadas a la vez).

Cómo funciona: la tabla `push_scheduled` (migración `023`) es privada del equipo; `pg_cron` revisa cada minuto si hay algo vencido y, solo entonces, llama a la función `push` (acción `scheduled`, con el secreto interno), que toma los vencidos con `push_claim_due()` (los marca como enviados o, si se repiten, los pasa a su próxima fecha futura) y los manda. Pruebas: `node tests/panel-push-agendada.test.mjs`.

## Tamaño de la pantalla

El panel se adapta al ancho de la compu: desde 1500 px de ancho se ve al tamaño normal y, a medida que la pantalla es más angosta (hasta ~1160 px), todo se achica hasta un 22 % (como verlo al 80 %), para que entre más contenido sin tocar el zoom del navegador. En el celular y la tablet chica (hasta 860 px) no cambia. Se logra con una sola regla (`html{font-size:clamp(…)}`): los tamaños del panel están en `rem`, así que escalan todos juntos. El celular de la vista previa conserva su ancho real de 390 px.

## Fotos del sitio dentro del Editor

"Fotos del sitio" (las fotos y el video fijos de la web) ya no es una entrada del menú: ahora es una pestaña del **Editor del sitio**, junto a "Editor visual" y "Preguntas frecuentes". Contenido quedó con 5 entradas.

## Revisión visual de las portadas

`node tests/panel-portadas-visibles.test.mjs` recorre las 17 pantallas con portada negra, en tema claro y oscuro, y falla si algún botón o link tiene el texto casi del mismo color que su fondo (contraste menor a 3) o queda fuera de la portada. Detectó el caso de "Ver resultados de las campañas" invisible en el tema claro. Correrlo cada vez que se agregue un botón a una portada.

## Piezas para redes

Marketing → **Piezas para redes**: arma placas para Instagram con la marca. Se elige qué publicar (promoción, evento, producto o frase), el formato (cuadrado 1080×1080, vertical 1080×1350 o historia 1080×1920) y el estilo (oscuro con rosa, o claro). Al elegir una promo, evento o producto se completan solos la etiqueta, el destacado (descuento, fecha o precio), el título, el texto y la foto; se pueden retocar sin tocar lo guardado. Hay vista previa en vivo, descarga en PNG y un texto sugerido para el epígrafe. Se dibuja en el navegador (canvas), sin costo ni servidores, y no publica en Instagram: se descarga y se sube a mano.

Las fotos de Google Drive no se pueden incluir (Drive no deja leerlas desde otro sitio): el panel avisa y se arma la placa sin foto. Las del catálogo cargadas en el panel y las de la web sí. Para las de la web, el repo `upsky-energydrink` habilita CORS solo para el panel en `/assets/*` (`vercel.json`). Pruebas: `node tests/panel-redes.test.mjs`.

### Piezas para redes: vista en Instagram, "Otro" y fotos propias

- **Vista previa:** por defecto se ve la placa sola; "En Instagram" la muestra dentro de un posteo (cuadrado o 4:5) con el nombre de la cuenta, me gusta y epígrafe, o dentro de una historia con su barra y "Enviar mensaje". Lo que se descarga es siempre la placa, no el mockup.
- **Logo de UP SKY:** apagado por defecto (en Instagram ya aparece el de la cuenta); se puede prender. La frase/“Otro” arranca sin etiqueta.
- **Otro:** escribís todos los textos a mano. Sirve para avisos, saludos o frases.
- **Fotos propias:** "Subir una foto" (hasta 6, JPG o PNG de hasta 25 MB) desde la compu o el celular. Se achican a 1600 px y se usan solo para la placa: no se guardan en el sitio ni en la base.
- **Cómo entra la foto** (3 opciones): **Fondo** (por defecto) — la foto es el fondo de TODA la placa y entra entera: sus bordes se funden con una versión desenfocada de la misma foto que llena el resto, y abajo se oscurece (o se aclara, en el estilo claro) para leer el texto; **Cubrir todo** — la foto llena la placa y puede recortar los bordes; **Tarjeta** — la foto entera en un recuadro, con el texto abajo.

### Piezas para redes: precio opcional y consejos

- **Precio:** las placas de producto salen **sin precio** por defecto; la tilde "Mostrar el precio" lo pone como destacado (se recuerda).
- **Consejos al escribir** (no frenan nada): título de más de 8 palabras, texto de más de 15, o sin botón de abajo. Salen de reglas conocidas de piezas para Instagram (una idea por placa, texto corto, pedido concreto).
- **Epígrafe sugerido:** primera línea que engancha (título + destacado), cuerpo corto, pedido concreto con la web y 3 a 5 hashtags del rubro (#UPSKY #EnergyDrink #BebidaEnergizante + uno según el tipo).

### Piezas para redes: fotos de la marca y encuadre

- **Fotos de la marca:** una galería con fotos ya cargadas en la web (la chica con la botella, fitness, playa, noche, estudio…) para usarlas con un toque, sin subirlas cada vez. Las de personas se usan a **pantalla completa** ("Cubrir todo", con el encuadre apuntando a la parte de arriba, donde suelen estar las caras); las de estudio van **enteras** ("Fondo"). La lista está en `RD_BRAND` (`index.html`) y los archivos en `prototype/assets/` de la web; para sumar una, se agrega el archivo en la web y una línea en esa lista.
- **Encuadre:** "Normal", "Acercar" y "Acercar más" recortan el borde de la foto. Sirve, por ejemplo, para sacar las esquinas negras de las fotos tipo ojo de pez.

## Mi plan: "Pagar" dentro de la página

En Mi plan, sin suscripción activa, primero se ve la previsualización del plan (nombre y precio de Mercado Pago, p. ej. "Primeros pasos | CMS · $150.000/mes", con "Se cobra todos los meses. Cancelá cuando quieras, sin costo") y un botón **Pagar**. Al apretarlo aparece, en la misma página, el formulario de tarjeta de Mercado Pago (Card Payment Brick); no se redirige ni se abre otra pestaña. Mercado Pago **no permite** mostrar su página de pago (`/subscriptions/checkout?...`) dentro de otro sitio (`frame-ancestors` solo admite sus propios dominios), por eso se usa el formulario en vez de un marco.

Para que cobre hace falta cargar en Supabase (Edge Functions → Secrets): `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY` y `MP_PLAN_ID` (el código del plan: el que figura en el link como `preapproval_plan_id`). Sin esas claves, la pantalla avisa que "el cobro todavía no está conectado".

## Eventos que ya pasaron

La **web solo muestra los eventos que todavía no pasaron** (fecha y hora de hoy en adelante); el panel, en cambio, lista todos los eventos cargados. Un evento con fecha pasada que sigue activo muestra el aviso naranja **"Ya pasó · no se ve en la web"**; para que vuelva a mostrarse, hay que cambiarle la fecha. Los eventos ocultos o programados siguen mostrando su estado de siempre. Pruebas: `node tests/panel-eventos.test.mjs`.

## Revisión de desbordes

`node tests/panel-desbordes.test.mjs` recorre las pantallas del panel en compu chica, compu grande y celular y falla si algún elemento sobresale de la tarjeta que lo contiene. Las barritas de disponibilidad del "Estado del sitio" (96 por tarjeta) sobresalían; ahora se achican para entrar (`tests/panel-estado.test.mjs` lo prueba con un día entero de revisiones).

## Cupones de descuento

Marketing → Promociones → pestaña **Cupones** (migración `024_cupones.sql`). Se crea un código (o se genera uno fácil de dictar), se elige si descuenta un **porcentaje** (1 a 90 %) o un **monto fijo**, y opcionalmente una compra mínima, fechas de validez y un máximo de usos. La lista muestra el estado de cada uno (Activo, Programado, Vencido, Agotado, Pausado), cuánto descuenta, las condiciones y los usos; se puede copiar el código, editarlo, pausarlo, borrarlo o armar una **placa** con el cupón en Piezas para redes. La portada suma cupones activos, usos y lo descontado en total.

En la web, el carrito tiene "¿Tenés un cupón?": el cliente escribe el código, la web le pregunta a la base (`coupon_check`) y muestra subtotal, descuento y total; el mensaje de WhatsApp lleva el cupón y, al mandarlo, se cuenta un uso (`coupon_redeem`, una sola vez por pedido). **Los cupones no se pueden leer desde la web**: solo se consulta un código por vez, y si alguien prueba muchos códigos al azar (más de 200 intentos fallidos en 10 minutos) la base frena las consultas un rato. El descuento es sobre el total de la compra, se suma a los descuentos por cantidad y a las promociones, y no se acumula con otro cupón. Pruebas: `node tests/panel-cupones.test.mjs` (panel) y `node tests/cupones.test.mjs` (web).

## Estadísticas: rango de fechas

El filtro de Estadísticas tiene **Últimos 7 / 30 / 90 días, 12 meses y Personalizado**. "Personalizado" abre atajos (Hoy, Ayer, Este mes, Mes pasado) y dos fechas (desde / hasta, hasta 1 año, sin días futuros). Con un rango, la comparación es contra el período anterior de la misma duración. Usa las funciones `analytics_summary_range` y `analytics_extra_range` de la migración `026_estadisticas_rango.sql` (hay que aplicarla en Supabase); si todavía no está aplicada, el panel lo dice y los períodos de siempre siguen andando. Prueba: `node tests/panel-estadisticas-rango.test.mjs`.
