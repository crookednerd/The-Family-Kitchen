create table public.fk_rating_totals(recipe_id text primary key references public.fk_recipes(id) on delete cascade,average numeric not null,votes bigint not null);
alter table public.fk_rating_totals enable row level security;
create policy fk_totals_read on public.fk_rating_totals for select to anon,authenticated using(true);
grant select on public.fk_rating_totals to anon,authenticated;
create function fk_private.refresh_rating_totals() returns trigger language plpgsql security definer set search_path='' as $$
declare target text;
begin
target := coalesce(new.recipe_id,old.recipe_id);
perform pg_advisory_xact_lock(hashtextextended(target,0));
delete from public.fk_rating_totals where recipe_id=target;
insert into public.fk_rating_totals select recipe_id,round(avg(stars),1),count(*) from public.fk_ratings where recipe_id=target group by recipe_id;
return coalesce(new,old);
end; $$;
revoke all on function fk_private.refresh_rating_totals() from public,anon,authenticated;
create trigger fk_rating_totals_refresh after insert or update or delete on public.fk_ratings for each row execute function fk_private.refresh_rating_totals();
create or replace function public.fk_rating_summary() returns table(recipe_id text,average numeric,votes bigint) language sql stable security invoker set search_path='' as $$ select recipe_id,average,votes from public.fk_rating_totals $$;
