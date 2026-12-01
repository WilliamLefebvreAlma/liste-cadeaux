-- =====================================================================
-- Étape 9 : un prix EXACT pour chaque cadeau (remplace les tranches de l'étape 8)
-- Les sections (« 25 $ et moins », « 50 $ et moins »…) sont calculées
-- automatiquement par le site à partir de ce prix.
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- Fonctionne que tu aies exécuté l'étape 8 ou non.
-- =====================================================================

-- 1) La colonne « prix » : un nombre avec 2 décimales (ex. 24.99), jamais négatif
alter table public.cadeaux
  add column if not exists prix numeric(10, 2) check (prix >= 0);

-- 2) On enlève l'ancienne colonne des tranches (étape 8), si elle existe
alter table public.cadeaux
  drop column if exists prix_max;

-- 3) Le propriétaire de la liste peut MODIFIER ses cadeaux (nom, lien, prix).
--    Les invités, eux, ne le peuvent toujours pas (le bouton 🔒 le vérifie).
--    « drop … if exists » puis « create » : on peut relancer ce fichier sans erreur.
drop policy if exists "Le propriétaire modifie ses cadeaux" on public.cadeaux;
create policy "Le propriétaire modifie ses cadeaux"
  on public.cadeaux for update to authenticated
  using (exists (select 1 from listes l where l.id = liste_id and l.proprietaire_id = auth.uid()))
  with check (exists (select 1 from listes l where l.id = liste_id and l.proprietaire_id = auth.uid()));
