-- Allow designated Family Kitchen editors to manage other profiles; self edit remains available.
drop policy if exists fk_profiles_owner_edit on public.fk_profiles;
create policy fk_profiles_owner_edit on public.fk_profiles for update to authenticated
using (id=(select fk_private.profile_id()) or (select fk_private.can_edit_recipes()))
with check (id=(select fk_private.profile_id()) or (select fk_private.can_edit_recipes()));
