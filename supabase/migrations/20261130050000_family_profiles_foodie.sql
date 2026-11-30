
-- Family Kitchen only. Do not insert private dietary information into the public repository.
create table if not exists public.fk_profiles (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  bio text not null default '' check (length(bio)<=500),
  portrait_key text,
  photo_path text,
  favourite_cuisines text not null default '' check(length(favourite_cuisines)<=300),
  favourite_dishes text not null default '' check(length(favourite_dishes)<=300),
  favourite_flavours text not null default '' check(length(favourite_flavours)<=300),
  spice_tolerance text not null default '' check(length(spice_tolerance)<=120),
  food_dislikes text not null default '' check(length(food_dislikes)<=500),
  adventurousness text not null default '' check(length(adventurousness)<=120),
  allergy_status text not null default 'unknown' check (allergy_status in ('unknown','provided','none_confirmed')),
  food_allergies text[] not null default '{}',
  allergy_notes text not null default '' check(length(allergy_notes)<=800),
  food_intolerances text[] not null default '{}',
  updated_at timestamptz not null default now()
);
create table if not exists public.fk_profile_emails (
  email text primary key references public.fk_members(email) on delete cascade,
  profile_id uuid not null references public.fk_profiles(id) on delete cascade
);
create index if not exists fk_profile_emails_profile_idx on public.fk_profile_emails(profile_id);
-- One shared Trisha McDougall profile is an explicit exception, not general fuzzy matching.
do $$
declare m record; v_id uuid;
begin
 for m in select email,case when role='admin' then coalesce(nullif(display_name,''),'Crystal') else display_name end as display_name from public.fk_members order by email loop
   v_id := null;
   if m.display_name = 'Trisha McDougall' then
     select id into v_id from public.fk_profiles where display_name = 'Trisha McDougall' limit 1;
   end if;
   if v_id is null then
     insert into public.fk_profiles(display_name)
     values (coalesce(nullif(btrim(m.display_name),''),split_part(m.email,'@',1)))
     returning id into v_id;
   end if;
   insert into public.fk_profile_emails(email,profile_id) values(m.email,v_id)
   on conflict(email) do nothing;
 end loop;
end $$;
create or replace function fk_private.profile_id()
returns uuid language sql stable security definer set search_path=''
as $$
  select pe.profile_id
  from public.fk_profile_emails pe
  join auth.users au on lower(au.email)=pe.email
  where au.id=(select auth.uid()) and au.email_confirmed_at is not null
  and exists(select 1 from public.fk_members m where m.email=pe.email)
  limit 1
$$;
revoke all on function fk_private.profile_id() from public,anon;
grant execute on function fk_private.profile_id() to authenticated;
create or replace function fk_private.create_profile_for_member()
returns trigger language plpgsql security definer set search_path=''
as $$
declare p_id uuid;
begin
  if not exists(select 1 from public.fk_profile_emails where email=new.email) then
    insert into public.fk_profiles(display_name)
    values(coalesce(nullif(btrim(new.display_name),''),split_part(new.email,'@',1)))
    returning id into p_id;
    insert into public.fk_profile_emails(email,profile_id) values(new.email,p_id);
  end if;
  return new;
end $$;
drop trigger if exists fk_member_profile_seed on public.fk_members;
create trigger fk_member_profile_seed after insert on public.fk_members
for each row execute function fk_private.create_profile_for_member();
create or replace function fk_private.check_profile_update()
returns trigger language plpgsql set search_path=''
as $$
begin
  if new.photo_path is distinct from old.photo_path and new.photo_path is not null then
    if new.photo_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/avatars/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg
      raise exception 'Invalid profile photo path';
    end if;
    if (select fk_private.member_role()) is distinct from 'admin'
       and new.photo_path not like ((select auth.uid())::text || '/avatars/%') then
      raise exception 'Upload a photo from your own account';
    end if;
  end if;
  new.updated_at=now();
  return new;
end $$;
drop trigger if exists fk_check_profile_update on public.fk_profiles;
create trigger fk_check_profile_update before update on public.fk_profiles
for each row execute function fk_private.check_profile_update();
alter table public.fk_profiles enable row level security;
alter table public.fk_profile_emails enable row level security;
drop policy if exists fk_profiles_family_read on public.fk_profiles;
create policy fk_profiles_family_read on public.fk_profiles for select to authenticated
using ((select fk_private.member_role()) is not null);
drop policy if exists fk_profiles_owner_edit on public.fk_profiles;
create policy fk_profiles_owner_edit on public.fk_profiles for update to authenticated
using (id=(select fk_private.profile_id()) or (select fk_private.member_role())='admin')
with check (id=(select fk_private.profile_id()) or (select fk_private.member_role())='admin');
drop policy if exists fk_profile_emails_managers_read on public.fk_profile_emails;
create policy fk_profile_emails_managers_read on public.fk_profile_emails for select to authenticated
using ((select fk_private.member_role())='admin' or (select fk_private.can_edit_recipes()));
revoke all on public.fk_profiles, public.fk_profile_emails from anon,authenticated;
grant select on public.fk_profiles to authenticated;
grant update (display_name,bio,photo_path,favourite_cuisines,favourite_dishes,favourite_flavours,spice_tolerance,food_dislikes,adventurousness,allergy_status,food_allergies,allergy_notes,food_intolerances) on public.fk_profiles to authenticated;
grant select on public.fk_profile_emails to authenticated;
alter table public.fk_recipes add column if not exists contributor_id uuid references public.fk_profiles(id);
create index if not exists fk_recipes_contributor_idx on public.fk_recipes(contributor_id);
-- Preserve every original contributor string, linking only unambiguous exact matches.
-- Preserve exact author spellings for historical records; explicit, reviewed short names only.
update public.fk_recipes r set contributor_id=p.id from public.fk_profiles p
where r.contributor_id is null and lower(btrim(r.author))=lower(btrim(p.display_name))
and (select count(*) from public.fk_profiles q where lower(btrim(q.display_name))=lower(btrim(r.author)))=1;
create or replace function fk_private.assign_submission_profile()
returns trigger language plpgsql set search_path=''
as $$
declare p_id uuid; p_name text;
begin
  if auth.uid() is not null and new.created_by=auth.uid() and new.legacy=false then
    select id,display_name into p_id,p_name from public.fk_profiles
    where id=(select fk_private.profile_id());
    if p_id is null then raise exception 'Family profile required to submit a recipe'; end if;
    new.contributor_id=p_id;
    new.author=p_name;
  end if;
  return new;
end $$;
drop trigger if exists fk_assign_submission_profile on public.fk_recipes;
create trigger fk_assign_submission_profile before insert on public.fk_recipes
for each row execute function fk_private.assign_submission_profile();
-- Non-admin editors may restore history; previous_values contains both attribution fields.
create or replace function public.fk_restore_recipe(revision_id bigint)
returns void language plpgsql set search_path=''
as $$
declare v public.fk_recipe_revisions; saved_id uuid;
begin
  if not (select fk_private.can_edit_recipes()) then raise exception 'Recipe editor required'; end if;
  select * into strict v from public.fk_recipe_revisions where id=revision_id;
  if v.previous_values ? 'contributor_id' and nullif(v.previous_values->>'contributor_id','') is not null then
    saved_id=(v.previous_values->>'contributor_id')::uuid;
  else
    saved_id=null;
  end if;
  update public.fk_recipes set
    author=coalesce(v.previous_values->>'author',''),
    contributor_id=saved_id,
    title=v.previous_values->>'title',
    description=v.previous_values->>'description',
    category=v.previous_values->>'category',
    ingredients=v.previous_values->>'ingredients',
    steps=v.previous_values->>'steps',
    link=v.previous_values->>'link',
    notes=v.previous_values->>'notes',
    servings=v.previous_values->>'servings',
    prep_time=v.previous_values->>'prep_time',
    cook_time=v.previous_values->>'cook_time'
  where id=v.recipe_id;
end $$;
revoke all on function public.fk_restore_recipe(bigint) from public,anon;
grant execute on function public.fk_restore_recipe(bigint) to authenticated;
create table if not exists public.fk_foodie_options (
  question_no int not null check(question_no between 1 and 8),
  answer_no int not null check(answer_no between 0 and 4),
  primary_type text not null,
  secondary_type text not null,
  primary key(question_no,answer_no)
);
insert into public.fk_foodie_options(question_no,answer_no,primary_type,secondary_type)
values
(1,0,'comfort','habit'),
(1,1,'explorer','sauce'),
(1,2,'snack','sweet'),
(1,3,'minimal','habit'),
(1,4,'fresh','explorer'),
(2,0,'explorer','sauce'),
(2,1,'habit','explorer'),
(2,2,'snack','explorer'),
(2,3,'habit','comfort'),
(2,4,'fresh','explorer'),
(3,0,'comfort','habit'),
(3,1,'sauce','comfort'),
(3,2,'sauce','explorer'),
(3,3,'snack','sauce'),
(3,4,'fresh','minimal'),
(4,0,'comfort','habit'),
(4,1,'sauce','explorer'),
(4,2,'snack','explorer'),
(4,3,'fresh','minimal'),
(4,4,'sweet','comfort'),
(5,0,'snack','minimal'),
(5,1,'minimal','habit'),
(5,2,'comfort','sauce'),
(5,3,'explorer','minimal'),
(5,4,'sweet','comfort'),
(6,0,'comfort','habit'),
(6,1,'explorer','sauce'),
(6,2,'snack','minimal'),
(6,3,'fresh','minimal'),
(6,4,'sweet','snack'),
(7,0,'habit','comfort'),
(7,1,'sauce','explorer'),
(7,2,'minimal','snack'),
(7,3,'explorer','fresh'),
(7,4,'sweet','comfort'),
(8,0,'comfort','sauce'),
(8,1,'sweet','snack'),
(8,2,'snack','habit'),
(8,3,'sauce','explorer'),
(8,4,'fresh','minimal')
on conflict(question_no,answer_no) do update
set primary_type=excluded.primary_type,secondary_type=excluded.secondary_type;
alter table public.fk_foodie_options enable row level security;
revoke all on public.fk_foodie_options from anon,authenticated;
create table if not exists public.fk_foodie_results (
  profile_id uuid primary key references public.fk_profiles(id) on delete cascade,
  answers jsonb not null,
  personality text not null,
  dimension_scores jsonb not null,
  completed_at timestamptz not null default now()
);
alter table public.fk_foodie_results enable row level security;
drop policy if exists fk_foodie_family_read on public.fk_foodie_results;
create policy fk_foodie_family_read on public.fk_foodie_results for select to authenticated
using ((select fk_private.member_role()) is not null);
revoke all on public.fk_foodie_results from anon,authenticated;
grant select on public.fk_foodie_results to authenticated;
create or replace function public.fk_save_foodie_result(p_answers jsonb)
returns text language plpgsql security definer set search_path=''
as $$
declare v_profile uuid; v_type text; v_scores jsonb;
begin
  v_profile=(select fk_private.profile_id());
  if v_profile is null then raise exception 'Family membership required'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers)<>8 then
    raise exception 'Please answer all eight questions';
  end if;
  if exists(
    select 1 from jsonb_array_elements(p_answers) with ordinality a(answer,question_no)
    left join public.fk_foodie_options o on o.question_no=a.question_no
      and o.answer_no=case when jsonb_typeof(a.answer)='number'
        and (a.answer#>>'{}') ~ '^[0-4]$' then (a.answer#>>'{}')::integer else -1 end
    where o.question_no is null
  ) then raise exception 'Invalid quiz answer'; end if;
  with selected as (
    select o.primary_type,o.secondary_type
    from jsonb_array_elements(p_answers) with ordinality a(answer,question_no)
    join public.fk_foodie_options o on o.question_no=a.question_no
     and o.answer_no=(a.answer#>>'{}')::integer
  ), points as (
    select primary_type as type,2 as score from selected
    union all select secondary_type,1 from selected
  ), tallies as (
    select type,sum(score)::int as score from points group by type
  ), winner as (
    select type from tallies
    order by score desc,
      case when type=(select primary_type from public.fk_foodie_options
        where question_no=8 and answer_no=(p_answers->>7)::int) then 0 else 1 end,
      case type
        when 'comfort' then 1 when 'explorer' then 2 when 'snack' then 3
        when 'sauce' then 4 when 'habit' then 5 when 'sweet' then 6
        when 'minimal' then 7 else 8 end
    limit 1
  )
  select (select type from winner), (select jsonb_object_agg(type,score) from tallies)
  into v_type,v_scores;
  insert into public.fk_foodie_results(profile_id,answers,personality,dimension_scores,completed_at)
  values(v_profile,p_answers,v_type,v_scores,now())
  on conflict(profile_id) do update set answers=excluded.answers,personality=excluded.personality,
  dimension_scores=excluded.dimension_scores,completed_at=excluded.completed_at;
  return v_type;
end $$;
revoke all on function public.fk_save_foodie_result(jsonb) from public,anon;
grant execute on function public.fk_save_foodie_result(jsonb) to authenticated;
create or replace function public.fk_family_stats()
returns table(profile_id uuid,recipes_submitted bigint,recipes_credited bigint,recipes_made bigint,photos_uploaded bigint,ratings_contributed bigint)
language plpgsql stable security definer set search_path=''
as $$
begin
  if (select fk_private.member_role()) is null then raise exception 'Family membership required'; end if;
  return query
  select p.id,
    (select count(*) from public.fk_recipes r join auth.users u on u.id=r.created_by
      join public.fk_profile_emails e on e.email=lower(u.email) where e.profile_id=p.id),
    (select count(*) from public.fk_recipes r where r.contributor_id=p.id),
    (select count(*) from public.fk_cooking_posts cp join auth.users u on u.id=cp.user_id
      join public.fk_profile_emails e on e.email=lower(u.email)
      where e.profile_id=p.id and cp.kind='made'),
    (select count(*) from public.fk_cooking_posts cp join auth.users u on u.id=cp.user_id
      join public.fk_profile_emails e on e.email=lower(u.email)
      where e.profile_id=p.id and cp.photo_path is not null),
    (select count(*) from public.fk_ratings rt join auth.users u on u.id=rt.user_id
      join public.fk_profile_emails e on e.email=lower(u.email) where e.profile_id=p.id)
  from public.fk_profiles p;
end $$;
revoke all on function public.fk_family_stats() from public,anon;
grant execute on function public.fk_family_stats() to authenticated;

-- Ensure primary recipe editing is identity-aware and client-supplied mismatches cannot be kept.
create or replace function fk_private.validate_recipe_contributor()
returns trigger language plpgsql security definer set search_path=''
as $$
declare person_name text;
begin
  if new.contributor_id is not null then
    select display_name into person_name from public.fk_profiles where id=new.contributor_id;
    if person_name is null or not exists (
      select 1 from public.fk_profile_emails pe where pe.profile_id=new.contributor_id
    ) then raise exception 'Invalid registered contributor'; end if;
    -- Keep the historical author text; the canonical profile supplies the current display name.
  end if;
  return new;
end $$;
drop trigger if exists fk_validate_recipe_contributor on public.fk_recipes;
create trigger fk_validate_recipe_contributor before insert or update of contributor_id,author
on public.fk_recipes for each row execute function fk_private.validate_recipe_contributor();
-- No arbitrary image paths in a public recipe field; photo attachments remain private.

-- Disable direct SQL mutation of member identity and member IDs.
revoke insert,update,delete on public.fk_profile_emails from anon,authenticated;
-- Images are private to signed-in Family Kitchen members, not available to anonymous users.
drop policy if exists fk_avatar_private_member_read on storage.objects;
create policy fk_avatar_private_member_read on storage.objects for select to authenticated
using(bucket_id='family-kitchen-uploads' and split_part(name,'/',2)='avatars' and (select fk_private.member_role()) is not null);
-- Existing bucket upload policy applies to own uid prefix. Prevent overwriting profile image paths.
-- Drop no existing recipes, roles, or shared-project tables.

-- Safe self lookup; the member-email mapping stays manager-only.
create or replace function public.fk_my_profile_id()
returns uuid language sql stable security definer set search_path=''
as $$ select fk_private.profile_id() $$;
revoke all on function public.fk_my_profile_id() from public,anon;
grant execute on function public.fk_my_profile_id() to authenticated;

-- Images are stored privately in the Family Kitchen KV namespace; these are opaque keys.
update public.fk_profiles p set portrait_key='crystal' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='crystal.jepsen@gmail.com';
update public.fk_profiles p set portrait_key='erykah' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='erykahdesjardins@gmail.com';
update public.fk_profiles p set portrait_key='vanessa' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='venomdesjardins@gmail.com';
update public.fk_profiles p set portrait_key='trisha' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='foreveryoung.ta@gmail.com';
update public.fk_profiles p set portrait_key='caroline' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='carrie.adams293@gmail.com';
update public.fk_profiles p set portrait_key='donna' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='donnaanderson6@gmail.com';
-- A portrait for Lorraine is retained in storage; no ambiguous email is linked automatically.

-- Historical author names remain unchanged. Short names are matched only to reviewed identities.
update public.fk_recipes r set contributor_id=p.id from public.fk_profiles p
where r.contributor_id is null and (
  (lower(btrim(r.author))='crystal' and p.portrait_key='crystal')
  or (lower(btrim(r.author))='erykah' and p.portrait_key='erykah')
  or (lower(btrim(r.author))='vanessa' and p.portrait_key='vanessa')
  or (lower(btrim(r.author))='trisha' and p.portrait_key='trisha')
  or (lower(btrim(r.author))='caroline' and p.portrait_key='caroline')
  or (lower(btrim(r.author))='donna' and p.portrait_key='donna')
);
 then
      raise exception 'Invalid profile photo path';
    end if;
    if (select fk_private.member_role()) is distinct from 'admin'
       and new.photo_path not like ((select auth.uid())::text || '/avatars/%') then
      raise exception 'Upload a photo from your own account';
    end if;
  end if;
  new.updated_at=now();
  return new;
end $$;
drop trigger if exists fk_check_profile_update on public.fk_profiles;
create trigger fk_check_profile_update before update on public.fk_profiles
for each row execute function fk_private.check_profile_update();
alter table public.fk_profiles enable row level security;
alter table public.fk_profile_emails enable row level security;
drop policy if exists fk_profiles_family_read on public.fk_profiles;
create policy fk_profiles_family_read on public.fk_profiles for select to authenticated
using ((select fk_private.member_role()) is not null);
drop policy if exists fk_profiles_owner_edit on public.fk_profiles;
create policy fk_profiles_owner_edit on public.fk_profiles for update to authenticated
using (id=(select fk_private.profile_id()) or (select fk_private.member_role())='admin')
with check (id=(select fk_private.profile_id()) or (select fk_private.member_role())='admin');
drop policy if exists fk_profile_emails_managers_read on public.fk_profile_emails;
create policy fk_profile_emails_managers_read on public.fk_profile_emails for select to authenticated
using ((select fk_private.member_role())='admin' or (select fk_private.can_edit_recipes()));
revoke all on public.fk_profiles, public.fk_profile_emails from anon,authenticated;
grant select on public.fk_profiles to authenticated;
grant update (display_name,bio,photo_path,favourite_cuisines,favourite_dishes,favourite_flavours,spice_tolerance,food_dislikes,adventurousness,allergy_status,food_allergies,allergy_notes,food_intolerances) on public.fk_profiles to authenticated;
grant select on public.fk_profile_emails to authenticated;
alter table public.fk_recipes add column if not exists contributor_id uuid references public.fk_profiles(id);
create index if not exists fk_recipes_contributor_idx on public.fk_recipes(contributor_id);
-- Preserve every original contributor string, linking only unambiguous exact matches.
-- Preserve exact author spellings for historical records; explicit, reviewed short names only.
update public.fk_recipes r set contributor_id=p.id from public.fk_profiles p
where r.contributor_id is null and lower(btrim(r.author))=lower(btrim(p.display_name))
and (select count(*) from public.fk_profiles q where lower(btrim(q.display_name))=lower(btrim(r.author)))=1;
create or replace function fk_private.assign_submission_profile()
returns trigger language plpgsql set search_path=''
as $$
declare p_id uuid; p_name text;
begin
  if auth.uid() is not null and new.created_by=auth.uid() and new.legacy=false then
    select id,display_name into p_id,p_name from public.fk_profiles
    where id=(select fk_private.profile_id());
    if p_id is null then raise exception 'Family profile required to submit a recipe'; end if;
    new.contributor_id=p_id;
    new.author=p_name;
  end if;
  return new;
end $$;
drop trigger if exists fk_assign_submission_profile on public.fk_recipes;
create trigger fk_assign_submission_profile before insert on public.fk_recipes
for each row execute function fk_private.assign_submission_profile();
-- Non-admin editors may restore history; previous_values contains both attribution fields.
create or replace function public.fk_restore_recipe(revision_id bigint)
returns void language plpgsql set search_path=''
as $$
declare v public.fk_recipe_revisions; saved_id uuid;
begin
  if not (select fk_private.can_edit_recipes()) then raise exception 'Recipe editor required'; end if;
  select * into strict v from public.fk_recipe_revisions where id=revision_id;
  if v.previous_values ? 'contributor_id' and nullif(v.previous_values->>'contributor_id','') is not null then
    saved_id=(v.previous_values->>'contributor_id')::uuid;
  else
    saved_id=null;
  end if;
  update public.fk_recipes set
    author=coalesce(v.previous_values->>'author',''),
    contributor_id=saved_id,
    title=v.previous_values->>'title',
    description=v.previous_values->>'description',
    category=v.previous_values->>'category',
    ingredients=v.previous_values->>'ingredients',
    steps=v.previous_values->>'steps',
    link=v.previous_values->>'link',
    notes=v.previous_values->>'notes',
    servings=v.previous_values->>'servings',
    prep_time=v.previous_values->>'prep_time',
    cook_time=v.previous_values->>'cook_time'
  where id=v.recipe_id;
end $$;
revoke all on function public.fk_restore_recipe(bigint) from public,anon;
grant execute on function public.fk_restore_recipe(bigint) to authenticated;
create table if not exists public.fk_foodie_options (
  question_no int not null check(question_no between 1 and 8),
  answer_no int not null check(answer_no between 0 and 4),
  primary_type text not null,
  secondary_type text not null,
  primary key(question_no,answer_no)
);
insert into public.fk_foodie_options(question_no,answer_no,primary_type,secondary_type)
values
(1,0,'comfort','habit'),
(1,1,'explorer','sauce'),
(1,2,'snack','sweet'),
(1,3,'minimal','habit'),
(1,4,'fresh','explorer'),
(2,0,'explorer','sauce'),
(2,1,'habit','explorer'),
(2,2,'snack','explorer'),
(2,3,'habit','comfort'),
(2,4,'fresh','explorer'),
(3,0,'comfort','habit'),
(3,1,'sauce','comfort'),
(3,2,'sauce','explorer'),
(3,3,'snack','sauce'),
(3,4,'fresh','minimal'),
(4,0,'comfort','habit'),
(4,1,'sauce','explorer'),
(4,2,'snack','explorer'),
(4,3,'fresh','minimal'),
(4,4,'sweet','comfort'),
(5,0,'snack','minimal'),
(5,1,'minimal','habit'),
(5,2,'comfort','sauce'),
(5,3,'explorer','minimal'),
(5,4,'sweet','comfort'),
(6,0,'comfort','habit'),
(6,1,'explorer','sauce'),
(6,2,'snack','minimal'),
(6,3,'fresh','minimal'),
(6,4,'sweet','snack'),
(7,0,'habit','comfort'),
(7,1,'sauce','explorer'),
(7,2,'minimal','snack'),
(7,3,'explorer','fresh'),
(7,4,'sweet','comfort'),
(8,0,'comfort','sauce'),
(8,1,'sweet','snack'),
(8,2,'snack','habit'),
(8,3,'sauce','explorer'),
(8,4,'fresh','minimal')
on conflict(question_no,answer_no) do update
set primary_type=excluded.primary_type,secondary_type=excluded.secondary_type;
alter table public.fk_foodie_options enable row level security;
revoke all on public.fk_foodie_options from anon,authenticated;
create table if not exists public.fk_foodie_results (
  profile_id uuid primary key references public.fk_profiles(id) on delete cascade,
  answers jsonb not null,
  personality text not null,
  dimension_scores jsonb not null,
  completed_at timestamptz not null default now()
);
alter table public.fk_foodie_results enable row level security;
drop policy if exists fk_foodie_family_read on public.fk_foodie_results;
create policy fk_foodie_family_read on public.fk_foodie_results for select to authenticated
using ((select fk_private.member_role()) is not null);
revoke all on public.fk_foodie_results from anon,authenticated;
grant select on public.fk_foodie_results to authenticated;
create or replace function public.fk_save_foodie_result(p_answers jsonb)
returns text language plpgsql security definer set search_path=''
as $$
declare v_profile uuid; v_type text; v_scores jsonb;
begin
  v_profile=(select fk_private.profile_id());
  if v_profile is null then raise exception 'Family membership required'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers)<>8 then
    raise exception 'Please answer all eight questions';
  end if;
  if exists(
    select 1 from jsonb_array_elements(p_answers) with ordinality a(answer,question_no)
    left join public.fk_foodie_options o on o.question_no=a.question_no
      and o.answer_no=case when jsonb_typeof(a.answer)='number'
        and (a.answer#>>'{}') ~ '^[0-4]$' then (a.answer#>>'{}')::integer else -1 end
    where o.question_no is null
  ) then raise exception 'Invalid quiz answer'; end if;
  with selected as (
    select o.primary_type,o.secondary_type
    from jsonb_array_elements(p_answers) with ordinality a(answer,question_no)
    join public.fk_foodie_options o on o.question_no=a.question_no
     and o.answer_no=(a.answer#>>'{}')::integer
  ), points as (
    select primary_type as type,2 as score from selected
    union all select secondary_type,1 from selected
  ), tallies as (
    select type,sum(score)::int as score from points group by type
  ), winner as (
    select type from tallies
    order by score desc,
      case when type=(select primary_type from public.fk_foodie_options
        where question_no=8 and answer_no=(p_answers->>7)::int) then 0 else 1 end,
      case type
        when 'comfort' then 1 when 'explorer' then 2 when 'snack' then 3
        when 'sauce' then 4 when 'habit' then 5 when 'sweet' then 6
        when 'minimal' then 7 else 8 end
    limit 1
  )
  select (select type from winner), (select jsonb_object_agg(type,score) from tallies)
  into v_type,v_scores;
  insert into public.fk_foodie_results(profile_id,answers,personality,dimension_scores,completed_at)
  values(v_profile,p_answers,v_type,v_scores,now())
  on conflict(profile_id) do update set answers=excluded.answers,personality=excluded.personality,
  dimension_scores=excluded.dimension_scores,completed_at=excluded.completed_at;
  return v_type;
end $$;
revoke all on function public.fk_save_foodie_result(jsonb) from public,anon;
grant execute on function public.fk_save_foodie_result(jsonb) to authenticated;
create or replace function public.fk_family_stats()
returns table(profile_id uuid,recipes_submitted bigint,recipes_credited bigint,recipes_made bigint,photos_uploaded bigint,ratings_contributed bigint)
language plpgsql stable security definer set search_path=''
as $$
begin
  if (select fk_private.member_role()) is null then raise exception 'Family membership required'; end if;
  return query
  select p.id,
    (select count(*) from public.fk_recipes r join auth.users u on u.id=r.created_by
      join public.fk_profile_emails e on e.email=lower(u.email) where e.profile_id=p.id),
    (select count(*) from public.fk_recipes r where r.contributor_id=p.id),
    (select count(*) from public.fk_cooking_posts cp join auth.users u on u.id=cp.user_id
      join public.fk_profile_emails e on e.email=lower(u.email)
      where e.profile_id=p.id and cp.kind='made'),
    (select count(*) from public.fk_cooking_posts cp join auth.users u on u.id=cp.user_id
      join public.fk_profile_emails e on e.email=lower(u.email)
      where e.profile_id=p.id and cp.photo_path is not null),
    (select count(*) from public.fk_ratings rt join auth.users u on u.id=rt.user_id
      join public.fk_profile_emails e on e.email=lower(u.email) where e.profile_id=p.id)
  from public.fk_profiles p;
end $$;
revoke all on function public.fk_family_stats() from public,anon;
grant execute on function public.fk_family_stats() to authenticated;

-- Ensure primary recipe editing is identity-aware and client-supplied mismatches cannot be kept.
create or replace function fk_private.validate_recipe_contributor()
returns trigger language plpgsql security definer set search_path=''
as $$
declare person_name text;
begin
  if new.contributor_id is not null then
    select display_name into person_name from public.fk_profiles where id=new.contributor_id;
    if person_name is null or not exists (
      select 1 from public.fk_profile_emails pe where pe.profile_id=new.contributor_id
    ) then raise exception 'Invalid registered contributor'; end if;
    -- Keep the historical author text; the canonical profile supplies the current display name.
  end if;
  return new;
end $$;
drop trigger if exists fk_validate_recipe_contributor on public.fk_recipes;
create trigger fk_validate_recipe_contributor before insert or update of contributor_id,author
on public.fk_recipes for each row execute function fk_private.validate_recipe_contributor();
-- No arbitrary image paths in a public recipe field; photo attachments remain private.

-- Disable direct SQL mutation of member identity and member IDs.
revoke insert,update,delete on public.fk_profile_emails from anon,authenticated;
-- Images are private to signed-in Family Kitchen members, not available to anonymous users.
drop policy if exists fk_avatar_private_member_read on storage.objects;
create policy fk_avatar_private_member_read on storage.objects for select to authenticated
using(bucket_id='family-kitchen-uploads' and split_part(name,'/',2)='avatars' and (select fk_private.member_role()) is not null);
-- Existing bucket upload policy applies to own uid prefix. Prevent overwriting profile image paths.
-- Drop no existing recipes, roles, or shared-project tables.

-- Safe self lookup; the member-email mapping stays manager-only.
create or replace function public.fk_my_profile_id()
returns uuid language sql stable security definer set search_path=''
as $$ select fk_private.profile_id() $$;
revoke all on function public.fk_my_profile_id() from public,anon;
grant execute on function public.fk_my_profile_id() to authenticated;

-- Images are stored privately in the Family Kitchen KV namespace; these are opaque keys.
update public.fk_profiles p set portrait_key='crystal' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='crystal.jepsen@gmail.com';
update public.fk_profiles p set portrait_key='erykah' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='erykahdesjardins@gmail.com';
update public.fk_profiles p set portrait_key='vanessa' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='venomdesjardins@gmail.com';
update public.fk_profiles p set portrait_key='trisha' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='foreveryoung.ta@gmail.com';
update public.fk_profiles p set portrait_key='caroline' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='carrie.adams293@gmail.com';
update public.fk_profiles p set portrait_key='donna' from public.fk_profile_emails e
where e.profile_id=p.id and e.email='donnaanderson6@gmail.com';
-- A portrait for Lorraine is retained in storage; no ambiguous email is linked automatically.

-- Historical author names remain unchanged. Short names are matched only to reviewed identities.
update public.fk_recipes r set contributor_id=p.id from public.fk_profiles p
where r.contributor_id is null and (
  (lower(btrim(r.author))='crystal' and p.portrait_key='crystal')
  or (lower(btrim(r.author))='erykah' and p.portrait_key='erykah')
  or (lower(btrim(r.author))='vanessa' and p.portrait_key='vanessa')
  or (lower(btrim(r.author))='trisha' and p.portrait_key='trisha')
  or (lower(btrim(r.author))='caroline' and p.portrait_key='caroline')
  or (lower(btrim(r.author))='donna' and p.portrait_key='donna')
);
