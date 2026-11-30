-- =====================================================================
-- Étape 2 : les cochages (« je l'offre »), CACHÉS AU PROPRIÉTAIRE
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- 1) La table : une ligne = « telle personne offre tel cadeau »
create table public.cochages (
  id         uuid primary key default gen_random_uuid(),
  cadeau_id  uuid not null references public.cadeaux(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profils(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (cadeau_id)  -- un cadeau ne peut être coché que par une seule personne
);

-- 2) Une fonction qui répond à la question :
--    « La personne connectée a-t-elle le droit de voir les cochages de ce cadeau ? »
--    OUI seulement si elle est INVITÉE sur la liste ET n'en est PAS la propriétaire.
--    (On exclut le propriétaire explicitement, même s'il s'était ajouté comme membre.)
--    « security definer » : la fonction lit les tables sans être bloquée par
--    leurs propres règles RLS (ça évite les boucles entre règles).
create or replace function public.peut_voir_cochages(p_cadeau_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from cadeaux c
    join listes  l on l.id = c.liste_id
    join membres m on m.liste_id = l.id
    where c.id = p_cadeau_id
      and m.user_id = auth.uid()
      and l.proprietaire_id <> auth.uid()
  );
$$;

-- 3) Les règles RLS : sans règle, personne ne peut rien faire
alter table public.cochages enable row level security;

-- Voir : seulement les invités (jamais le propriétaire)
create policy "Invités : voir les cochages"
  on public.cochages for select to authenticated
  using (public.peut_voir_cochages(cadeau_id));

-- Cocher : seulement pour soi-même, et seulement si on est invité
create policy "Invités : cocher pour soi"
  on public.cochages for insert to authenticated
  with check (user_id = auth.uid() and public.peut_voir_cochages(cadeau_id));

-- Décocher : seulement ses propres cochages
create policy "Invités : décocher ses propres cochages"
  on public.cochages for delete to authenticated
  using (user_id = auth.uid());

-- (Pas de règle « update » : personne ne peut modifier un cochage.)

-- 4) Donner accès à la table via l'API (les règles RLS ci-dessus filtrent ensuite)
grant select, insert, delete on public.cochages to authenticated;
