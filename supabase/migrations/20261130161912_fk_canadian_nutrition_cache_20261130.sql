-- Family Kitchen nutrition cache (Canadian Nutrient File). Does not touch Stream North.
create table if not exists public.fk_recipe_nutrition(
 recipe_id text primary key references public.fk_recipes(id) on delete cascade,
 source text not null default 'Health Canada Canadian Nutrient File 2015',
 status text not null default 'pending' check(status in ('pending','estimated','incomplete','stale','error')),
 values_per_serving jsonb not null default '{}'::jsonb,
 coverage numeric(5,3) not null default 0 check(coverage>=0 and coverage<=1),
 missing_ingredients text[] not null default '{}',
 ingredient_signature text not null default '',
 calculated_by uuid,
 calculated_at timestamptz not null default now()
);
alter table public.fk_recipe_nutrition enable row level security;
revoke all on public.fk_recipe_nutrition from anon,authenticated;
grant select on public.fk_recipe_nutrition to anon,authenticated;
grant insert(recipe_id,source,status,values_per_serving,coverage,missing_ingredients,ingredient_signature,calculated_by) on public.fk_recipe_nutrition to authenticated;
grant update(source,status,values_per_serving,coverage,missing_ingredients,ingredient_signature,calculated_by,calculated_at) on public.fk_recipe_nutrition to authenticated;
create policy fk_nutrition_read on public.fk_recipe_nutrition for select to anon,authenticated using(true);
create policy fk_nutrition_add on public.fk_recipe_nutrition for insert to authenticated
with check(((select fk_private.can_edit_recipes()) or fk_private.can_edit_own_recipe(recipe_id)) and calculated_by=(select auth.uid()));
create policy fk_nutrition_edit on public.fk_recipe_nutrition for update to authenticated
using ((select fk_private.can_edit_recipes()) or fk_private.can_edit_own_recipe(recipe_id))
with check (((select fk_private.can_edit_recipes()) or fk_private.can_edit_own_recipe(recipe_id)) and calculated_by=(select auth.uid()));
create or replace function fk_private.invalidate_recipe_nutrition()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.ingredients is distinct from old.ingredients or new.servings is distinct from old.servings then
  update public.fk_recipe_nutrition set status='stale' where recipe_id=new.id;
 end if;
 return new;
end $$;
drop trigger if exists fk_recipe_nutrition_stale on public.fk_recipes;
create trigger fk_recipe_nutrition_stale after update of ingredients,servings on public.fk_recipes
for each row execute function fk_private.invalidate_recipe_nutrition();
revoke all on function fk_private.invalidate_recipe_nutrition() from public,anon,authenticated;