# Pendientes

Última actualización: 2026-12-04. Nunca escribir acá claves ni tokens.

## Cobro con Mercado Pago (la función `pagos` y "Mi plan" ya están en `main`; falta conectarlo)

Estado: la aplicación "App-Suscripciones-…" ya está creada en el panel de desarrolladores de Mercado Pago (integración: Suscripciones). El plan **"Primeros pasos | CMS"** existe en la cuenta real: $150.000 por mes, se cobra el día 1, sin clientes todavía. Los secretos todavía **no están cargados** en Supabase.

1. [ ] **Activar producción** en la aplicación: *Credenciales → selector Producción → Activar ambiente de producción*. Pide rubro, sitio web del negocio y aceptar términos.
   - Rubro: el que describa lo que se cobra (sitio web y panel con mantenimiento mensual). No inventar datos: Mercado Pago puede revisarlos.
   - Sitio web, en orden de preferencia: web pública de la agencia (Conectado) → perfil público de la agencia (red social, si el campo lo permite) → sitio público de UP SKY (`https://www.upsky.com.ar/`, descrito como proyecto propio) → panel `https://upsky-cms.vercel.app` (solo muestra el login).
   - Opción: armar una página pública simple de Conectado para usar de web. Falta definir dónde publicarla y qué dice.
2. [ ] **Cargar los secretos en Supabase** (*Edge Functions → Secrets*, nombres exactos): `MP_PUBLIC_KEY` y `MP_ACCESS_TOKEN`, con las claves de **producción**. Se cargan directo en Supabase, no se pegan en chats. Opcionales: `MP_PLAN_ID`, `MP_WEBHOOK_SECRET`.
   - Ya se pegaron en un chat unas claves de **prueba**: no sirven para el plan real; conviene no usarlas.
   - Usar siempre el Access Token copiado de *Credenciales* (no se renueva). Un token generado por `/oauth/token` vence a los 180 días y cortaría el cobro.
3. [ ] **Revisar el plan "Primeros pasos | CMS"**: que no tenga cantidad de repeticiones (si no, el cobro termina tras N meses). Menú "⋮" del plan en *Planes de suscripción*.
4. [ ] **Configurar el webhook** en Mercado Pago (*Webhooks*): URL `https://stwyjbxmkwgwjwmctpki.supabase.co/functions/v1/pagos`, eventos de *Planes y suscripciones* (`subscription_preapproval`, `subscription_authorized_payment`). Nota: la documentación indica que para Suscripciones puede configurarse por otra vía; si el panel no lo permite, revisar cómo recibir las notificaciones.
5. [ ] **Probar sin gastar $150.000**: crear un plan aparte de $100 por mes ("Prueba"), cargar su ID como `MP_PLAN_ID`, pagar con una tarjeta propia desde *Mi plan*, cancelar desde el mismo panel, y al terminar borrar `MP_PLAN_ID` (o poner el ID del plan real).
6. [ ] **Verificar con un cobro real** lo que no se pudo comprobar desde acá:
   - el formulario de tarjeta de Mercado Pago dentro del panel (se probó solo con un formulario simulado);
   - los campos de los avisos de cobro (estado de los pagos, rechazos);
   - que el aviso al soporte llegue ante un cobro rechazado o una suscripción pausada;
   - el enlace "Ver en Mercado Pago" (`mercadopago.com.ar/subscriptions`), que no se confirmó.
7. [ ] **Más adelante**: ajuste del precio por inflación editando el plan en Mercado Pago (la documentación dice que las suscripciones del plan sincronizan cambios de monto; confirmar al hacerlo).

## Otros pendientes (sin cambios)
- Clave de la API de Anthropic para el análisis de Competencia.
- Supabase Pro (backups, sin pausa) y protección contra contraseñas filtradas.
- Vercel: cuál es la rama de producción del sitio (no existe `main`) y qué cuenta aloja panel y sitio.
- Contacto de soporte (WhatsApp y mail) en `supabase-config.js`.
- Crear el usuario administrador del cliente.
- Que el usuario de soporte active las notificaciones (alertas y resumen semanal).
- Definir el precio final y las horas incluidas, y la propuesta.
- Decisiones de varias marcas (base compartida, proyecto u organización por marca) y dirección con Tiendanube.
- Redirigir los QR impresos con el dominio viejo.
- Técnico: CI en GitHub (correr las pruebas en cada rama), sistema de diseño, dividir `index.html` en módulos y quitar `unsafe-inline` de la CSP.

- [x] Piezas para redes (generador de placas para Instagram): hecho, en Marketing.
