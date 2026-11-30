-- =====================================================================
-- Étape 5 : le propriétaire peut supprimer une liste
-- À coller dans Supabase → SQL Editor → Run (une seule fois).
-- =====================================================================
--
-- Pourquoi une fonction (comme rejoindre_liste) plutôt qu'une simple règle RLS ?
-- Une liste a des « enfants » : ses cadeaux, ses membres, et (via les cadeaux)
-- les cochages et les messages. Il faut tout supprimer, dans le bon ordre,
-- sinon la base refuse. La fonction fait tout d'un coup, et vérifie d'abord
-- que c'est bien le propriétaire qui demande.

create or replace function public.supprimer_liste(p_liste_id uuid)
returns void
language plpgsql
security definer          -- la fonction peut supprimer malgré les règles RLS…
set search_path = public
as $$
begin
  -- … donc on vérifie NOUS-MÊMES que la personne connectée est la propriétaire
  if not exists (
    select 1 from listes
    where id = p_liste_id and proprietaire_id = auth.uid()
  ) then
    raise exception 'Seul le propriétaire peut supprimer cette liste';
  end if;

  -- Les cadeaux (leurs cochages et messages partent avec, grâce à « on delete cascade »)
  delete from cadeaux where liste_id = p_liste_id;
  -- Les invités de la liste
  delete from membres where liste_id = p_liste_id;
  -- Et enfin la liste elle-même
  delete from listes where id = p_liste_id;
end;
$$;

-- Seules les personnes connectées peuvent appeler la fonction
revoke execute on function public.supprimer_liste(uuid) from public, anon;
grant execute on function public.supprimer_liste(uuid) to authenticated;
