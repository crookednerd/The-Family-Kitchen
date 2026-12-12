-- Runs on the hosted database in a transaction. Every test row is rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,aud,role) values('ba418dd1-981b-4e45-8c38-5e46e0a11351','fk-test-one@example.invalid',now(),'authenticated','authenticated'),('ba418dd1-981b-4e45-8c38-5e46e0a11352','fk-test-two@example.invalid',now(),'authenticated','authenticated'),('ba418dd1-981b-4e45-8c38-5e46e0a11353','fk-test-outsider@example.invalid',now(),'authenticated','authenticated');
insert into public.fk_members(email) values('fk-test-one@example.invalid'),('fk-test-two@example.invalid');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ba418dd1-981b-4e45-8c38-5e46e0a11351","role":"authenticated","email":"fk-test-one@example.invalid"}',true);
insert into public.fk_recipes(id,title,description,created_by,created_at,attachment_path) values('fk-test-recipe','Permission test','Test only',auth.uid(),now(),auth.uid()::text||'/test.pdf');
insert into public.fk_saved(recipe_id) values('fk-test-recipe');
insert into public.fk_lists(name) values('Test dinners');
insert into public.fk_ratings(recipe_id,stars) values('fk-test-recipe',5);
do $$ begin
 if (select count(*) from public.fk_saved)<>1 then raise exception 'Owner cannot reload saved recipe';end if;
 if (select count(*) from public.fk_upload_archives)<>1 then raise exception 'Attachment not queued';end if;
 if (select count(*) from public.sn_members)<>0 then raise exception 'Family Kitchen membership grants Stream North access';end if;
 begin insert into public.fk_members(email) values('fk-escalation@example.invalid'); raise exception 'Non-admin added member'; exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"ba418dd1-981b-4e45-8c38-5e46e0a11352","role":"authenticated","email":"fk-test-two@example.invalid"}',true);
do $$ begin
 if (select count(*) from public.fk_saved)<>0 then raise exception 'Another member can read private saved recipes';end if;
 if (select count(*) from public.fk_lists)<>0 then raise exception 'Another member can read private lists';end if;
 if (select count(*) from public.fk_ratings)<>0 then raise exception 'Another member can read private votes';end if;
 if (select count(*) from public.fk_upload_archives)<>0 then raise exception 'Another member can read archive queue';end if;
 begin insert into public.fk_saved(user_id,recipe_id) values('ba418dd1-981b-4e45-8c38-5e46e0a11351','1');raise exception 'Member wrote another user saved list';exception when insufficient_privilege then null;end;
end $$;
insert into public.fk_ratings(recipe_id,stars) values('fk-test-recipe',3);
do $$ begin if (select average from public.fk_rating_summary() where recipe_id='fk-test-recipe')<>4 then raise exception 'Rating aggregate incorrect';end if;end $$;
select set_config('request.jwt.claims','{"sub":"ba418dd1-981b-4e45-8c38-5e46e0a11353","role":"authenticated","email":"fk-test-outsider@example.invalid"}',true);
do $$ begin
 if (select count(*) from public.fk_members)<>0 then raise exception 'Outsider reads membership';end if;
 begin insert into public.fk_recipes(title,description,created_by,created_at) values('Forbidden','Forbidden',auth.uid(),now());raise exception 'Outsider published recipe';exception when insufficient_privilege then null;end;
end $$;
-- Exercise the atomic personal-box RPCs under different authenticated identities.
select set_config('request.jwt.claims','{"sub":"ba418dd1-981b-4e45-8c38-5e46e0a11351","role":"authenticated","email":"fk-test-one@example.invalid"}',true);
insert into public.fk_lists(name) values('RPC box original');
insert into public.fk_saved(recipe_id,list_name) values('fk-test-recipe','RPC box original');
select public.fk_rename_list('RPC box original','RPC box renamed');
do $ begin
 if (select count(*) from public.fk_lists where name='RPC box renamed') <> 1 then raise exception 'Rename did not update owner list'; end if;
 if (select count(*) from public.fk_saved where list_name='RPC box renamed') <> 1 then raise exception 'Rename did not preserve saved recipes'; end if;
end $;
select set_config('request.jwt.claims','{"sub":"ba418dd1-981b-4e45-8c38-5e46e0a11352","role":"authenticated","email":"fk-test-two@example.invalid"}',true);
do $ begin
 begin
  perform public.fk_delete_list('RPC box renamed');
  raise exception 'Other member could delete owner list';
 exception when insufficient_privilege then null; end;
end $;
select set_config('request.jwt.claims','{"sub":"ba418dd1-981b-4e45-8c38-5e46e0a11351","role":"authenticated","email":"fk-test-one@example.invalid"}',true);
select public.fk_delete_list('RPC box renamed');
do $ begin
 if (select count(*) from public.fk_lists where name='RPC box renamed') <> 0 then raise exception 'Box delete failed'; end if;
 if (select count(*) from public.fk_saved where list_name='RPC box renamed') <> 0 then raise exception 'Box association delete failed'; end if;
 if (select count(*) from public.fk_recipes where id='fk-test-recipe') <> 1 then raise exception 'Box delete removed original recipe'; end if;
end $;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$ begin
 if (select count(*) from public.fk_recipes)<318 then raise exception 'Public catalogue unavailable';end if;
 begin insert into public.fk_recipes(title,description) values('Forbidden','Forbidden');raise exception 'Anonymous user published';exception when insufficient_privilege then null;end;
end $$;
rollback;
