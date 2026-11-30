create table if not exists public.fk_cnf2026(part integer primary key check(part between 0 and 15),payload jsonb not null check(jsonb_typeof(payload)='array'));
alter table public.fk_cnf2026 enable row level security;
revoke all on public.fk_cnf2026 from anon,authenticated;
grant select on public.fk_cnf2026 to anon,authenticated;
create policy fk_cnf2026_read on public.fk_cnf2026 for select to anon,authenticated using (true);
alter table public.fk_recipe_nutrition add column if not exists values_per_recipe jsonb not null default '{}'::jsonb;
grant insert(values_per_recipe),update(values_per_recipe) on public.fk_recipe_nutrition to authenticated;