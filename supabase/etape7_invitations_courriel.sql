-- =====================================================================
-- Étape 7 : inviter quelqu'un par son courriel
-- L'invitation n'est PAS envoyée par courriel : elle apparaît dans la
-- « boîte d'invitations » de la personne quand elle se connecte au site.
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- 1) La table : une ligne = « tel courriel est invité sur telle liste »
--    (la personne n'a même pas besoin d'avoir déjà un compte)
create table public.invitations (
  id         uuid primary key default gen_random_uuid(),
  liste_id   uuid not null references public.listes(id) on delete cascade,
  courriel   text not null check (courriel = lower(trim(courriel)) and courriel like '%@%'),
  invite_par uuid not null default auth.uid() references public.profils(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (liste_id, courriel)  -- pas deux fois la même invitation
);

-- Petit raccourci : le courriel de la personne connectée, en minuscules.
-- (auth.jwt() contient les informations du compte connecté)
create or replace function public.mon_courriel()
returns text
language sql
stable
as $$
  select lower(auth.jwt() ->> 'email');
$$;

-- 2) Les règles RLS
alter table public.invitations enable row level security;

-- Voir : la personne invitée (c'est son courriel) OU le propriétaire de la liste
create policy "Voir ses invitations ou celles de ses listes"
  on public.invitations for select to authenticated
  using (
    courriel = public.mon_courriel()
    or exists (select 1 from listes l where l.id = liste_id and l.proprietaire_id = auth.uid())
  );

-- Créer : seulement le propriétaire de la liste, en son propre nom
create policy "Le propriétaire invite"
  on public.invitations for insert to authenticated
  with check (
    invite_par = auth.uid()
    and exists (select 1 from listes l where l.id = liste_id and l.proprietaire_id = auth.uid())
  );

-- Supprimer : la personne invitée (refuser) OU le propriétaire (annuler)
create policy "Refuser ou annuler une invitation"
  on public.invitations for delete to authenticated
  using (
    courriel = public.mon_courriel()
    or exists (select 1 from listes l where l.id = liste_id and l.proprietaire_id = auth.uid())
  );

grant select, insert, delete on public.invitations to authenticated;


-- 3) « mes_invitations » : la boîte d'invitations de la personne connectée.
--    Pourquoi une fonction ? Tant qu'elle n'a pas accepté, la personne n'a pas
--    le droit de voir la liste (règles RLS de « listes »). La fonction lui
--    donne juste ce qu'il faut : le titre de la liste et le nom de qui invite.
create or replace function public.mes_invitations()
returns table (id uuid, titre text, invite_par_nom text)
language sql
stable
security definer
set search_path = public
as $$
  select i.id, l.titre, p.nom
  from invitations i
  join listes  l on l.id = i.liste_id
  left join profils p on p.id = i.invite_par
  where i.courriel = public.mon_courriel()
  order by i.created_at desc;
$$;

revoke execute on function public.mes_invitations() from public, anon;
grant execute on function public.mes_invitations() to authenticated;


-- 4) « accepter_invitation » : devient membre de la liste, puis l'invitation disparaît
create or replace function public.accepter_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_liste_id uuid;
begin
  -- On vérifie que l'invitation est bien pour MON courriel
  select liste_id into v_liste_id
  from invitations
  where id = p_invitation_id and courriel = public.mon_courriel();

  if v_liste_id is null then
    raise exception 'Invitation introuvable';
  end if;

  -- On devient membre (sauf si on l'est déjà)
  if not exists (select 1 from membres where liste_id = v_liste_id and user_id = auth.uid()) then
    insert into membres (liste_id, user_id) values (v_liste_id, auth.uid());
  end if;

  delete from invitations where id = p_invitation_id;
end;
$$;

revoke execute on function public.accepter_invitation(uuid) from public, anon;
grant execute on function public.accepter_invitation(uuid) to authenticated;
