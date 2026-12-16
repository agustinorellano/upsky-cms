// UP SKY · configuración del panel (independiente de la web).
// La clave "publishable/anon" es pública por diseño: la seguridad la dan las políticas RLS de la base.
// NUNCA pegar acá la clave "service_role" / "secret".
window.UPSKY_SUPABASE = {
  url:        'https://stwyjbxmkwgwjwmctpki.supabase.co',
  anonKey:    'sb_publishable_CiDNlwCOX3-z2I59TQg8BA_zJTqZj8P',         // Project Settings > API > publishable / anon
  adminEmail: 'agustinorellanogomez@gmail.com',         // el panel solo pide la contraseña de este usuario
  bucket:     'upsky-images',
  siteUrl:    'https://www.upsky.com.ar/',    // la URL final de la web
  brand:      { name: 'UP SKY', logo: '' },                // marca del cliente que se muestra arriba del menú (logo: URL de una imagen; vacío = solo el nombre)
  support:    { whatsapp: '', email: '' },                // contacto que se muestra en "Ayuda" (dejar vacío para ocultarlo)
  // Transferencia en dólares que se muestra en "Mi plan" (opción 1, junto a Mercado Pago en pesos). Se muestra solo si hay alias o CBU.
  // whatsapp = número de quien cobra, con código de país y sin "+" (vacío = sin botón de comprobante).
  transfer:   { usd: 120, alias: 'conectando.tumarca', cbu: '1430001714034535010020', cuenta: '1403453501002', cuit: '20-46012184-2', titular: '', banco: 'Brubank', whatsapp: '5491160579579', qr: 'assets/qr-transferencia.png' },
  // Enlace de pago del plan en Mercado Pago (opción 2 de "Mi plan"). Se usa cuando el cobro dentro del panel todavía no está conectado.
  mpLink:     'https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_plan_id=f254f85c55ad4d8ead5314aaa95fa736',
  // Funciones en preparación. 'fabrica' = el cliente la ve bloqueada con la marca "En fábrica"; 'oculto' = no la ve; 'activo' = todos la usan.
  // La cuenta de soporte siempre ve la función completa (con la marca "En pruebas") para poder trabajarla.
  labs:       { competencia: 'fabrica' },
};
