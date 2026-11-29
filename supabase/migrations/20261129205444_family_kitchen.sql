-- Family Kitchen is isolated from Stream North by explicit membership.
create schema if not exists fk_private;
revoke all on schema fk_private from public;
grant usage on schema fk_private to authenticated;
create table public.fk_members(email text primary key check(email=lower(btrim(email)) and length(email)<255),role text not null default 'member' check(role in ('member','admin')),created_at timestamptz not null default now());
alter table public.fk_members enable row level security;
-- Definer needed only to read the protected membership table without recursive RLS.
create function fk_private.member_role() returns text language sql stable security definer set search_path='' as $$
 select m.role from public.fk_members m join auth.users u on lower(u.email)=m.email where u.id=(select auth.uid()) and u.email_confirmed_at is not null and (select auth.uid()) is not null
$$;
revoke all on function fk_private.member_role() from public,anon;
grant execute on function fk_private.member_role() to authenticated;
create policy fk_members_read on public.fk_members for select to authenticated using(email=lower((select auth.jwt())->>'email') or (select fk_private.member_role())='admin');
create policy fk_members_add on public.fk_members for insert to authenticated with check((select fk_private.member_role())='admin' and role='member');
create policy fk_members_remove on public.fk_members for delete to authenticated using((select fk_private.member_role())='admin' and role='member');
grant select,insert,delete on public.fk_members to authenticated;
create table public.fk_recipes(id text primary key default gen_random_uuid()::text,title text not null check(length(btrim(title)) between 1 and 200),description text not null default '' check(length(description)<=10000),category text not null default 'Other',author text not null default '' check(length(author)<=200),ingredients text not null default '' check(length(ingredients)<=40000),steps text not null default '' check(length(steps)<=60000),link text not null default '' check(link='' or link ~ '^https?://'),image text not null default '',created_at timestamptz,created_by uuid references auth.users(id),attachment_path text,notes text not null default '',servings text not null default '',prep_time text not null default '',cook_time text not null default '',legacy boolean not null default false, constraint fk_category check(category in ('Canning & Preserves','Dips & Appetizers','Drinks','Holiday','Sauces & Marinades','Musketeers Collection','Pies & Tarts','Poultry','Rice Dishes','Beef','Breads & Doughs','Breakfast','Cakes & Desserts','Cookies','Other','Fish & Seafood','Healthy Options','Baking','Pasta','Perogy Fillings','Pizza','Pork','Poutines','Icings & Fillings','Salads','Sandwiches','Soups','Squares & Bars','Sweets','Vegetables & Sides')),constraint fk_attachment_owner check(attachment_path is null or split_part(attachment_path,'/',1)=created_by::text));
alter table public.fk_recipes enable row level security;
-- Reading preserves the existing public catalogue. Only confirmed Family Kitchen members can submit.
create policy fk_recipes_read on public.fk_recipes for select to anon,authenticated using(true);
create policy fk_recipes_submit on public.fk_recipes for insert to authenticated with check((select fk_private.member_role()) is not null and created_by=(select auth.uid()) and not legacy and length(btrim(description))>0 and created_at is not null and created_at between now()-interval '5 minutes' and now()+interval '1 minute' and image='');
grant select on public.fk_recipes to anon,authenticated;
grant insert on public.fk_recipes to authenticated;
create table public.fk_saved(user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,recipe_id text not null references public.fk_recipes(id) on delete cascade,list_name text not null default 'Starred' check(length(btrim(list_name)) between 1 and 60),primary key(user_id,recipe_id,list_name));
create table public.fk_lists(user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,name text not null check(length(btrim(name)) between 1 and 60),primary key(user_id,name));
create table public.fk_ratings(user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,recipe_id text not null references public.fk_recipes(id) on delete cascade,stars integer not null check(stars between 1 and 5),primary key(user_id,recipe_id));
alter table public.fk_saved enable row level security;
alter table public.fk_lists enable row level security;
alter table public.fk_ratings enable row level security;
create policy fk_saved_own on public.fk_saved for all to authenticated using(user_id=(select auth.uid()) and (select fk_private.member_role()) is not null) with check(user_id=(select auth.uid()) and (select fk_private.member_role()) is not null);
create policy fk_lists_own on public.fk_lists for all to authenticated using(user_id=(select auth.uid()) and (select fk_private.member_role()) is not null) with check(user_id=(select auth.uid()) and (select fk_private.member_role()) is not null);
create policy fk_ratings_own on public.fk_ratings for all to authenticated using(user_id=(select auth.uid()) and (select fk_private.member_role()) is not null) with check(user_id=(select auth.uid()) and (select fk_private.member_role()) is not null);
grant select,insert,update,delete on public.fk_saved,public.fk_lists,public.fk_ratings to authenticated;
-- Aggregate without disclosing identities; no table-writing privilege.
create function public.fk_rating_summary() returns table(recipe_id text,average numeric,votes bigint) language sql stable security definer set search_path='' as $$ select recipe_id,round(avg(stars),1),count(*) from public.fk_ratings group by recipe_id $$;
revoke all on function public.fk_rating_summary() from public;
grant execute on function public.fk_rating_summary() to anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('family-kitchen-uploads','family-kitchen-uploads',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']);
create policy fk_upload_add on storage.objects for insert to authenticated with check(bucket_id='family-kitchen-uploads' and (storage.foldername(name))[1]=(select auth.uid())::text and (select fk_private.member_role()) is not null);
create policy fk_upload_read on storage.objects for select to authenticated using(bucket_id='family-kitchen-uploads' and (select fk_private.member_role()) is not null);
create index fk_recipes_created_idx on public.fk_recipes(created_at desc);
create index fk_recipes_owner_idx on public.fk_recipes(created_by);
create index fk_ratings_recipe_idx on public.fk_ratings(recipe_id);
insert into public.fk_members(email,role) values('crystal.jepsen@gmail.com','admin');
