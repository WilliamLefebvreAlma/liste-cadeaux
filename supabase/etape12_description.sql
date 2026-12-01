-- =====================================================================
-- Étape 12 : une description (facultative) pour chaque cadeau
-- Ex. « Taille M, couleur bleu marine, pas de laine qui pique »
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- Une colonne de texte, facultative, de 500 caractères maximum.
-- (Les règles RLS existantes s'appliquent : seul le propriétaire de la liste
--  peut l'écrire ou la modifier ; les invités peuvent la lire.)
alter table public.cadeaux
  add column if not exists description text
  check (char_length(description) <= 500);
