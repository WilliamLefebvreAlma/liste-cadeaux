-- =====================================================================
-- Étape 11 : chacun peut modifier son nom (section profil)
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- Chacun peut modifier SON profil, et seulement le sien.
-- « using » : on ne peut toucher qu'à la ligne dont l'id est le nôtre.
-- « with check » : après la modification, la ligne doit toujours être la nôtre.
drop policy if exists "Modifier son propre profil" on public.profils;
create policy "Modifier son propre profil"
  on public.profils for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Un nom ne peut pas être vide (ni juste des espaces), ni trop long
alter table public.profils drop constraint if exists nom_valide;
alter table public.profils
  add constraint nom_valide check (char_length(trim(nom)) between 1 and 50) not valid;
-- (« not valid » : la règle s'applique aux prochaines modifications seulement,
--  sans bloquer si un ancien profil avait un nom vide.)
