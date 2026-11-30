-- One-time legacy status backfill, intentionally no fabricated calories or serving counts.
insert into public.fk_recipe_nutrition
 (recipe_id,source,status,values_per_serving,coverage,missing_ingredients,ingredient_signature)
select r.id,'Health Canada Canadian Nutrient File 2015',
  case when btrim(r.ingredients)='' or btrim(r.servings)='' then 'incomplete' else 'pending' end,
  '{}'::jsonb,0,
  case when btrim(r.ingredients)='' then array['Add ingredients to calculate nutrition.']::text[]
       when btrim(r.servings)='' then array['Add the number of servings to calculate nutrition.']::text[]
       else array['Nutrition calculation pending review.']::text[] end,
  coalesce(r.ingredients,'')||'|'||coalesce(r.servings,'')
from public.fk_recipes r
on conflict(recipe_id) do nothing;