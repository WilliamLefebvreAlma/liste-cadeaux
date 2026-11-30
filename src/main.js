import './style.css'
import { supabase } from './supabaseClient.js'

const app = document.querySelector('#app')

// Les discussions (étape 3) qui sont ouvertes à l'écran, pour les garder
// ouvertes quand on recharge la liste des cadeaux
const discussionsOuvertes = new Set()

// ---------- Écran 1 : connexion / création de compte ----------
function afficherConnexion() {
  app.innerHTML = `
    <h1>Mes listes de cadeaux</h1>
    <p class="presentation">
      Créez votre liste de cadeaux et partagez-la avec vos proches grâce à un code.
      Vos invités indiquent ce qu'ils offrent et en discutent entre eux…
      sans que vous ne voyiez rien : la surprise reste entière !
    </p>
    <input id="courriel" type="email" placeholder="Courriel" />
    <input id="mdp" type="password" placeholder="Mot de passe (6 caractères min.)" />
    <button id="btn-connexion">Se connecter</button>
    <button id="btn-inscription">Créer un compte</button>
    <p id="message"></p>
  `
  const message = document.querySelector('#message')

  document.querySelector('#btn-inscription').addEventListener('click', async () => {
    const email = document.querySelector('#courriel').value
    const password = document.querySelector('#mdp').value
    const { error } = await supabase.auth.signUp({ email, password })
    if (error) message.textContent = error.message
    else demarrer()
  })

  document.querySelector('#btn-connexion').addEventListener('click', async () => {
    const email = document.querySelector('#courriel').value
    const password = document.querySelector('#mdp').value
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) message.textContent = error.message
    else demarrer()
  })
}

// ---------- Écran 2 : accueil ----------
function afficherAccueil(user) {
  app.innerHTML = `
    <h1>Mes listes de cadeaux</h1>
    <p id="info"></p>

    <h2>Mes listes</h2>
    <ul id="mes-listes"></ul>
    <input id="titre-liste" placeholder="Nom de la nouvelle liste (ex. Noël 2026)" />
    <button id="btn-creer-liste">Créer la liste</button>

    <h2>Listes où je suis invité(e)</h2>
    <ul id="listes-invitees"></ul>
    <input id="code-invitation" placeholder="Code d'invitation" />
    <button id="btn-rejoindre">Rejoindre une liste</button>

    <p id="message"></p>
    <button id="btn-deconnexion">Se déconnecter</button>
  `
  document.querySelector('#info').textContent = 'Connecté : ' + user.email
  const message = document.querySelector('#message')

  chargerListes(user)

  // Créer une liste
  document.querySelector('#btn-creer-liste').addEventListener('click', async () => {
    const champ = document.querySelector('#titre-liste')
    const titre = champ.value.trim()
    if (!titre) return
    const { error } = await supabase.from('listes').insert({ titre })
    if (error) {
      message.textContent = error.message
    } else {
      champ.value = ''
      message.textContent = ''
      chargerListes(user)
    }
  })

  // Rejoindre une liste avec un code
  document.querySelector('#btn-rejoindre').addEventListener('click', async () => {
    const champ = document.querySelector('#code-invitation')
    const code = champ.value.trim()
    if (!code) return
    const { error } = await supabase.rpc('rejoindre_liste', { p_code: code })
    if (error) {
      message.textContent = error.message
    } else {
      champ.value = ''
      message.textContent = ''
      chargerListes(user)
    }
  })

  document.querySelector('#btn-deconnexion').addEventListener('click', async () => {
    await supabase.auth.signOut()
    demarrer()
  })
}

// Affiche mes listes d'un côté, les listes où je suis invité(e) de l'autre
async function chargerListes(user) {
  const { data, error } = await supabase
    .from('listes')
    .select('id, titre, proprietaire_id, code_invitation')
    .order('created_at', { ascending: false })

  const mesListes = document.querySelector('#mes-listes')
  const invitees = document.querySelector('#listes-invitees')
  mesListes.innerHTML = ''
  invitees.innerHTML = ''
  if (error) {
    mesListes.textContent = error.message
    return
  }

  for (const liste of data) {
    const li = document.createElement('li')
    const bouton = document.createElement('button')
    bouton.textContent = liste.titre
    bouton.addEventListener('click', () => afficherListe(liste, user))
    li.appendChild(bouton)

    if (liste.proprietaire_id === user.id) mesListes.appendChild(li)
    else invitees.appendChild(li)
  }
}

// ---------- Écran 3 : le contenu d'une liste ----------
function afficherListe(liste, user) {
  const estProprio = liste.proprietaire_id === user.id

  app.innerHTML = `
    <button id="btn-retour">← Retour</button>
    <h1 id="titre"></h1>
    <p id="proprio"></p>
    <p id="zone-code"></p>

    <h2>Idées de cadeaux</h2>
    <ul id="cadeaux"></ul>
    <div id="zone-ajout"></div>

    <h2>Personnes invitées</h2>
    <ul id="invites"></ul>
    <p id="message"></p>
    <div id="zone-supprimer"></div>
    <div id="zone-test"></div>
  `
  document.querySelector('#titre').textContent = liste.titre
  document.querySelector('#btn-retour').addEventListener('click', demarrer)

  // Qui est le propriétaire de la liste ?
  supabase
    .from('profils')
    .select('nom, courriel')
    .eq('id', liste.proprietaire_id)
    .single()
    .then(({ data }) => {
      const zone = document.querySelector('#proprio')
      if (data && zone) zone.textContent = 'Liste de : ' + data.nom + ' (' + data.courriel + ')'
    })

  // Seul le propriétaire voit le code et peut ajouter des cadeaux
  if (estProprio) {
    document.querySelector('#zone-code').textContent =
      "Code d'invitation à partager : " + liste.code_invitation

    document.querySelector('#zone-ajout').innerHTML = `
      <input id="nom-cadeau" placeholder="Idée de cadeau" />
      <input id="lien-cadeau" placeholder="Lien (facultatif)" />
      <button id="btn-ajouter">Ajouter</button>
    `
    const message = document.querySelector('#message')

    document.querySelector('#btn-ajouter').addEventListener('click', async () => {
      const nom = document.querySelector('#nom-cadeau').value.trim()
      const lien = document.querySelector('#lien-cadeau').value.trim()
      if (!nom) return

      const { error } = await supabase
        .from('cadeaux')
        .insert({ liste_id: liste.id, nom, lien: lien || null })

      if (error) {
        message.textContent = error.message
      } else {
        document.querySelector('#nom-cadeau').value = ''
        document.querySelector('#lien-cadeau').value = ''
        chargerCadeaux(liste.id, estProprio, user.id)
      }
    })
  }

  chargerCadeaux(liste.id, estProprio, user.id)
  chargerInvites(liste, estProprio)

  // Seul le propriétaire peut supprimer la liste
  if (estProprio) {
    const bouton = document.createElement('button')
    bouton.textContent = '🗑️ Supprimer cette liste'
    bouton.className = 'danger'
    bouton.addEventListener('click', async () => {
      // On demande confirmation : c'est définitif !
      const ok = confirm(
        'Supprimer la liste « ' + liste.titre + ' » ?\n\n' +
        'Les cadeaux, les invités, les cochages et les messages seront effacés. ' +
        'Impossible de revenir en arrière.'
      )
      if (!ok) return

      const { error } = await supabase.rpc('supprimer_liste', { p_liste_id: liste.id })
      if (error) document.querySelector('#message').textContent = error.message
      else demarrer() // retour à l'accueil
    })
    document.querySelector('#zone-supprimer').append(bouton)
  }

  // Bouton de test, visible seulement pendant le développement (npm run dev).
  // Le test n'est pas le même pour un(e) invité(e) et pour le propriétaire.
  if (import.meta.env.DEV) {
    const zone = document.querySelector('#zone-test')
    const bouton = document.createElement('button')
    bouton.textContent = '🔒 Tester la sécurité (dev)'
    const resultats = document.createElement('ul')
    bouton.addEventListener('click', () => {
      if (estProprio) testerSecuriteProprio(liste, resultats)
      else testerSecurite(liste, user, resultats)
    })
    zone.append(bouton, resultats)
  }
}

// ---------- Test de sécurité (dev seulement) ----------
// Essaie de faire, en tant qu'invité(e), des choses INTERDITES.
// Chaque essai doit être bloqué par la base de données (RLS).
async function testerSecurite(liste, user, ul) {
  ul.innerHTML = ''
  function afficher(reussi, texte) {
    const li = document.createElement('li')
    li.textContent = (reussi ? '✅ ' : '❌ ') + texte
    ul.appendChild(li)
  }

  // 1) Ajouter un cadeau dans la liste de quelqu'un d'autre
  const ajout = await supabase
    .from('cadeaux')
    .insert({ liste_id: liste.id, nom: 'Cadeau pirate' })
    .select()
  afficher(!!ajout.error, 'Ajouter un cadeau : ' + (ajout.error ? 'bloqué' : 'AUTORISÉ, problème !'))

  // 2) Modifier les cadeaux
  const modif = await supabase
    .from('cadeaux')
    .update({ nom: 'Modifié par un pirate' })
    .eq('liste_id', liste.id)
    .select()
  const modifBloquee = !!modif.error || modif.data.length === 0
  afficher(modifBloquee, 'Modifier les cadeaux : ' + (modifBloquee ? 'bloqué' : 'AUTORISÉ, problème !'))

  // 3) Supprimer les cadeaux
  const suppr = await supabase
    .from('cadeaux')
    .delete()
    .eq('liste_id', liste.id)
    .select()
  const supprBloquee = !!suppr.error || suppr.data.length === 0
  afficher(supprBloquee, 'Supprimer les cadeaux : ' + (supprBloquee ? 'bloqué' : 'AUTORISÉ, problème !'))

  // 4) Renommer la liste
  const renom = await supabase
    .from('listes')
    .update({ titre: 'Liste piratée' })
    .eq('id', liste.id)
    .select()
  const renomBloque = !!renom.error || renom.data.length === 0
  afficher(renomBloque, 'Renommer la liste : ' + (renomBloque ? 'bloqué' : 'AUTORISÉ, problème !'))

  // 5) Cocher un cadeau AU NOM de quelqu'un d'autre (ici : le propriétaire)
  const { data: cadeaux } = await supabase.from('cadeaux').select('id').eq('liste_id', liste.id).limit(1)
  if (cadeaux && cadeaux.length > 0) {
    const faux = await supabase
      .from('cochages')
      .insert({ cadeau_id: cadeaux[0].id, user_id: liste.proprietaire_id })
      .select()
    afficher(!!faux.error, "Cocher au nom de quelqu'un d'autre : " + (faux.error ? 'bloqué' : 'AUTORISÉ, problème !'))

    // 6) Écrire un message AU NOM de quelqu'un d'autre (ici : le propriétaire)
    const fauxMsg = await supabase
      .from('messages')
      .insert({ cadeau_id: cadeaux[0].id, user_id: liste.proprietaire_id, contenu: 'Message pirate' })
      .select()
    afficher(!!fauxMsg.error, "Écrire au nom de quelqu'un d'autre : " + (fauxMsg.error ? 'bloqué' : 'AUTORISÉ, problème !'))
  }

  // 7) Supprimer la liste (seul le propriétaire en a le droit)
  const suppression = await supabase.rpc('supprimer_liste', { p_liste_id: liste.id })
  afficher(!!suppression.error, 'Supprimer la liste : ' + (suppression.error ? 'bloqué' : 'AUTORISÉ, problème !'))

  // On rafraîchit l'affichage au cas où un essai aurait réussi
  chargerCadeaux(liste.id, false, user.id)
}

// Test pour le PROPRIÉTAIRE : il ne doit voir AUCUN cochage sur sa liste,
// même en interrogeant la base directement (sans passer par l'interface).
async function testerSecuriteProprio(liste, ul) {
  ul.innerHTML = ''
  function afficher(texte) {
    const li = document.createElement('li')
    li.textContent = texte
    ul.appendChild(li)
  }

  const { data: cadeaux } = await supabase.from('cadeaux').select('id').eq('liste_id', liste.id)
  const ids = (cadeaux || []).map((c) => c.id)
  if (ids.length === 0) {
    afficher("Ajoute d'abord des cadeaux, puis fais-en cocher un et écrire un message par un(e) invité(e).")
    return
  }

  // Il ne doit voir AUCUN cochage et AUCUN message
  for (const table of ['cochages', 'messages']) {
    const { data, error } = await supabase.from(table).select('id').in('cadeau_id', ids)
    if (error) afficher('✅ Lecture des ' + table + ' : bloquée (' + error.message + ')')
    else if (data.length === 0) afficher('✅ Lecture des ' + table + ' : 0 visible, le secret est gardé')
    else afficher('❌ PROBLÈME : le propriétaire voit ' + data.length + ' ligne(s) dans ' + table + ' !')
  }

  // Il ne doit pas pouvoir écrire dans la discussion de sa propre liste
  const essai = await supabase
    .from('messages')
    .insert({ cadeau_id: ids[0], contenu: 'Le proprio essaie de parler' })
    .select()
  afficher(essai.error ? '✅ Écrire dans la discussion : bloqué' : '❌ PROBLÈME : le propriétaire peut écrire dans la discussion !')
}

// Affiche les cadeaux d'une liste
async function chargerCadeaux(listeId, estProprio, userId) {
  const { data, error } = await supabase
    .from('cadeaux')
    .select('id, nom, lien')
    .eq('liste_id', listeId)
    .order('created_at')

  // Les invités chargent aussi les cochages. Le propriétaire ne les demande
  // même pas (et de toute façon, la base de données refuserait de les lui donner).
  const cochages = {} // cadeau_id → { user_id, nom }
  if (!estProprio && data && data.length > 0) {
    const { data: lignes } = await supabase
      .from('cochages')
      .select('cadeau_id, user_id, profils(nom)')
      .in('cadeau_id', data.map((c) => c.id))
    for (const ligne of lignes || []) {
      cochages[ligne.cadeau_id] = { user_id: ligne.user_id, nom: ligne.profils?.nom }
    }
  }

  // Pareil pour les messages de discussion (étape 3) : invités seulement
  const messages = {} // cadeau_id → liste de messages, du plus ancien au plus récent
  if (!estProprio && data && data.length > 0) {
    const { data: lignes } = await supabase
      .from('messages')
      .select('id, cadeau_id, user_id, contenu, created_at, profils(nom)')
      .in('cadeau_id', data.map((c) => c.id))
      .order('created_at')
    for (const m of lignes || []) {
      if (!messages[m.cadeau_id]) messages[m.cadeau_id] = []
      messages[m.cadeau_id].push(m)
    }
  }

  const ul = document.querySelector('#cadeaux')
  if (!ul) return
  ul.innerHTML = ''
  if (error) {
    ul.textContent = error.message
    return
  }

  for (const cadeau of data) {
    const li = document.createElement('li')
    li.append(cadeau.nom)

    // On n'affiche le lien que s'il commence par http:// ou https://
    if (cadeau.lien && /^https?:\/\//i.test(cadeau.lien)) {
      const a = document.createElement('a')
      a.href = cadeau.lien
      a.textContent = ' (voir le lien)'
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      li.append(a)
    }

    // Seul le propriétaire peut supprimer un cadeau
    if (estProprio) {
      const supprimer = document.createElement('button')
      supprimer.textContent = 'Supprimer'
      supprimer.addEventListener('click', async () => {
        await supabase.from('cadeaux').delete().eq('id', cadeau.id)
        chargerCadeaux(listeId, estProprio, userId)
      })
      li.append(' ', supprimer)
    }

    // Les invités voient qui offre quoi, et peuvent cocher / décocher
    if (!estProprio) {
      const coche = cochages[cadeau.id]
      const statut = document.createElement('span')
      const bouton = document.createElement('button')

      if (!coche) {
        // Personne ne l'offre encore
        bouton.textContent = "Je l'offre"
        bouton.addEventListener('click', async () => {
          const { error } = await supabase.from('cochages').insert({ cadeau_id: cadeau.id })
          if (error) {
            // Code 23505 = « déjà pris » (quelqu'un a coché juste avant nous)
            alert(error.code === '23505' ? "Oups, quelqu'un vient de le cocher !" : error.message)
          }
          chargerCadeaux(listeId, estProprio, userId)
        })
        li.append(' ', bouton)
      } else if (coche.user_id === userId) {
        // C'est moi qui l'offre
        statut.textContent = " ✓ C'est toi qui l'offres "
        bouton.textContent = 'Annuler'
        bouton.addEventListener('click', async () => {
          await supabase.from('cochages').delete().eq('cadeau_id', cadeau.id)
          chargerCadeaux(listeId, estProprio, userId)
        })
        li.append(statut, bouton)
      } else {
        // Quelqu'un d'autre l'offre
        statut.textContent = ' ✓ Offert par ' + (coche.nom || 'un(e) invité(e)')
        li.append(statut)
      }

      // Bouton pour ouvrir / fermer la discussion de ce cadeau
      const messagesDuCadeau = messages[cadeau.id] || []
      const btnDiscussion = document.createElement('button')
      btnDiscussion.textContent = '💬 Discussion (' + messagesDuCadeau.length + ')'
      btnDiscussion.addEventListener('click', () => {
        if (discussionsOuvertes.has(cadeau.id)) discussionsOuvertes.delete(cadeau.id)
        else discussionsOuvertes.add(cadeau.id)
        chargerCadeaux(listeId, estProprio, userId)
      })
      li.append(' ', btnDiscussion)

      if (discussionsOuvertes.has(cadeau.id)) {
        li.append(creerDiscussion(cadeau.id, messagesDuCadeau, userId,() => chargerCadeaux(listeId, estProprio, userId)))
      }
    }

    ul.appendChild(li)
  }
}

// Fabrique le bloc « discussion » d'un cadeau : les messages + un champ pour écrire.
// « recharger » est la fonction à appeler pour rafraîchir l'écran après un envoi.
function creerDiscussion(cadeauId, liste, userId, recharger) {
  const bloc = document.createElement('div')
  bloc.className = 'discussion'

  if (liste.length === 0) {
    const vide = document.createElement('p')
    vide.textContent = 'Aucun message. Lance la discussion !'
    bloc.append(vide)
  }

  for (const m of liste) {
    const p = document.createElement('p')
    const date = new Date(m.created_at).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' })
    // textContent (et pas innerHTML) : un message ne peut pas injecter de code dans la page
    p.textContent = (m.profils?.nom || 'Invité(e)') + ' (' + date + ') : ' + m.contenu

    // On peut supprimer ses propres messages
    if (m.user_id === userId) {
      const suppr = document.createElement('button')
      suppr.textContent = '×'
      suppr.title = 'Supprimer mon message'
      suppr.addEventListener('click', async () => {
        await supabase.from('messages').delete().eq('id', m.id)
        recharger()
      })
      p.append(' ', suppr)
    }
    bloc.append(p)
  }

  const champ = document.createElement('input')
  champ.placeholder = 'Écrire un message aux autres invités…'
  champ.maxLength = 1000
  const envoyer = document.createElement('button')
  envoyer.textContent = 'Envoyer'

  async function envoyerMessage() {
    const contenu = champ.value.trim()
    if (!contenu) return
    envoyer.disabled = true
    const { error } = await supabase.from('messages').insert({ cadeau_id: cadeauId, contenu })
    if (error) {
      alert(error.message)
      envoyer.disabled = false
    } else {
      recharger()
    }
  }
  envoyer.addEventListener('click', envoyerMessage)
  champ.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') envoyerMessage()
  })

  bloc.append(champ, envoyer)
  return bloc
}

// Affiche les personnes invitées sur la liste
async function chargerInvites(liste, estProprio) {
  const { data, error } = await supabase
    .from('membres')
    .select('user_id, profils(nom, courriel)')
    .eq('liste_id', liste.id)

  const ul = document.querySelector('#invites')
  if (!ul) return
  ul.innerHTML = ''
  if (error) {
    ul.textContent = error.message
    return
  }
  if (data.length === 0) {
    ul.textContent = "Personne pour l'instant."
    return
  }

  for (const membre of data) {
    const li = document.createElement('li')
    const p = membre.profils
    li.textContent = p ? p.nom + ' (' + p.courriel + ')' : 'Invité(e)'

    // Le propriétaire peut retirer une personne de la liste
    if (estProprio) {
      const retirer = document.createElement('button')
      retirer.textContent = 'Retirer'
      retirer.addEventListener('click', async () => {
        await supabase
          .from('membres')
          .delete()
          .eq('liste_id', liste.id)
          .eq('user_id', membre.user_id)
        chargerInvites(liste, estProprio)
      })
      li.append(' ', retirer)
    }

    ul.appendChild(li)
  }
}

// ---------- Au démarrage ----------
async function demarrer() {
  const { data } = await supabase.auth.getSession()
  if (data.session) afficherAccueil(data.session.user)
  else afficherConnexion()
}

demarrer()

// ---------- PWA : on installe le service worker (version en ligne seulement) ----------
// Pas pendant « npm run dev », pour ne pas garder de vieilles copies en développement.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js')
}