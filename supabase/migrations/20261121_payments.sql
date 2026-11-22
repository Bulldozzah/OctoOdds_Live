-- Mobile-money orders for the one-month plan (Zoyk C2B). Run in the Supabase
-- SQL editor; safe to run again. Rows are written only by the server with the
-- service-role key; users may read their own orders.

create table if not exists public.payments (
  order_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider_id integer not null,
  phone_last4 text,
  amount text not null,
  currency text not null,
  status integer not null default 0,
  granted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

alter table public.payments enable row level security;

drop policy if exists "read own payments" on public.payments;
create policy "read own payments" on public.payments
  for select using (auth.uid() = user_id);
