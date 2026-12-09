-- The Family Kitchen: atomic personal recipe-box management.
-- SECURITY INVOKER preserves the existing fk_lists/fk_saved ownership RLS.
create or replace function public.fk_rename_list(p_old_name text, p_new_name text)
returns void language plpgsql security invoker set search_path = ''
as $fn$
declare
  v_user uuid := auth.uid();
  v_name text := regexp_replace(btrim(coalesce(p_new_name,'')), '\s+', ' ', 'g');
begin
  if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_old_name is null or btrim(p_old_name)='' then raise exception 'Original collection name required'; end if;
  if length(v_name) not between 1 and 60 or lower(v_name)='starred' then
    raise exception 'Invalid collection name';
  end if;
  perform 1 from public.fk_lists where user_id=v_user and name=p_old_name for update;
  if not found then raise exception 'Collection not found or access denied' using errcode='42501'; end if;
  if p_old_name=v_name then return; end if;
  if exists(select 1 from public.fk_lists where user_id=v_user and lower(name)=lower(v_name)) then
    raise exception 'A collection with this name already exists' using errcode='23505';
  end if;
  insert into public.fk_lists(user_id,name) values(v_user,v_name);
  update public.fk_saved set list_name=v_name where user_id=v_user and list_name=p_old_name;
  delete from public.fk_lists where user_id=v_user and name=p_old_name;
end $fn$;
revoke all on function public.fk_rename_list(text,text) from public, anon;
grant execute on function public.fk_rename_list(text,text) to authenticated;

create or replace function public.fk_delete_list(p_name text)
returns void language plpgsql security invoker set search_path = ''
as $fn$
declare v_user uuid := auth.uid();
begin
 if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_name is null or btrim(p_name)='' or lower(p_name)='starred' then
  raise exception 'Invalid collection name';
 end if;
 perform 1 from public.fk_lists where user_id=v_user and name=p_name for update;
 if not found then raise exception 'Collection not found or access denied' using errcode='42501'; end if;
 delete from public.fk_saved where user_id=v_user and list_name=p_name;
 delete from public.fk_lists where user_id=v_user and name=p_name;
end $fn$;
revoke all on function public.fk_delete_list(text) from public, anon;
grant execute on function public.fk_delete_list(text) to authenticated;
