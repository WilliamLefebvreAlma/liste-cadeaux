-- =====================================================================
-- Étape 13 : rester anonyme auprès des autres invités
-- Un(e) invité(e) peut choisir, liste par liste, d'apparaître comme
-- « Invité(e) anonyme » pour les AUTRES INVITÉS :
--   - dans la liste des personnes invitées,
--   - dans « Offert par … »,
--   - dans les discussions.
-- Le propriétaire de la liste, lui, voit toujours qui est invité
-- (c'est lui qui invite et qui peut retirer quelqu'un).
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- 1) Une case « anonyme » pour chaque invité, sur chaque liste
alter table public.membres
  add column if not exists anonyme boolean not null default false;


-- 2) « changer_anonymat » : je deviens anonyme (ou non) sur une liste.
--    On ne peut changer QUE sa propre case.
create or replace function public.changer_anonymat(p_liste_id uuid, p_anonyme boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update membres set anonyme = p_anonyme
  where liste_id = p_liste_id and user_id = auth.uid();

  if not found then
    raise exception 'Tu ne fais pas partie de cette liste';
  end if;
end;
$$;

revoke execute on function public.changer_anonymat(uuid, boolean) from public, anon;
grant execute on function public.changer_anonymat(uuid, boolean) to authenticated;


-- 3) « nom_sur_liste » : le nom à AFFICHER pour une personne sur une liste,
--    selon QUI regarde.
--    - Je me regarde moi-même → mon vrai nom
--    - Le propriétaire regarde → le vrai nom
--    - Un autre invité regarde quelqu'un d'anonyme → « Invité(e) anonyme »
--    Cette fonction sert seulement aux fonctions ci-dessous : personne ne peut
--    l'appeler directement (sinon on pourrait demander le nom de n'importe qui).
create or replace function public.nom_sur_liste(p_user_id uuid, p_liste_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_user_id = auth.uid()
      or exists (select 1 from listes l where l.id = p_liste_id and l.proprietaire_id = auth.uid())
      or not coalesce((select m.anonyme from membres m
                       where m.liste_id = p_liste_id and m.user_id = p_user_id), false)
    then coalesce(nullif(trim(p.nom), ''), p.courriel, 'Invité(e)')
    else 'Invité(e) anonyme'
  end
  from (select 1) x
  left join profils p on p.id = p_user_id;
$$;

revoke execute on function public.nom_sur_liste(uuid, uuid) from public, anon, authenticated;


-- 4) « invites_de_liste » : les personnes invitées, avec les noms déjà masqués.
--    Pour un invité anonyme vu par un autre invité, on ne renvoie même pas
--    son identifiant (user_id vide) : impossible de retrouver qui c'est.
create or replace function public.invites_de_liste(p_liste_id uuid)
returns table (user_id uuid, nom text, anonyme boolean, est_moi boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    case when m.user_id = auth.uid() or l.proprietaire_id = auth.uid() or not m.anonyme
         then m.user_id end,
    public.nom_sur_liste(m.user_id, m.liste_id),
    m.anonyme,
    m.user_id = auth.uid()
  from membres m
  join listes l on l.id = m.liste_id
  where m.liste_id = p_liste_id
    -- seulement si je suis le propriétaire OU un(e) invité(e) de cette liste
    and (l.proprietaire_id = auth.uid()
         or exists (select 1 from membres moi
                    where moi.liste_id = p_liste_id and moi.user_id = auth.uid()));
$$;

revoke execute on function public.invites_de_liste(uuid) from public, anon;
grant execute on function public.invites_de_liste(uuid) to authenticated;


-- 5) « cochages_de_liste » : qui offre quoi, avec les noms masqués.
--    Toujours JAMAIS visible par le propriétaire (peut_voir_cochages, étape 2).
create or replace function public.cochages_de_liste(p_liste_id uuid)
returns table (cadeau_id uuid, nom text, est_moi boolean)
language sql
stable
security definer
set search_path = public
as $$
  select c.cadeau_id, public.nom_sur_liste(c.user_id, p_liste_id), c.user_id = auth.uid()
  from cochages c
  join cadeaux g on g.id = c.cadeau_id
  where g.liste_id = p_liste_id
    and public.peut_voir_cochages(c.cadeau_id);
$$;

revoke execute on function public.cochages_de_liste(uuid) from public, anon;
grant execute on function public.cochages_de_liste(uuid) to authenticated;


-- 6) « messages_de_liste » : les discussions, avec les noms masqués.
--    Toujours JAMAIS visible par le propriétaire.
create or replace function public.messages_de_liste(p_liste_id uuid)
returns table (id uuid, cadeau_id uuid, contenu text, created_at timestamptz, nom text, est_moi boolean)
language sql
stable
security definer
set search_path = public
as $$
  select ms.id, ms.cadeau_id, ms.contenu, ms.created_at,
         public.nom_sur_liste(ms.user_id, p_liste_id), ms.user_id = auth.uid()
  from messages ms
  join cadeaux g on g.id = ms.cadeau_id
  where g.liste_id = p_liste_id
    and public.peut_voir_cochages(ms.cadeau_id)
  order by ms.created_at;
$$;

revoke execute on function public.messages_de_liste(uuid) from public, anon;
grant execute on function public.messages_de_liste(uuid) to authenticated;
