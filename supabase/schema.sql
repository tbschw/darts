-- Darts-App: Tabellen für den Cloud-Sync (in Supabase unter "SQL Editor" ausführen)
create table if not exists public.players (
  id text primary key,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.games (
  id text primary key,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists games_updated on public.games (updated_at);
create index if not exists players_updated on public.players (updated_at);

-- updated_at immer serverseitig setzen
create or replace function public.touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists players_touch on public.players;
create trigger players_touch before insert or update on public.players for each row execute function public.touch();
drop trigger if exists games_touch on public.games;
create trigger games_touch before insert or update on public.games for each row execute function public.touch();

-- Nur angemeldete Nutzer (ihr beiden) dürfen lesen und schreiben
alter table public.players enable row level security;
alter table public.games enable row level security;
drop policy if exists "auth all" on public.players;
create policy "auth all" on public.players for all to authenticated using (true) with check (true);
drop policy if exists "auth all" on public.games;
create policy "auth all" on public.games for all to authenticated using (true) with check (true);

-- Rechte für angemeldete Nutzer (neuere Supabase-Projekte vergeben sie nicht automatisch)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.players, public.games to authenticated;
