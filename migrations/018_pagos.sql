-- 018 · Cobro de la suscripción (Mercado Pago)
-- Guarda el estado real de la suscripción y de cada cobro. Solo lo escribe la función "pagos" (service role);
-- los administradores del panel pueden leerlo para mostrar "Mi plan".

create table if not exists public.billing_subscriptions (
  id                   text primary key,                    -- id de la suscripción en Mercado Pago (preapproval)
  plan_id              text,
  reason               text,
  status               text not null,                       -- pending · authorized · paused · cancelled
  payer_email          text,
  amount               numeric,
  currency             text default 'ARS',
  frequency            int,
  frequency_type       text,                                -- months · days
  next_payment_date    timestamptz,
  last_charged_date    timestamptz,
  last_charged_amount  numeric,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.billing_payments (
  id               text primary key,                        -- id del cobro (authorized_payment)
  preapproval_id   text references public.billing_subscriptions (id) on delete cascade,
  status           text not null,                           -- paid · pending · rejected · cancelled
  amount           numeric,
  currency         text,
  paid_at          timestamptz,
  retry_attempt    int,
  detail           text check (length(detail) <= 200),
  created_at       timestamptz not null default now()
);
create index if not exists billing_payments_sub on public.billing_payments (preapproval_id, created_at desc);

alter table public.billing_subscriptions enable row level security;
alter table public.billing_payments enable row level security;
drop policy if exists "admin lee suscripcion" on public.billing_subscriptions;
create policy "admin lee suscripcion" on public.billing_subscriptions for select to authenticated using (public.is_admin());
drop policy if exists "admin lee cobros" on public.billing_payments;
create policy "admin lee cobros" on public.billing_payments for select to authenticated using (public.is_admin());
revoke insert, update, delete, truncate on public.billing_subscriptions, public.billing_payments from anon, authenticated;
revoke all on public.billing_subscriptions, public.billing_payments from anon;
