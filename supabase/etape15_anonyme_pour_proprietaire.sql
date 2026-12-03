-- =====================================================================
-- Étape 15 : les invités anonymes sont cachés AUSSI au propriétaire
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- (Nécessite les étapes 13 et 14.)
-- =====================================================================

-- 1) Un « jeton » secret pour chaque invité sur chaque liste.
--    Le propriétaire ne connaît plus l'identité des anonymes… mais il doit
--    pouvoir les RETIRER de sa liste. Le jeton sert à ça : c'est un numéro
--    au hasard qui désigne « cette place d'invité », sans révéler qui c'est.
alter table public.membres
  add column if not exists jeton uuid not null default gen_random_uuid();


-- 2) Le nom affiché : maintenant, SEULE la personne elle-même voit son vrai
--    nom quand elle est anonyme. Le propriétaire voit « Invité(e) anonyme »
--    comme tout le monde.
create or replace function public.nom_sur_liste(p_user_id uuid, p_liste_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_user_id = auth.uid()
      or not coalesce((select m.anonyme from membres m
                       where m.liste_id = p_liste_id and m.user_id = p_user_id), false)
    then coalesce(nullif(trim(p.nom), ''), p.courriel, 'Invité(e)')
    else 'Invité(e) anonyme'
  end
  from (select 1) x
  left join profils p on p.id = p_user_id;
$$;

revoke execute on function public.nom_sur_liste(uuid, uuid) from public, anon, authenticated;


-- 3) La liste des invités : on renvoie maintenant aussi le « jeton »
--    (seulement au propriétaire, pour le bouton « Retirer »).
--    L'identifiant (user_id) d'un anonyme n'est plus renvoyé à personne,
--    sauf à lui-même.
--    (On supprime l'ancienne version d'abord, car ce qu'elle renvoie change.)
drop function if exists public.invites_de_liste(uuid);
create function public.invites_de_liste(p_liste_id uuid)
returns table (user_id uuid, jeton uuid, nom text, anonyme boolean, est_moi boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    case when m.user_id = auth.uid() or not m.anonyme then m.user_id end,
    case when l.proprietaire_id = auth.uid() then m.jeton end,
    public.nom_sur_liste(m.user_id, m.liste_id),
    m.anonyme,
    m.user_id = auth.uid()
  from membres m
  join listes l on l.id = m.liste_id
  where m.liste_id = p_liste_id
    and (l.proprietaire_id = auth.uid()
         or exists (select 1 from membres moi
                    where moi.liste_id = p_liste_id and moi.user_id = auth.uid()));
$$;

revoke execute on function public.invites_de_liste(uuid) from public, anon;
grant execute on function public.invites_de_liste(uuid) to authenticated;


-- 4) « retirer_membre » : le propriétaire retire une personne grâce à son jeton.
--    (Le nettoyage de ses cochages se fait tout seul : trigger de l'étape 6.)
create or replace function public.retirer_membre(p_liste_id uuid, p_jeton uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from listes where id = p_liste_id and proprietaire_id = auth.uid()) then
    raise exception 'Seul le propriétaire peut retirer quelqu''un de la liste';
  end if;

  delete from membres where liste_id = p_liste_id and jeton = p_jeton;

  if not found then
    raise exception 'Cette personne ne fait plus partie de la liste';
  end if;
end;
$$;

revoke execute on function public.retirer_membre(uuid, uuid) from public, anon;
grant execute on function public.retirer_membre(uuid, uuid) to authenticated;
