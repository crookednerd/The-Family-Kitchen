create table public.fk_upload_archives(recipe_id text primary key references public.fk_recipes(id) on delete cascade,user_id uuid not null default auth.uid() references auth.users(id),state text not null default 'pending' check(state in ('pending','done')));
alter table public.fk_upload_archives enable row level security;
create policy fk_archives_own on public.fk_upload_archives for all to authenticated using(user_id=(select auth.uid()) and (select fk_private.member_role()) is not null) with check(user_id=(select auth.uid()) and (select fk_private.member_role()) is not null and exists(select 1 from public.fk_recipes r where r.id=recipe_id and r.created_by=(select auth.uid())));
grant select,insert,update on public.fk_upload_archives to authenticated;
create function fk_private.queue_upload_archive() returns trigger language plpgsql security invoker set search_path='' as $$ begin if new.attachment_path is not null then insert into public.fk_upload_archives(recipe_id,user_id) values(new.id,new.created_by); end if; return new; end; $$;
revoke all on function fk_private.queue_upload_archive() from public,anon,authenticated;
create trigger fk_queue_upload_archive after insert on public.fk_recipes for each row execute function fk_private.queue_upload_archive();
create index fk_archive_user_idx on public.fk_upload_archives(user_id);
