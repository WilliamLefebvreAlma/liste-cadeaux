-- =====================================================================
-- Étape 6 : un(e) invité(e) peut quitter une liste
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================

-- 1) La fonction « quitter_liste » : retire la personne connectée de la liste.
--    Elle ne peut retirer QUE la personne connectée (auth.uid()),
--    jamais quelqu'un d'autre.
create or replace function public.quitter_liste(p_liste_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from membres
  where liste_id = p_liste_id and user_id = auth.uid();

  -- « found » est faux si aucune ligne n'a été supprimée
  if not found then
    raise exception 'Tu ne fais pas partie de cette liste';
  end if;
end;
$$;

revoke execute on function public.quitter_liste(uuid) from public, anon;
grant execute on function public.quitter_liste(uuid) to authenticated;


-- 2) Nettoyage automatique : quand quelqu'un quitte une liste (ou que le
--    propriétaire le retire), ses cochages sur cette liste sont effacés.
--    Sinon, les autres invités verraient « Offert par X » alors que X n'est
--    plus là, et personne n'achèterait ce cadeau.
--    (Ses messages, eux, restent dans les discussions.)
--
--    Un « trigger » (déclencheur) est une fonction que la base lance toute
--    seule après un événement, ici : après chaque suppression dans « membres ».
create or replace function public.nettoyer_cochages_membre()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from cochages c
  using cadeaux g
  where c.cadeau_id = g.id
    and g.liste_id = old.liste_id
    and c.user_id = old.user_id;
  return old;
end;
$$;

create trigger apres_depart_membre
  after delete on public.membres
  for each row execute function public.nettoyer_cochages_membre();
