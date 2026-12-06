-- 020 · Preguntas frecuentes editables desde el panel
-- Nueva sección "faq" de la tabla items: una fila por pregunta (pregunta, respuesta y "donde": inicio o producto).
-- Se cargan las que la web tiene hoy. El orden de la lista es el orden en la web. Las respuestas aceptan **negrita**,
-- [texto](destino) y {{email}} / {{whatsapp}} (ver README). Si no queda ninguna visible, la web conserva las suyas de siempre.

alter table public.items drop constraint if exists items_section_check;
alter table public.items add constraint items_section_check
  check (section in ('productos','mayorista','pasos_negocios','eventos','promos','comunidad','sitio','textos','contacto','aviso','faq'));

insert into public.items (section, position, active, data)
select 'faq', v.pos, true, v.d::jsonb from (values
  (0, $j${"donde": "inicio", "pregunta": "¿Tiene alcohol?", "respuesta": "No. UP SKY energy drink es una bebida analcohólica elaborada con agua, cafeína, taurina, vitaminas B y C."}$j$),
  (1, $j${"donde": "inicio", "pregunta": "¿Qué diferencias hay en tomar un café y UP SKY?", "respuesta": "El café solo aporta cafeína, de respuesta rápida. UP SKY combina cafeína y taurina para un equilibrio fisiológico, más vitaminas B y C que contribuyen al aporte energético."}$j$),
  (2, $j${"donde": "inicio", "pregunta": "¿Tiene colorante?", "respuesta": "No. UP SKY energy drink no tiene agregado de colorantes artificiales."}$j$),
  (3, $j${"donde": "inicio", "pregunta": "¿Qué beneficios tiene beber UP SKY?", "respuesta": "Da un aporte y estímulo energético que mejora el rendimiento físico y mental, aumentando el estado de alerta y la concentración y reduciendo la fatiga."}$j$),
  (4, $j${"donde": "inicio", "pregunta": "¿Por qué envasan en botellas de vidrio?", "respuesta": "El vidrio no transfiere residuos de metales ni polímeros que modifiquen el sabor ni afecten la salud, y es un envase 100% reciclable."}$j$),
  (5, $j${"donde": "inicio", "pregunta": "¿Dónde puedo comprar UP SKY?", "respuesta": "A través de nuestro [catálogo](catalogo.html), y te direccionamos al distribuidor más cercano a tu domicilio."}$j$),
  (6, $j${"donde": "producto", "pregunta": "¿Qué sabores tienen?", "respuesta": "UP SKY energy drink formuló un exquisito sabor original a frutilla, utilizando esencias naturales para beneficio de tu salud, equilibrado con una fina textura de gas."}$j$),
  (7, $j${"donde": "producto", "pregunta": "¿Quiénes pueden consumir UP SKY?", "respuesta": "En general pueden consumirla jóvenes y adultos que requieran aumentar su rendimiento físico y mental: deportistas, estudiantes, trabajadores, entre otras actividades."}$j$),
  (8, $j${"donde": "producto", "pregunta": "¿Qué presentación comercial tiene?", "respuesta": "UP SKY energy drink se comercializa en botellas de vidrio de 355 cc. Podés adquirirla en six packs o pallets según tus requerimientos. Te invitamos a visitar nuestro [catálogo](catalogo.html)."}$j$),
  (9, $j${"donde": "producto", "pregunta": "¿Es apta para vegetarianos?", "respuesta": "Sí en lo que respecta a la taurina: la que usamos es sintética, no es de origen animal. Revisá el listado completo de ingredientes en la sección de información del producto."}$j$)
) as v(pos, d)
where not exists (select 1 from public.items where section = 'faq');

-- Lo cargado acá es el punto de partida, no un cambio del cliente: no debe aparecer en el Historial.
delete from public.item_history where section = 'faq' and action = 'insert';
