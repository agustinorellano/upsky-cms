-- 025 · El Estado del sitio (chequeos automáticos) lo lee solo el soporte de la agencia.
-- Antes lo leía cualquier administrador (public.is_admin()). La función public.is_support() ya existe (migración 012).
drop policy if exists "admin lee estado" on public.health_checks;
drop policy if exists "soporte lee estado" on public.health_checks;
create policy "soporte lee estado" on public.health_checks for select to authenticated using (public.is_support());
