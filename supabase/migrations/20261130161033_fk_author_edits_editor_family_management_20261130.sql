-- Family Kitchen only. Applied to shared Supabase project; leave sn_* tables unchanged.
create or replace function fk_private.can_edit_own_recipe(p_recipe_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select (select fk_private.member_role()) is not null
    and exists (
      select 1 from public.fk_recipes r where r.id=p_recipe_id
      and ((r.contributor_id is not null and r.contributor_id=(select fk_private.profile_id()))
         or (r.created_by is not null and r.created_by=(select auth.uid())))
    );
$$;
revoke all on function fk_private.can_edit_own_recipe(text) from public,anon;
grant execute on function fk_private.can_edit_own_recipe(text) to authenticated;
drop policy if exists fk_recipe_edit on public.fk_recipes;
create policy fk_recipe_edit on public.fk_recipes for update to authenticated
using ((select fk_private.can_edit_recipes()) or fk_private.can_edit_own_recipe(id))
with check ((select fk_private.can_edit_recipes()) or fk_private.can_edit_own_recipe(id));
create or replace function fk_private.protect_recipe_attribution()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (new.author is distinct from old.author or new.contributor_id is distinct from old.contributor_id)
    and auth.uid() is not null and (select fk_private.can_edit_recipes()) is not true then
    raise exception 'Only family editors can change recipe attribution';
  end if;
  return new;
end $$;
drop trigger if exists fk_protect_recipe_attribution on public.fk_recipes;
create trigger fk_protect_recipe_attribution before update on public.fk_recipes
for each row execute function fk_private.protect_recipe_attribution();
revoke all on function fk_private.protect_recipe_attribution() from public,anon,authenticated;
drop policy if exists fk_members_add on public.fk_members;
create policy fk_members_add on public.fk_members for insert to authenticated
with check ((select fk_private.can_edit_recipes()) and role='member');
drop policy if exists fk_members_remove on public.fk_members;
create policy fk_members_remove on public.fk_members for delete to authenticated
using ((select fk_private.can_edit_recipes()) and role='member');
drop policy if exists fk_members_update on public.fk_members;
create policy fk_members_update on public.fk_members for update to authenticated
using ((select fk_private.can_edit_recipes()) and role='member')
with check ((select fk_private.can_edit_recipes()) and role='member');
grant update (can_edit_recipes,display_name) on public.fk_members to authenticated;
