-- Nachtrag: Rechte für angemeldete Nutzer
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.players, public.games to authenticated;
