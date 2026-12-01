-- =====================================================================
-- Étape 10 : le propriétaire peut modifier le nom de sa liste
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- Le propriétaire peut MODIFIER sa liste.
-- « using » : il ne peut toucher qu'à SES listes.
-- « with check » : après la modification, la liste doit toujours lui appartenir
--   (impossible de « donner » sa liste à quelqu'un d'autre en changeant proprietaire_id).
-- Les invités, eux, ne peuvent toujours pas renommer (le bouton 🔒 le vérifie).
drop policy if exists "Le propriétaire modifie sa liste" on public.listes;
create policy "Le propriétaire modifie sa liste"
  on public.listes for update to authenticated
  using (proprietaire_id = auth.uid())
  with check (proprietaire_id = auth.uid());

-- Un nom de liste ne peut pas être vide (ni juste des espaces), ni trop long
alter table public.listes drop constraint if exists titre_valide;
alter table public.listes
  add constraint titre_valide check (char_length(trim(titre)) between 1 and 100) not valid;
-- (« not valid » : la règle s'applique aux nouvelles modifications, sans bloquer
--  si une ancienne liste avait un nom trop long.)
