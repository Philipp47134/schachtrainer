-- Schachtrainer: Abgleich zwischen Geraeten. Einmal im Supabase SQL Editor ausfuehren.
create table if not exists public.items (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null,
  id text not null,
  data jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);
create index if not exists items_user_updated on public.items (user_id, updated_at);
alter table public.items enable row level security;
drop policy if exists "eigene Daten" on public.items;
create policy "eigene Daten" on public.items for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create or replace function public.items_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items
  for each row execute function public.items_touch();
-- Ohne diese Rechte lehnt Supabase jedes Hochladen mit 403 "permission denied for table items" ab
-- (neue Projekte geben angemeldeten Nutzern nicht mehr automatisch Tabellenrechte). RLS oben schuetzt die Zeilen.
grant select, insert, update, delete on table public.items to authenticated;
