-- =====================================================================
-- Étape 3 : discussion entre invités, par cadeau, CACHÉE AU PROPRIÉTAIRE
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- Nécessite l'étape 2 (on réutilise la fonction peut_voir_cochages).
-- =====================================================================

-- 1) La table : une ligne = un message écrit sous un cadeau
create table public.messages (
  id         uuid primary key default gen_random_uuid(),
  cadeau_id  uuid not null references public.cadeaux(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profils(id) on delete cascade,
  contenu    text not null check (char_length(trim(contenu)) between 1 and 1000),
  created_at timestamptz not null default now()
);

-- 2) Les règles RLS.
--    On réutilise la fonction de l'étape 2 : elle répond OUI seulement si la
--    personne est INVITÉE sur la liste du cadeau ET n'en est PAS la propriétaire.
--    C'est exactement la règle qu'on veut pour la discussion aussi.
alter table public.messages enable row level security;

-- Lire : seulement les invités (jamais le propriétaire)
create policy "Invités : lire les messages"
  on public.messages for select to authenticated
  using (public.peut_voir_cochages(cadeau_id));

-- Écrire : seulement en son propre nom, et seulement si on est invité
create policy "Invités : écrire un message"
  on public.messages for insert to authenticated
  with check (user_id = auth.uid() and public.peut_voir_cochages(cadeau_id));

-- Supprimer : seulement ses propres messages
create policy "Invités : supprimer ses propres messages"
  on public.messages for delete to authenticated
  using (user_id = auth.uid());

-- (Pas de règle « update » : un message envoyé ne peut pas être modifié.)

-- 3) Donner accès à la table via l'API (les règles RLS ci-dessus filtrent ensuite)
grant select, insert, delete on public.messages to authenticated;
