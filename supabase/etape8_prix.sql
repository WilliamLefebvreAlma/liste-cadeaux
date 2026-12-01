-- =====================================================================
-- Étape 8 : des sections de prix pour les cadeaux
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- 1) Une nouvelle colonne « prix_max » dans la table des cadeaux.
--    Elle contient la limite de la tranche de prix :
--      25   = moins de 25 $
--      50   = moins de 50 $
--      75   = moins de 75 $
--      100  = moins de 100 $
--      9999 = 100 $ et plus
--      vide = prix non précisé (c'est le cas des cadeaux déjà existants)
alter table public.cadeaux
  add column prix_max integer
  check (prix_max in (25, 50, 75, 100, 9999));

-- 2) Le propriétaire de la liste peut MODIFIER ses cadeaux (pour changer le prix).
--    Les invités, eux, ne le peuvent toujours pas (le bouton 🔒 le vérifie).
create policy "Le propriétaire modifie ses cadeaux"
  on public.cadeaux for update to authenticated
  using (exists (select 1 from listes l where l.id = liste_id and l.proprietaire_id = auth.uid()))
  with check (exists (select 1 from listes l where l.id = liste_id and l.proprietaire_id = auth.uid()));
