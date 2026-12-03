-- =====================================================================
-- Étape 14 : être anonyme PAR DÉFAUT
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- 1) Toute personne qui rejoint une liste (par code, par lien ou par
--    invitation courriel) sera anonyme dès le départ.
--    Elle pourra décocher la case si elle veut montrer son nom.
alter table public.membres
  alter column anonyme set default true;

-- 2) Les personnes DÉJÀ invitées deviennent anonymes elles aussi,
--    pour que tout le monde parte du même réglage.
--    (Chacun pourra ensuite décocher la case sur chaque liste.)
update public.membres set anonyme = true;
