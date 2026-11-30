create or replace function public.fk_restore_recipe(revision_id bigint)
returns void language plpgsql security definer set search_path='' as $$
declare v public.fk_recipe_revisions; saved_id uuid; manager boolean;
begin
 select * into strict v from public.fk_recipe_revisions where id=revision_id;
 manager=(select fk_private.can_edit_recipes());
 if not (manager or (select fk_private.can_edit_own_recipe(v.recipe_id))) then
   raise exception 'You can only restore revisions to your own recipes';
 end if;
 if manager then
  if v.previous_values ? 'contributor_id' and nullif(v.previous_values->>'contributor_id','') is not null then
    saved_id=(v.previous_values->>'contributor_id')::uuid;
  else saved_id=null; end if;
 end if;
 update public.fk_recipes set
    author=case when manager then coalesce(v.previous_values->>'author','') else author end,
    contributor_id=case when manager then saved_id else contributor_id end,
    title=coalesce(v.previous_values->>'title',title),
    description=coalesce(v.previous_values->>'description',description),
    category=coalesce(v.previous_values->>'category',category),
    ingredients=coalesce(v.previous_values->>'ingredients',ingredients),
    steps=coalesce(v.previous_values->>'steps',steps),
    link=coalesce(v.previous_values->>'link',link),
    notes=coalesce(v.previous_values->>'notes',notes),
    servings=coalesce(v.previous_values->>'servings',servings),
    prep_time=coalesce(v.previous_values->>'prep_time',prep_time),
    cook_time=coalesce(v.previous_values->>'cook_time',cook_time)
  where id=v.recipe_id;
end $$;
revoke all on function public.fk_restore_recipe(bigint) from public,anon;
grant execute on function public.fk_restore_recipe(bigint) to authenticated;