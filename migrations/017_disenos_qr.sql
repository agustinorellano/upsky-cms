-- UP SKY CMS · 17 · Diseños para los QR (banners)
-- Cada link guarda qué diseño usa su QR y los textos del banner:
--   design   none (solo el QR, por defecto) · wide (horizontal) · square (cuadrado) · story (historia/vertical) · a4 (cartel)
--   title1   primera línea del titular (blanca)
--   title2   segunda línea del titular (rosa)
--   subtitle texto chico opcional (por ejemplo, el nombre del producto o del evento)
alter table public.marketing_links add column if not exists design   text not null default 'none';
alter table public.marketing_links add column if not exists title1   text;
alter table public.marketing_links add column if not exists title2   text;
alter table public.marketing_links add column if not exists subtitle text;
alter table public.marketing_links drop constraint if exists marketing_links_design_check;
alter table public.marketing_links add constraint marketing_links_design_check check (design in ('none', 'wide', 'square', 'story', 'a4'));
alter table public.marketing_links drop constraint if exists marketing_links_texts_check;
alter table public.marketing_links add constraint marketing_links_texts_check check (
  (title1 is null or char_length(title1) <= 40) and (title2 is null or char_length(title2) <= 40) and (subtitle is null or char_length(subtitle) <= 100));

-- 18) Estilo del QR (colores de la marca, forma y rayo de UP SKY en el centro) y marcos para imprimir.
--     design suma: label (etiqueta), scan (marco de escaneo), phone (celular), bubble (globo).
alter table public.marketing_links add column if not exists qr_color text not null default 'black';   -- black | magenta (el magenta oscuro de la marca)
alter table public.marketing_links add column if not exists qr_shape text not null default 'square';  -- square | round
alter table public.marketing_links add column if not exists qr_logo  boolean not null default false;  -- rayo de UP SKY en el centro (el QR pasa a corrección de errores H)
alter table public.marketing_links drop constraint if exists marketing_links_qr_color_check;
alter table public.marketing_links add constraint marketing_links_qr_color_check check (qr_color in ('black', 'magenta'));
alter table public.marketing_links drop constraint if exists marketing_links_qr_shape_check;
alter table public.marketing_links add constraint marketing_links_qr_shape_check check (qr_shape in ('square', 'round'));
alter table public.marketing_links drop constraint if exists marketing_links_design_check;
alter table public.marketing_links add constraint marketing_links_design_check check (design in ('none', 'label', 'scan', 'phone', 'bubble', 'wide', 'square', 'story', 'a4'));
