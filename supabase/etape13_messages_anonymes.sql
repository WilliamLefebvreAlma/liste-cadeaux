-- =====================================================================
-- Étape 13 : messages ANONYMES d'un invité vers le propriétaire de la liste
-- Le propriétaire peut répondre, mais ne sait JAMAIS qui lui écrit.
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================
--
-- Comment l'anonymat est garanti (côté base de données) :
--  • Les deux tables ci-dessous ont la RLS activée SANS AUCUNE règle :
--    personne ne peut les lire ou les écrire directement.
--  • On passe UNIQUEMENT par des fonctions, qui vérifient qui demande
--    et ne renvoient JAMAIS l'identité de l'invité au propriétaire.
--  • Le propriétaire voit « Anonyme 1 », « Anonyme 2 »… pour savoir à quelle
--    conversation il répond, mais pas qui se cache derrière.

-- 1) Une conversation = un invité anonyme ↔ le propriétaire, sur une liste
create table public.conversations (
  id         uuid primary key default gen_random_uuid(),
  liste_id   uuid not null references public.listes(id) on delete cascade,
  invite_id  uuid not null references public.profils(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (liste_id, invite_id) -- une seule conversation par invité et par liste
);

-- 2) Les messages d'une conversation
create table public.messages_prives (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.conversations(id) on delete cascade,
  du_proprietaire  boolean not null, -- vrai = réponse du propriétaire ; faux = message de l'invité
  contenu          text not null check (char_length(trim(contenu)) between 1 and 1000),
  created_at       timestamptz not null default now()
);

-- RLS activée, AUCUNE règle → aucun accès direct possible
alter table public.conversations enable row level security;
alter table public.messages_prives enable row level security;


-- 3) INVITÉ : envoyer un message anonyme au propriétaire
create or replace function public.envoyer_message_anonyme(p_liste_id uuid, p_contenu text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conversation uuid;
begin
  -- Il faut être invité sur la liste, et ne pas en être le propriétaire
  if not exists (
    select 1 from membres m join listes l on l.id = m.liste_id
    where m.liste_id = p_liste_id and m.user_id = auth.uid() and l.proprietaire_id <> auth.uid()
  ) then
    raise exception 'Tu dois être invité(e) sur cette liste pour écrire au propriétaire';
  end if;

  -- On retrouve (ou on crée) MA conversation sur cette liste
  insert into conversations (liste_id, invite_id) values (p_liste_id, auth.uid())
  on conflict (liste_id, invite_id) do nothing;
  select id into v_conversation from conversations
  where liste_id = p_liste_id and invite_id = auth.uid();

  insert into messages_prives (conversation_id, du_proprietaire, contenu)
  values (v_conversation, false, trim(p_contenu));
end;
$$;


-- 4) INVITÉ : lire MA conversation avec le propriétaire
create or replace function public.ma_conversation_anonyme(p_liste_id uuid)
returns table (du_proprietaire boolean, contenu text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select mp.du_proprietaire, mp.contenu, mp.created_at
  from messages_prives mp
  join conversations c on c.id = mp.conversation_id
  where c.liste_id = p_liste_id and c.invite_id = auth.uid()
  order by mp.created_at;
$$;


-- 5) PROPRIÉTAIRE : lire toutes les conversations de SA liste
--    → renvoie un numéro (« Anonyme 1 »…), JAMAIS l'identité de l'invité
create or replace function public.conversations_de_ma_liste(p_liste_id uuid)
returns table (conversation_id uuid, numero bigint, du_proprietaire boolean, contenu text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with mes_conversations as (
    select c.id, row_number() over (order by c.created_at) as numero
    from conversations c
    join listes l on l.id = c.liste_id
    where c.liste_id = p_liste_id and l.proprietaire_id = auth.uid() -- seulement MA liste
  )
  select mc.id, mc.numero, mp.du_proprietaire, mp.contenu, mp.created_at
  from mes_conversations mc
  join messages_prives mp on mp.conversation_id = mc.id
  order by mc.numero, mp.created_at;
$$;


-- 6) PROPRIÉTAIRE : répondre dans une conversation de SA liste
create or replace function public.repondre_message_anonyme(p_conversation_id uuid, p_contenu text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from conversations c join listes l on l.id = c.liste_id
    where c.id = p_conversation_id and l.proprietaire_id = auth.uid()
  ) then
    raise exception 'Seul le propriétaire de la liste peut répondre';
  end if;

  insert into messages_prives (conversation_id, du_proprietaire, contenu)
  values (p_conversation_id, true, trim(p_contenu));
end;
$$;


-- 7) Seules les personnes connectées peuvent utiliser ces fonctions
revoke execute on function public.envoyer_message_anonyme(uuid, text) from public, anon;
revoke execute on function public.ma_conversation_anonyme(uuid) from public, anon;
revoke execute on function public.conversations_de_ma_liste(uuid) from public, anon;
revoke execute on function public.repondre_message_anonyme(uuid, text) from public, anon;
grant execute on function public.envoyer_message_anonyme(uuid, text) to authenticated;
grant execute on function public.ma_conversation_anonyme(uuid) to authenticated;
grant execute on function public.conversations_de_ma_liste(uuid) to authenticated;
grant execute on function public.repondre_message_anonyme(uuid, text) to authenticated;
