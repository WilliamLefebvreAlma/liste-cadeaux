import './style.css'
import { supabase } from './supabaseClient.js'
import { emojiPourCadeau, nomAffiche, estCadeauInfini, messageInfini } from './emojis.js'

const app = document.querySelector('#app')

// Les discussions (étape 3) qui sont ouvertes à l'écran, pour les garder
// ouvertes quand on recharge la liste des cadeaux
const discussionsOuvertes = new Set()

// Les sections de prix, calculées automatiquement à partir du prix de chaque cadeau.
// Un cadeau va dans la PREMIÈRE section dont il ne dépasse pas le maximum.
// (Pour changer les sections, il suffit de modifier cette liste.)
const CATEGORIES_PRIX = [
  { max: 25, nom: '25 $ et moins' },
  { max: 50, nom: '50 $ et moins' },
  { max: 75, nom: '75 $ et moins' },
  { max: 100, nom: '100 $ et moins' },
  { max: Infinity, nom: 'Plus de 100 $' },
]

// Dans quelle section va ce prix ? (renvoie sa position dans CATEGORIES_PRIX)
// Les anciens cadeaux sans prix vont dans une section « Prix non précisé », à la fin.
function rangCategorie(prix) {
  if (prix === null || prix === undefined) return CATEGORIES_PRIX.length
  return CATEGORIES_PRIX.findIndex((c) => Number(prix) <= c.max)
}

// 24.9 → « 24,90 $ »
function formaterPrix(prix) {
  return Number(prix).toLocaleString('fr-CA', { style: 'currency', currency: 'CAD' })
}

// ---------- Messages d'erreur clairs, en français ----------
// Supabase renvoie des messages techniques en anglais (« Invalid login credentials »…).
// Cette fonction les traduit en phrases compréhensibles.
// « quoi » décrit l'action ratée, ex. « de charger les cadeaux ».
// Renvoie { texte, connu } : « connu » est faux quand on ne reconnaît pas l'erreur.
function traduireErreur(error, quoi) {
  const msg = (error && error.message) || ''

  // Les erreurs lancées par NOS fonctions SQL (« raise exception ») sont déjà en français
  if (error && error.code === 'P0001') return { texte: msg, connu: true }

  const traductions = [
    [/Failed to fetch|NetworkError|Load failed/i, 'Pas de connexion Internet. Vérifie ta connexion et réessaie.'],
    [/Invalid login credentials/i, 'Courriel ou mot de passe incorrect.'],
    [/already registered|already been registered|already exists/i, 'Un compte existe déjà avec ce courriel. Essaie plutôt de te connecter.'],
    [/Email not confirmed/i, "Ton courriel n'est pas encore confirmé. Clique sur le lien que tu as reçu par courriel."],
    [/Password should be at least/i, 'Le mot de passe doit contenir au moins 6 caractères.'],
    [/valid email|invalid format|validate email/i, 'Cette adresse courriel ne semble pas valide.'],
    [/rate limit|too many/i, 'Trop de tentatives. Attends quelques minutes, puis réessaie.'],
    [/row-level security|permission denied/i, "Tu n'as pas la permission de faire ça."],
    [/JWT expired|refresh token/i, 'Ta session a expiré. Déconnecte-toi, puis reconnecte-toi.'],
  ]
  for (const [motif, texte] of traductions) {
    if (motif.test(msg)) return { texte, connu: true }
  }

  // Erreur inconnue : un message général
  return { texte: 'Oups, impossible ' + quoi + '. Réessaie dans un instant.', connu: false }
}

// Quand une règle de sécurité (RLS) refuse une modification, Supabase ne renvoie
// PAS d'erreur : il modifie simplement 0 ligne. On fabrique alors cette erreur-ci,
// pour que la personne sache que rien n'a été enregistré.
const REFUS_SILENCIEUX = {
  message: 'Aucune ligne modifiée : la base de données a refusé (règle de sécurité manquante ?)',
}

// Affiche une erreur dans un élément de la page.
// Si l'erreur est inconnue, on ajoute le message technique en petit en dessous :
// ça aide à trouver la cause (tu pourras me le copier).
function afficherErreur(element, error, quoi) {
  if (!element) return
  const { texte, connu } = traduireErreur(error, quoi)
  element.classList.remove('info') // une erreur s'affiche en rouge, pas en vert
  element.textContent = texte
  if (!connu && error && error.message) {
    const detail = document.createElement('small')
    detail.className = 'detail-technique'
    detail.textContent = 'Détail technique : ' + error.message
    element.append(detail)
  }
}

// ---------- Petite bulle de message (en bas de l'écran, disparaît toute seule) ----------
function afficherBulle(texte) {
  document.querySelector('.bulle')?.remove() // une seule bulle à la fois
  const bulle = document.createElement('div')
  bulle.className = 'bulle'
  bulle.setAttribute('role', 'status') // lu à voix haute par les lecteurs d'écran
  bulle.textContent = texte
  document.body.append(bulle)
  setTimeout(() => bulle.classList.add('bulle-sortie'), 2600) // commence à disparaître
  setTimeout(() => bulle.remove(), 3000)
}

// ---------- Pop-up « Ajouter / Modifier un cadeau » ----------
// La même pop-up sert aux deux : si cadeauEnModification est vide, on ajoute ;
// sinon, on modifie ce cadeau-là.
let cadeauEnModification = null

function ouvrirPopupCadeau(cadeau) {
  cadeauEnModification = cadeau
  document.querySelector('#titre-popup-cadeau').textContent = cadeau ? 'Modifier le cadeau' : 'Ajouter un cadeau'
  document.querySelector('#btn-enregistrer-cadeau').textContent = cadeau ? 'Enregistrer' : 'Ajouter'
  document.querySelector('#nom-cadeau').value = cadeau ? cadeau.nom : ''
  document.querySelector('#apercu-emoji').textContent = emojiPourCadeau(cadeau ? cadeau.nom : '')
  // On affiche le prix avec une virgule, comme on l'écrit au Québec (24,99)
  document.querySelector('#prix-cadeau').value =
    cadeau && cadeau.prix !== null ? String(cadeau.prix).replace('.', ',') : ''
  document.querySelector('#lien-cadeau').value = cadeau && cadeau.lien ? cadeau.lien : ''
  document.querySelector('#description-cadeau').value = cadeau && cadeau.description ? cadeau.description : ''
  document.querySelector('#message-popup-cadeau').textContent = ''
  document.querySelector('#popup-cadeau').showModal()
  document.querySelector('#nom-cadeau').focus()
}

// ---------- Lien d'invitation (?rejoindre=CODE) ----------
// Quand quelqu'un ouvre un lien d'invitation, on garde le code de côté
// (dans le navigateur) jusqu'à ce que la personne soit connectée.
// On utilise localStorage : le code survit même si la personne doit d'abord
// créer son compte et confirmer son courriel.
function memoriserCodeDuLien() {
  const code = new URLSearchParams(location.search).get('rejoindre')
  if (!code) return
  try {
    localStorage.setItem('code-a-rejoindre', code)
  } catch (e) {}
  // On enlève « ?rejoindre=… » de la barre d'adresse, pour faire propre
  history.replaceState(null, '', location.pathname)
}

function lireCodeEnAttente() {
  try {
    return localStorage.getItem('code-a-rejoindre')
  } catch (e) {
    return null
  }
}

function oublierCodeEnAttente() {
  try {
    localStorage.removeItem('code-a-rejoindre')
  } catch (e) {}
}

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

  // Arrivé(e) par un lien d'invitation, mais pas encore connecté(e) ?
  if (lireCodeEnAttente()) {
    message.textContent = '🎁 On t\'a invité(e) à une liste ! Connecte-toi ou crée un compte pour la rejoindre.'
    message.className = 'info'
  }

  document.querySelector('#btn-inscription').addEventListener('click', async () => {
    const email = document.querySelector('#courriel').value
    const password = document.querySelector('#mdp').value
    const { error } = await supabase.auth.signUp({ email, password })
    if (error) afficherErreur(message, error, 'de créer le compte')
    else demarrer()
  })

  async function seConnecter() {
    const email = document.querySelector('#courriel').value
    const password = document.querySelector('#mdp').value
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) afficherErreur(message, error, 'de te connecter')
    else demarrer()
  }
  document.querySelector('#btn-connexion').addEventListener('click', seConnecter)

  // La touche Entrée dans le champ courriel OU mot de passe = « Se connecter »
  for (const id of ['#courriel', '#mdp']) {
    document.querySelector(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') seConnecter()
    })
  }
}

// ---------- Écran 2 : accueil ----------
function afficherAccueil(user) {
  app.innerHTML = `
    <h1>Mes listes de cadeaux</h1>

    <!-- Profil : mon nom, mon courriel, et un crayon pour modifier le nom -->
    <div id="profil">
      <span id="profil-nom"></span>
      <button id="btn-modifier-nom" class="btn-discret" title="Modifier mon nom" aria-label="Modifier mon nom">✏️</button>
      <span id="profil-courriel"></span>
    </div>

    <dialog id="popup-nom">
      <h2>Mon nom</h2>
      <p>C'est le nom que les autres verront sur les listes et dans les discussions.</p>
      <label for="champ-nom">Nom</label>
      <input id="champ-nom" maxlength="50" autocomplete="name" />
      <p id="message-nom"></p>
      <div class="popup-boutons">
        <button id="btn-fermer-nom" class="btn-discret">Annuler</button>
        <button id="btn-enregistrer-nom" class="btn-principal">Enregistrer</button>
      </div>
    </dialog>

    <!-- La petite boîte d'invitations reçues par courriel -->
    <section class="boite">
      <h2>📬 Mes invitations <span id="compteur-invitations" class="pastille"></span></h2>
      <ul id="boite-invitations"></ul>
    </section>

    <!-- Section 1 : les listes que J'AI créées -->
    <section class="section section-mes-listes">
      <div class="entete-section">
        <h2>🎁 Mes listes</h2>
        <button id="btn-ouvrir-creer" class="btn-discret" title="Créer une nouvelle liste">+ Nouvelle liste</button>
      </div>
      <ul id="mes-listes"></ul>
      <p id="message"></p>
    </section>

    <!-- Section 2 : les listes des AUTRES, où je suis invité(e) -->
    <section class="section section-invitees">
      <div class="entete-section">
        <h2>🎄 Listes où je suis invité(e)</h2>
        <button id="btn-ouvrir-rejoindre" class="btn-discret" title="Rejoindre une liste avec un code">+ Rejoindre</button>
      </div>
      <ul id="listes-invitees"></ul>
    </section>

    <button id="btn-deconnexion">Se déconnecter</button>

    <!-- La pop-up (fenêtre par-dessus la page) pour entrer un code d'invitation.
         <dialog> est un élément HTML fait exprès pour ça : il est caché tant
         qu'on ne l'ouvre pas avec showModal(). -->
    <dialog id="popup-creer">
      <h2>Nouvelle liste</h2>
      <label for="titre-liste">Nom de la liste</label>
      <input id="titre-liste" placeholder="ex. Noël 2026" maxlength="100" autocomplete="off" />
      <p id="message-creer"></p>
      <div class="popup-boutons">
        <button id="btn-fermer-creer" class="btn-discret">Annuler</button>
        <button id="btn-creer-liste" class="btn-principal">Créer la liste</button>
      </div>
    </dialog>

    <dialog id="popup-rejoindre">
      <h2>Rejoindre une liste</h2>
      <p>Entre le code d'invitation que t'a envoyé la personne qui a créé la liste.</p>
      <input id="code-invitation" placeholder="Code d'invitation" autocomplete="off" />
      <p id="message-popup"></p>
      <div class="popup-boutons">
        <button id="btn-fermer-popup" class="btn-discret">Annuler</button>
        <button id="btn-rejoindre" class="btn-principal">Rejoindre</button>
      </div>
    </dialog>
  `
  const message = document.querySelector('#message')

  // ----- Profil -----
  const popupNom = document.querySelector('#popup-nom')
  const champNom = document.querySelector('#champ-nom')
  const messageNom = document.querySelector('#message-nom')
  let monNom = ''

  // Affiche « 👤 Marie · marie@exemple.com ✏️ »
  function afficherProfil() {
    document.querySelector('#profil-nom').textContent = '👤 ' + (monNom || 'Sans nom')
    document.querySelector('#profil-courriel').textContent = user.email
  }
  afficherProfil()

  // On va chercher mon nom dans la table profils
  supabase
    .from('profils')
    .select('nom')
    .eq('id', user.id)
    .single()
    .then(({ data }) => {
      monNom = (data && data.nom) || ''
      afficherProfil()
    })

  // Le crayon ouvre la pop-up, avec le nom actuel déjà sélectionné
  document.querySelector('#btn-modifier-nom').addEventListener('click', () => {
    champNom.value = monNom
    messageNom.textContent = ''
    popupNom.showModal()
    champNom.select()
  })
  document.querySelector('#btn-fermer-nom').addEventListener('click', () => popupNom.close())
  popupNom.addEventListener('click', (e) => {
    if (e.target === popupNom) popupNom.close()
  })

  async function enregistrerNom() {
    const nom = champNom.value.trim()
    if (!nom) {
      messageNom.textContent = 'Ton nom ne peut pas être vide.'
      return
    }
    // .select() : la base renvoie la ligne modifiée. Si elle ne renvoie RIEN,
    // c'est qu'une règle de sécurité a refusé la modification (sans erreur !).
    const { data, error } = await supabase.from('profils').update({ nom }).eq('id', user.id).select()
    if (error || data.length === 0) {
      afficherErreur(messageNom, error || REFUS_SILENCIEUX, 'de modifier ton nom')
    } else {
      monNom = nom
      afficherProfil()
      popupNom.close()
    }
  }
  document.querySelector('#btn-enregistrer-nom').addEventListener('click', enregistrerNom)
  champNom.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') enregistrerNom()
  })

  chargerListes(user)
  chargerBoiteInvitations(user)

  // ----- La pop-up « Nouvelle liste » -----
  const popupCreer = document.querySelector('#popup-creer')
  const champTitre = document.querySelector('#titre-liste')
  const messageCreer = document.querySelector('#message-creer')

  // Ouvrir la pop-up
  document.querySelector('#btn-ouvrir-creer').addEventListener('click', () => {
    champTitre.value = ''
    messageCreer.textContent = ''
    popupCreer.showModal()
    champTitre.focus()
  })

  // Fermer : bouton Annuler, ou clic sur le fond sombre autour
  document.querySelector('#btn-fermer-creer').addEventListener('click', () => popupCreer.close())
  popupCreer.addEventListener('click', (e) => {
    if (e.target === popupCreer) popupCreer.close()
  })

  // Créer la liste (avec le bouton OU la touche Entrée)
  async function creerListe() {
    const titre = champTitre.value.trim()
    if (!titre) {
      messageCreer.textContent = 'Donne un nom à ta liste.'
      return
    }
    const { error } = await supabase.from('listes').insert({ titre })
    if (error) {
      afficherErreur(messageCreer, error, 'de créer la liste')
    } else {
      popupCreer.close()
      message.textContent = ''
      chargerListes(user)
    }
  }
  document.querySelector('#btn-creer-liste').addEventListener('click', creerListe)
  champTitre.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') creerListe()
  })

  // ----- La pop-up « Rejoindre une liste » -----
  const popup = document.querySelector('#popup-rejoindre')
  const champCode = document.querySelector('#code-invitation')
  const messagePopup = document.querySelector('#message-popup')

  // Ouvrir la pop-up
  document.querySelector('#btn-ouvrir-rejoindre').addEventListener('click', () => {
    champCode.value = ''
    messagePopup.textContent = ''
    popup.showModal()
    champCode.focus()
  })

  // Fermer la pop-up : bouton Annuler, ou clic sur le fond sombre autour
  document.querySelector('#btn-fermer-popup').addEventListener('click', () => popup.close())
  popup.addEventListener('click', (e) => {
    if (e.target === popup) popup.close()
  })

  // Rejoindre avec le code (avec le bouton OU la touche Entrée)
  async function rejoindreListe() {
    const code = champCode.value.trim()
    if (!code) return
    const { error } = await supabase.rpc('rejoindre_liste', { p_code: code })
    if (error) {
      afficherErreur(messagePopup, error, 'de rejoindre la liste')
    } else {
      popup.close()
      chargerListes(user)
    }
  }
  document.querySelector('#btn-rejoindre').addEventListener('click', rejoindreListe)
  champCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') rejoindreListe()
  })

  // Arrivé(e) par un lien d'invitation ? On ouvre la pop-up avec le code déjà rempli.
  // La personne n'a plus qu'à toucher « Rejoindre ».
  const codeDuLien = lireCodeEnAttente()
  if (codeDuLien) {
    oublierCodeEnAttente()
    champCode.value = codeDuLien
    messagePopup.textContent = ''
    popup.showModal()
  }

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
    afficherErreur(mesListes, error, 'de charger tes listes')
    return
  }

  // Pour les listes où je suis invité(e), on va chercher le nom de leur propriétaire
  const idsProprios = [...new Set(data.filter((l) => l.proprietaire_id !== user.id).map((l) => l.proprietaire_id))]
  const nomsProprios = {} // id du propriétaire → son nom
  if (idsProprios.length > 0) {
    const { data: profils } = await supabase.from('profils').select('id, nom, courriel').in('id', idsProprios)
    for (const p of profils || []) nomsProprios[p.id] = p.nom || p.courriel
  }

  for (const liste of data) {
    const li = document.createElement('li')
    const bouton = document.createElement('button')
    const titre = document.createElement('span')
    titre.className = 'titre-liste'
    titre.textContent = liste.titre
    bouton.append(titre)
    bouton.addEventListener('click', () => afficherListe(liste, user))
    li.appendChild(bouton)

    if (liste.proprietaire_id === user.id) {
      mesListes.appendChild(li)
    } else {
      // Sous le titre : « Liste de Marie »
      const proprio = document.createElement('span')
      proprio.className = 'proprio-liste'
      proprio.textContent = 'Liste de ' + (nomsProprios[liste.proprietaire_id] || 'quelqu\'un')
      bouton.append(proprio)
      invitees.appendChild(li)
    }
  }

  // Petit message quand une section est vide
  if (mesListes.children.length === 0) {
    mesListes.innerHTML = '<li class="vide">Tu n\'as pas encore de liste. Touche « + Nouvelle liste » pour créer ta première !</li>'
  }
  if (invitees.children.length === 0) {
    invitees.innerHTML = '<li class="vide">Aucune pour l\'instant. Si on t\'a donné un code, touche « + Rejoindre ».</li>'
  }
}

// ---------- Écran 3 : le contenu d'une liste ----------
function afficherListe(liste, user) {
  const estProprio = liste.proprietaire_id === user.id

  app.innerHTML = `
    <div class="barre-liste">
      <button id="btn-retour">← Retour</button>
      <button id="btn-rafraichir" class="btn-discret" title="Voir les derniers changements">🔄 Rafraîchir</button>
    </div>
    <h1 id="titre"></h1>
    <div id="zone-renommer"></div>
    <p id="proprio"></p>
    <div id="zone-anonyme"></div>
    <p id="zone-code"></p>

    <!-- Deux colonnes : les cadeaux à gauche, les invités à droite
         (sur un téléphone, trop étroit, les invités passent en dessous) -->
    <div class="colonnes">
      <div class="col-cadeaux">
        <h2>Idées de cadeaux</h2>
        <ul id="cadeaux"></ul>
        <div id="zone-ajout"></div>
      </div>

      <aside class="col-invites">
        <h2>⭐ Personnes invitées</h2>
        <ul id="invites"></ul>
        <div id="zone-anonymat"></div>
        <div id="zone-inviter"></div>
      </aside>
    </div>
    <p id="message"></p>
    <div id="zone-supprimer"></div>
    <div id="zone-test"></div>

    <!-- Pop-up des messages anonymes (invité ↔ propriétaire) -->
    <dialog id="popup-anonyme">
      <h2 id="titre-anonyme">💌 Messages anonymes</h2>
      <div id="contenu-anonyme"></div>
      <div class="popup-boutons">
        <button id="btn-fermer-anonyme" class="btn-discret">Fermer</button>
      </div>
    </dialog>

    <!-- Pop-up pour renommer la liste (propriétaire seulement) -->
    <dialog id="popup-renommer">
      <h2>Renommer la liste</h2>
      <label for="nouveau-titre">Nouveau nom</label>
      <input id="nouveau-titre" maxlength="100" autocomplete="off" />
      <p id="message-renommer"></p>
      <div class="popup-boutons">
        <button id="btn-fermer-renommer" class="btn-discret">Annuler</button>
        <button id="btn-enregistrer-titre" class="btn-principal">Enregistrer</button>
      </div>
    </dialog>

    <!-- Pop-up pour ajouter ou modifier un cadeau (propriétaire seulement) -->
    <dialog id="popup-cadeau">
      <h2 id="titre-popup-cadeau">Ajouter un cadeau</h2>
      <label for="nom-cadeau">Idée de cadeau <span id="apercu-emoji"></span></label>
      <input id="nom-cadeau" placeholder="ex. Écharpe en laine" autocomplete="off" />
      <p class="aide">Astuce : écris <strong>&amp;&amp;</strong> devant un mot pour choisir l'emoji
        (ex. « Cadeau pour papa &amp;&amp;montre » ⌚). Ce mot ne sera pas affiché.
        Plusieurs mots : « &amp;&amp;jeu-vidéo ».</p>
      <label for="prix-cadeau">Prix ($)</label>
      <input id="prix-cadeau" placeholder="ex. 24,99" inputmode="decimal" autocomplete="off" />
      <label for="description-cadeau">Description (facultatif)</label>
      <textarea id="description-cadeau" rows="3" maxlength="500"
        placeholder="ex. Taille M, couleur bleu marine, pas de laine qui pique"></textarea>
      <label for="lien-cadeau">Lien (facultatif)</label>
      <input id="lien-cadeau" placeholder="https://…" inputmode="url" autocomplete="off" />
      <p id="message-popup-cadeau"></p>
      <div class="popup-boutons">
        <button id="btn-fermer-popup-cadeau" class="btn-discret">Annuler</button>
        <button id="btn-enregistrer-cadeau" class="btn-principal">Ajouter</button>
      </div>
    </dialog>
  `
  document.querySelector('#titre').textContent = liste.titre
  document.querySelector('#btn-retour').addEventListener('click', demarrer)

  // 🔄 Rafraîchir : on recharge la liste depuis la base de données, pour voir
  // ce que les autres ont changé pendant qu'on était dessus (cadeaux, cochages,
  // messages, invités, nouveau nom de la liste…).
  document.querySelector('#btn-rafraichir').addEventListener('click', async () => {
    const bouton = document.querySelector('#btn-rafraichir')
    bouton.disabled = true
    bouton.textContent = '🔄 Chargement…'
    const defilement = window.scrollY // pour revenir au même endroit dans la page

    const { data, error } = await supabase
      .from('listes')
      .select('id, titre, proprietaire_id, code_invitation')
      .eq('id', liste.id)
      .maybeSingle()

    if (error) {
      alert(traduireErreur(error, 'de rafraîchir la liste').texte)
      bouton.disabled = false
      bouton.textContent = '🔄 Rafraîchir'
      return
    }
    if (!data) {
      // La liste a été supprimée, ou on nous en a retiré(e) entre-temps
      alert("Cette liste n'existe plus, ou tu n'en fais plus partie.")
      demarrer()
      return
    }

    afficherListe(data, user) // on redessine tout l'écran avec les données fraîches
    setTimeout(() => window.scrollTo(0, defilement), 400) // le temps que les cadeaux s'affichent
  })

  // Qui est le propriétaire de la liste ?
  supabase
    .from('profils')
    .select('nom, courriel')
    .eq('id', liste.proprietaire_id)
    .single()
    .then(({ data }) => {
      const zone = document.querySelector('#proprio')
      // Seulement le nom (le courriel reste privé). Pas de nom ? On affiche le courriel.
      if (data && zone) zone.textContent = 'Liste de : ' + (data.nom || data.courriel)
    })

  // Seul le propriétaire voit le code et peut ajouter des cadeaux
  if (estProprio) {
    // Le code d'invitation + un bouton pour copier un lien qui permet de rejoindre
    const zoneCode = document.querySelector('#zone-code')
    zoneCode.textContent = "Code d'invitation à partager : " + liste.code_invitation

    const btnLien = document.createElement('button')
    btnLien.textContent = "🔗 Copier le lien d'invitation"
    btnLien.className = 'btn-offrir'
    btnLien.addEventListener('click', async () => {
      // Le lien = l'adresse du site + ?rejoindre=CODE
      const lien = location.origin + '/?rejoindre=' + encodeURIComponent(liste.code_invitation)
      try {
        await navigator.clipboard.writeText(lien)
        btnLien.textContent = '✓ Lien copié ! Colle-le dans un message'
        setTimeout(() => (btnLien.textContent = "🔗 Copier le lien d'invitation"), 3000)
      } catch (e) {
        // Si le navigateur refuse de copier, on affiche le lien pour le copier à la main
        prompt('Copie ce lien et envoie-le à tes proches :', lien)
      }
    })
    zoneCode.append(document.createElement('br'), btnLien)

    // ----- Renommer la liste -----
    const popupTitre = document.querySelector('#popup-renommer')
    const champTitre = document.querySelector('#nouveau-titre')
    const messageTitre = document.querySelector('#message-renommer')

    const btnRenommer = document.createElement('button')
    btnRenommer.textContent = '✏️ Renommer la liste'
    btnRenommer.className = 'btn-discret'
    btnRenommer.addEventListener('click', () => {
      champTitre.value = liste.titre
      messageTitre.textContent = ''
      popupTitre.showModal()
      champTitre.select() // le nom actuel est sélectionné : on peut taper directement par-dessus
    })
    document.querySelector('#zone-renommer').append(btnRenommer)

    document.querySelector('#btn-fermer-renommer').addEventListener('click', () => popupTitre.close())
    popupTitre.addEventListener('click', (e) => {
      if (e.target === popupTitre) popupTitre.close()
    })

    async function enregistrerTitre() {
      const titre = champTitre.value.trim()
      if (!titre) {
        messageTitre.textContent = 'Le nom ne peut pas être vide.'
        return
      }
      const { data, error } = await supabase.from('listes').update({ titre }).eq('id', liste.id).select()
      if (error || data.length === 0) {
        afficherErreur(messageTitre, error || REFUS_SILENCIEUX, 'de renommer la liste')
      } else {
        liste.titre = titre // on garde le nouveau nom (utilisé par « Supprimer cette liste »)
        document.querySelector('#titre').textContent = titre
        popupTitre.close()
      }
    }
    document.querySelector('#btn-enregistrer-titre').addEventListener('click', enregistrerTitre)
    champTitre.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') enregistrerTitre()
    })

    // Le bouton qui ouvre la pop-up d'ajout
    document.querySelector('#zone-ajout').innerHTML = `
      <button id="btn-ajouter">+ Ajouter un cadeau</button>
    `
    document.querySelector('#btn-ajouter').addEventListener('click', () => ouvrirPopupCadeau(null))

    const popup = document.querySelector('#popup-cadeau')
    const messagePopup = document.querySelector('#message-popup-cadeau')

    // Fermer : bouton Annuler, ou clic sur le fond sombre autour
    document.querySelector('#btn-fermer-popup-cadeau').addEventListener('click', () => popup.close())
    popup.addEventListener('click', (e) => {
      if (e.target === popup) popup.close()
    })

    // Enregistrer (ajout OU modification)
    async function enregistrerCadeau() {
      const nom = document.querySelector('#nom-cadeau').value.trim()
      const lien = document.querySelector('#lien-cadeau').value.trim()
      // On accepte « 24,99 » comme « 24.99 », et on enlève un éventuel « $ »
      const texte = document.querySelector('#prix-cadeau').value.replace(',', '.').replace('$', '').trim()
      const prix = Number(texte)

      if (!nom) {
        messagePopup.textContent = "Écris l'idée de cadeau."
        return
      }
      if (texte === '' || !Number.isFinite(prix) || prix < 0) {
        messagePopup.textContent = 'Entre un prix valide (ex. 24,99).'
        return
      }

      const description = document.querySelector('#description-cadeau').value.trim()
      const valeurs = {
        nom,
        lien: lien || null,
        prix: Math.round(prix * 100) / 100,
        description: description || null,
      }
      const { data, error } = cadeauEnModification
        ? await supabase.from('cadeaux').update(valeurs).eq('id', cadeauEnModification.id).select()
        : await supabase.from('cadeaux').insert({ liste_id: liste.id, ...valeurs }).select()

      if (error || data.length === 0) {
        afficherErreur(messagePopup, error || REFUS_SILENCIEUX, "d'enregistrer le cadeau")
      } else {
        popup.close()
        chargerCadeaux(liste.id, estProprio, user.id)
      }
    }
    // Aperçu de l'emoji pendant qu'on tape le nom du cadeau
    const champNomCadeau = document.querySelector('#nom-cadeau')
    champNomCadeau.addEventListener('input', () => {
      document.querySelector('#apercu-emoji').textContent = emojiPourCadeau(champNomCadeau.value)
    })

    document.querySelector('#btn-enregistrer-cadeau').addEventListener('click', enregistrerCadeau)
    // La touche Entrée dans un champ d'une ligne enregistre aussi
    // (pas dans la description : là, Entrée sert à aller à la ligne)
    for (const champ of popup.querySelectorAll('input')) {
      champ.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') enregistrerCadeau()
      })
    }
  }

  chargerCadeaux(liste.id, estProprio, user.id)
  chargerInvites(liste, estProprio)

  // ----- Messages anonymes (étape 13) -----
  const popupAnonyme = document.querySelector('#popup-anonyme')
  document.querySelector('#btn-fermer-anonyme').addEventListener('click', () => popupAnonyme.close())
  popupAnonyme.addEventListener('click', (e) => {
    if (e.target === popupAnonyme) popupAnonyme.close()
  })
  const btnAnonyme = document.createElement('button')
  btnAnonyme.className = 'btn-discret'
  if (estProprio) {
    btnAnonyme.textContent = '💌 Messages anonymes'
    btnAnonyme.addEventListener('click', () => ouvrirMessagesProprio(liste, btnAnonyme))
    // On affiche le nombre de conversations sur le bouton
    supabase.rpc('conversations_de_ma_liste', { p_liste_id: liste.id }).then(({ data }) => {
      const nb = new Set((data || []).map((m) => m.conversation_id)).size
      if (nb > 0) btnAnonyme.textContent = '💌 Messages anonymes (' + nb + ')'
    })
  } else {
    btnAnonyme.textContent = '💌 Écrire anonymement au propriétaire'
    btnAnonyme.addEventListener('click', () => ouvrirMessageInvite(liste))
  }
  document.querySelector('#zone-anonyme').append(btnAnonyme)

  // Seul le propriétaire peut inviter par courriel
  if (estProprio) {
    const zone = document.querySelector('#zone-inviter')
    zone.innerHTML = `
      <h3>Inviter par courriel</h3>
      <input id="courriel-invite" type="email" placeholder="courriel@exemple.com" autocomplete="off" />
      <button id="btn-inviter" class="btn-principal">Inviter</button>
      <p id="message-invite"></p>
      <ul id="invitations-attente"></ul>
    `
    const champ = document.querySelector('#courriel-invite')
    const messageInvite = document.querySelector('#message-invite')

    async function inviter() {
      // En minuscules : « Paul@Gmail.com » et « paul@gmail.com » sont la même adresse
      const courriel = champ.value.trim().toLowerCase()
      if (!courriel.includes('@')) {
        messageInvite.textContent = 'Entre une adresse courriel valide.'
        return
      }
      const { error } = await supabase.from('invitations').insert({ liste_id: liste.id, courriel })
      if (error) {
        // Code 23505 = cette personne est déjà invitée
        if (error.code === '23505') messageInvite.textContent = 'Cette personne est déjà invitée.'
        else afficherErreur(messageInvite, error, "d'ajouter l'invitation")
      } else {
        champ.value = ''
        messageInvite.textContent = '✓ Invitation ajoutée ! La personne la verra dans sa boîte en se connectant.'
        chargerInvitationsEnAttente(liste.id)
      }
    }
    document.querySelector('#btn-inviter').addEventListener('click', inviter)
    champ.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') inviter()
    })

    chargerInvitationsEnAttente(liste.id)
  }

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
      if (error) afficherErreur(document.querySelector('#message'), error, 'de supprimer la liste')
      else demarrer() // retour à l'accueil
    })
    document.querySelector('#zone-supprimer').append(bouton)
  } else {
    // Un(e) invité(e) peut quitter la liste
    const bouton = document.createElement('button')
    bouton.textContent = '🚪 Quitter cette liste'
    bouton.className = 'danger'
    bouton.addEventListener('click', async () => {
      const ok = confirm(
        'Quitter la liste « ' + liste.titre + ' » ?\n\n' +
        'Tes cochages sur cette liste seront annulés. ' +
        "Pour revenir, il te faudra de nouveau le code d'invitation."
      )
      if (!ok) return

      const { error } = await supabase.rpc('quitter_liste', { p_liste_id: liste.id })
      if (error) afficherErreur(document.querySelector('#message'), error, 'de quitter la liste')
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
    .select('id, nom, lien, prix, description')
    .eq('liste_id', listeId)
    .order('created_at')

  // Les invités chargent aussi les cochages. Le propriétaire ne les demande
  // même pas (et de toute façon, la base de données refuserait de les lui donner).
  // (Étape 13 : on passe par une fonction SQL qui renvoie les noms déjà masqués
  //  pour les invités anonymes, et « est_moi » pour savoir si c'est moi.)
  const cochages = {} // cadeau_id → { est_moi, nom }
  if (!estProprio && data && data.length > 0) {
    const { data: lignes } = await supabase.rpc('cochages_de_liste', { p_liste_id: listeId })
    for (const ligne of lignes || []) {
      cochages[ligne.cadeau_id] = { est_moi: ligne.est_moi, nom: ligne.nom }
    }
  }

  // Pareil pour les messages de discussion (étape 3) : invités seulement
  const messages = {} // cadeau_id → liste de messages, du plus ancien au plus récent
  if (!estProprio && data && data.length > 0) {
    const { data: lignes } = await supabase.rpc('messages_de_liste', { p_liste_id: listeId })
    for (const m of lignes || []) {
      if (!messages[m.cadeau_id]) messages[m.cadeau_id] = []
      messages[m.cadeau_id].push(m)
    }
  }

  const ul = document.querySelector('#cadeaux')
  if (!ul) return
  ul.innerHTML = ''
  if (error) {
    afficherErreur(ul, error, 'de charger les cadeaux')
    return
  }

  // On range les cadeaux par section de prix, puis du moins cher au plus cher
  data.sort((a, b) => rangCategorie(a.prix) - rangCategorie(b.prix) || (a.prix ?? 0) - (b.prix ?? 0))

  if (data.length === 0) {
    ul.innerHTML = '<li class="vide">Aucune idée de cadeau pour le moment.</li>'
  }

  let sectionCourante // pour savoir quand on change de section
  for (const cadeau of data) {
    // Nouvelle section de prix ? On affiche son titre.
    const rang = rangCategorie(cadeau.prix)
    if (rang !== sectionCourante) {
      sectionCourante = rang
      const titre = document.createElement('li')
      titre.className = 'tranche-titre'
      titre.textContent = rang < CATEGORIES_PRIX.length ? '💰 ' + CATEGORIES_PRIX[rang].nom : 'Prix non précisé'
      ul.appendChild(titre)
    }

    const li = document.createElement('li')
    const nom = document.createElement('span')
    nom.className = 'nom-cadeau'
    // L'emoji choisi automatiquement selon le nom (voir src/emojis.js), puis le nom
    const emoji = document.createElement('span')
    emoji.className = 'emoji-cadeau'
    emoji.textContent = emojiPourCadeau(cadeau.nom)
    const texteNom = document.createElement('span')
    texteNom.className = 'texte-nom-cadeau'
    texteNom.textContent = nomAffiche(cadeau.nom) // sans les « && » (voir src/emojis.js)
    nom.append(emoji, texteNom)
    // Le prix, à droite du nom
    if (cadeau.prix !== null) {
      const prix = document.createElement('span')
      prix.className = 'prix-cadeau'
      prix.textContent = formaterPrix(cadeau.prix)
      nom.append(prix)
    }
    li.append(nom)

    // La description, sous le nom (textContent : un texte ne peut pas injecter de code)
    if (cadeau.description) {
      const description = document.createElement('p')
      description.className = 'description-cadeau'
      description.textContent = cadeau.description
      li.append(description)
    }

    // On n'affiche le lien que s'il commence par http:// ou https://
    if (cadeau.lien && /^https?:\/\//i.test(cadeau.lien)) {
      const a = document.createElement('a')
      a.href = cadeau.lien
      a.textContent = ' (voir le lien)'
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      li.append(a)
    }

    // Seul le propriétaire peut modifier un cadeau (nom, prix, lien)
    if (estProprio) {
      const modifier = document.createElement('button')
      modifier.textContent = '✏️ Modifier'
      modifier.className = 'btn-discret'
      modifier.addEventListener('click', () => ouvrirPopupCadeau(cadeau))
      li.append(modifier)
    }

    // Seul le propriétaire peut supprimer un cadeau
    if (estProprio) {
      const supprimer = document.createElement('button')
      supprimer.textContent = 'Supprimer'
      supprimer.className = 'btn-discret'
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
        bouton.textContent = "🎁 Je l'offre"
        bouton.className = 'btn-offrir'
        bouton.addEventListener('click', async () => {
          // 🥚 Easter egg : un cadeau « &&infini » ne se coche jamais
          if (estCadeauInfini(cadeau.nom)) {
            afficherBulle(messageInfini(cadeau.nom)) // message perso après « : », sinon celui par défaut
            return
          }
          const { error } = await supabase.from('cochages').insert({ cadeau_id: cadeau.id })
          if (error) {
            // Code 23505 = « déjà pris » (quelqu'un a coché juste avant nous)
            alert(error.code === '23505' ? "Oups, quelqu'un vient de le cocher !" : traduireErreur(error, 'de cocher ce cadeau').texte)
          }
          chargerCadeaux(listeId, estProprio, userId)
        })
        li.append(' ', bouton)
      } else if (coche.est_moi) {
        // C'est moi qui l'offre
        statut.textContent = "✓ C'est toi qui l'offres"
        statut.className = 'statut'
        bouton.textContent = 'Annuler'
        bouton.className = 'btn-discret'
        bouton.addEventListener('click', async () => {
          await supabase.from('cochages').delete().eq('cadeau_id', cadeau.id)
          chargerCadeaux(listeId, estProprio, userId)
        })
        li.append(statut, bouton)
      } else {
        // Quelqu'un d'autre l'offre
        statut.textContent = '✓ Offert par ' + (coche.nom || 'un(e) invité(e)')
        statut.className = 'statut'
        li.append(statut)
      }

      // Bouton pour ouvrir / fermer la discussion de ce cadeau
      const messagesDuCadeau = messages[cadeau.id] || []
      const btnDiscussion = document.createElement('button')
      btnDiscussion.textContent = '💬 Discussion (' + messagesDuCadeau.length + ')'
      btnDiscussion.className = 'btn-discret'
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
    p.textContent = (m.nom || 'Invité(e)') + ' (' + date + ') : ' + m.contenu

    // On peut supprimer ses propres messages
    if (m.est_moi) {
      const suppr = document.createElement('button')
      suppr.textContent = '×'
      suppr.className = 'btn-discret'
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
  envoyer.className = 'btn-principal'

  async function envoyerMessage() {
    const contenu = champ.value.trim()
    if (!contenu) return
    envoyer.disabled = true
    const { error } = await supabase.from('messages').insert({ cadeau_id: cadeauId, contenu })
    if (error) {
      alert(traduireErreur(error, "d'envoyer le message").texte)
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

// ---------- Messages anonymes (étape 13) ----------

// Fabrique une bulle de message de conversation.
// « deMoi » : la bulle est à droite (mes messages) ou à gauche (ceux de l'autre)
function creerBulleConversation(texte, deMoi, auteur, date) {
  const bulle = document.createElement('div')
  bulle.className = 'msg-anonyme ' + (deMoi ? 'msg-moi' : 'msg-autre')
  const entete = document.createElement('small')
  entete.textContent =
    auteur + ' · ' + new Date(date).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' })
  const corps = document.createElement('div')
  corps.textContent = texte // textContent : un message ne peut pas injecter de code
  bulle.append(entete, corps)
  return bulle
}

// Fabrique un champ + un bouton « Envoyer » (Entrée envoie aussi).
// « envoyer » est la fonction appelée avec le texte ; elle renvoie une erreur ou rien.
function creerZoneEnvoi(placeholder, envoyer) {
  const zone = document.createElement('div')
  zone.className = 'zone-envoi'
  const champ = document.createElement('input')
  champ.placeholder = placeholder
  champ.maxLength = 1000
  const bouton = document.createElement('button')
  bouton.className = 'btn-principal'
  bouton.textContent = 'Envoyer'
  const message = document.createElement('p')
  message.className = 'message-envoi'

  async function action() {
    const texte = champ.value.trim()
    if (!texte) return
    bouton.disabled = true
    const error = await envoyer(texte)
    bouton.disabled = false
    if (error) afficherErreur(message, error, "d'envoyer le message")
  }
  bouton.addEventListener('click', action)
  champ.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') action()
  })
  zone.append(champ, bouton, message)
  return zone
}

// INVITÉ : ma conversation anonyme avec le propriétaire
async function ouvrirMessageInvite(liste) {
  const popup = document.querySelector('#popup-anonyme')
  const contenu = document.querySelector('#contenu-anonyme')
  document.querySelector('#titre-anonyme').textContent = '💌 Message anonyme'

  const { data, error } = await supabase.rpc('ma_conversation_anonyme', { p_liste_id: liste.id })
  contenu.innerHTML = ''
  const intro = document.createElement('p')
  intro.className = 'aide'
  intro.textContent =
    'Le propriétaire de la liste ne saura pas que c\'est toi. Il pourra te répondre ici.'
  contenu.append(intro)

  if (error) {
    const p = document.createElement('p')
    afficherErreur(p, error, 'de charger la conversation')
    contenu.append(p)
  } else {
    for (const m of data) {
      contenu.append(creerBulleConversation(m.contenu, !m.du_proprietaire, m.du_proprietaire ? 'Propriétaire' : 'Toi (anonyme)', m.created_at))
    }
  }

  contenu.append(
    creerZoneEnvoi('Écris ton message…', async (texte) => {
      const { error } = await supabase.rpc('envoyer_message_anonyme', { p_liste_id: liste.id, p_contenu: texte })
      if (!error) ouvrirMessageInvite(liste) // on recharge la conversation
      return error
    }),
  )
  if (!popup.open) popup.showModal()
  contenu.querySelector('input')?.focus()
}

// PROPRIÉTAIRE : toutes les conversations anonymes de ma liste
async function ouvrirMessagesProprio(liste, boutonCompteur) {
  const popup = document.querySelector('#popup-anonyme')
  const contenu = document.querySelector('#contenu-anonyme')
  document.querySelector('#titre-anonyme').textContent = '💌 Messages anonymes'

  const { data, error } = await supabase.rpc('conversations_de_ma_liste', { p_liste_id: liste.id })
  contenu.innerHTML = ''

  if (error) {
    const p = document.createElement('p')
    afficherErreur(p, error, 'de charger les messages')
    contenu.append(p)
  } else if (data.length === 0) {
    const p = document.createElement('p')
    p.className = 'aide'
    p.textContent = 'Aucun message pour le moment. Tes invités peuvent t\'écrire de façon anonyme.'
    contenu.append(p)
  } else {
    // On regroupe les messages par conversation (« Anonyme 1 », « Anonyme 2 »…)
    const conversations = new Map() // conversation_id → { numero, messages }
    for (const m of data) {
      if (!conversations.has(m.conversation_id)) {
        conversations.set(m.conversation_id, { numero: m.numero, messages: [] })
      }
      conversations.get(m.conversation_id).messages.push(m)
    }
    if (boutonCompteur) boutonCompteur.textContent = '💌 Messages anonymes (' + conversations.size + ')'

    for (const [conversationId, conv] of conversations) {
      const bloc = document.createElement('div')
      bloc.className = 'conversation-anonyme'
      const titre = document.createElement('h3')
      titre.textContent = '🎭 Anonyme ' + conv.numero
      bloc.append(titre)
      for (const m of conv.messages) {
        bloc.append(creerBulleConversation(m.contenu, m.du_proprietaire, m.du_proprietaire ? 'Toi' : 'Anonyme ' + conv.numero, m.created_at))
      }
      bloc.append(
        creerZoneEnvoi('Répondre à Anonyme ' + conv.numero + '…', async (texte) => {
          const { error } = await supabase.rpc('repondre_message_anonyme', { p_conversation_id: conversationId, p_contenu: texte })
          if (!error) ouvrirMessagesProprio(liste, boutonCompteur) // on recharge
          return error
        }),
      )
      contenu.append(bloc)
    }
  }
  if (!popup.open) popup.showModal()
}

// Propriétaire : les invitations envoyées mais pas encore acceptées
async function chargerInvitationsEnAttente(listeId) {
  const { data, error } = await supabase
    .from('invitations')
    .select('id, courriel')
    .eq('liste_id', listeId)
    .order('created_at')

  const ul = document.querySelector('#invitations-attente')
  if (!ul) return
  ul.innerHTML = ''
  if (error) {
    afficherErreur(ul, error, 'de charger les invitations en attente')
    return
  }

  for (const inv of data) {
    const li = document.createElement('li')
    li.textContent = '⏳ ' + inv.courriel + ' (en attente)'
    const annuler = document.createElement('button')
    annuler.textContent = 'Annuler'
    annuler.className = 'btn-discret'
    annuler.addEventListener('click', async () => {
      await supabase.from('invitations').delete().eq('id', inv.id)
      chargerInvitationsEnAttente(listeId)
    })
    li.append(' ', annuler)
    ul.appendChild(li)
  }
}

// Accueil : la boîte d'invitations de la personne connectée
async function chargerBoiteInvitations(user) {
  const { data, error } = await supabase.rpc('mes_invitations')

  const ul = document.querySelector('#boite-invitations')
  const compteur = document.querySelector('#compteur-invitations')
  if (!ul) return
  ul.innerHTML = ''
  if (error) {
    afficherErreur(ul, error, 'de charger tes invitations')
    return
  }

  compteur.textContent = data.length > 0 ? data.length : ''
  if (data.length === 0) {
    ul.innerHTML = '<li class="vide">Aucune invitation pour le moment.</li>'
    return
  }

  for (const inv of data) {
    const li = document.createElement('li')
    const texte = document.createElement('span')
    texte.className = 'texte-invitation'
    texte.textContent = (inv.invite_par_nom || "Quelqu'un") + ' t\'invite à la liste « ' + inv.titre + ' »'

    const accepter = document.createElement('button')
    accepter.textContent = 'Accepter'
    accepter.className = 'btn-offrir'
    accepter.addEventListener('click', async () => {
      const { error } = await supabase.rpc('accepter_invitation', { p_invitation_id: inv.id })
      if (error) alert(traduireErreur(error, "d'accepter l'invitation").texte)
      chargerBoiteInvitations(user)
      chargerListes(user) // la liste apparaît dans « Listes où je suis invité(e) »
    })

    const refuser = document.createElement('button')
    refuser.textContent = 'Refuser'
    refuser.className = 'btn-discret'
    refuser.addEventListener('click', async () => {
      await supabase.from('invitations').delete().eq('id', inv.id)
      chargerBoiteInvitations(user)
    })

    li.append(texte, accepter, refuser)
    ul.appendChild(li)
  }
}

// Invité(e) : la case « 🕶️ Rester anonyme auprès des autres invités »
function afficherInterrupteurAnonyme(liste, estAnonyme) {
  const zone = document.querySelector('#zone-anonymat')
  if (!zone) return
  zone.innerHTML = ''

  const etiquette = document.createElement('label')
  etiquette.className = 'interrupteur-anonyme'
  const caseACocher = document.createElement('input')
  caseACocher.type = 'checkbox'
  caseACocher.checked = estAnonyme
  const texte = document.createElement('span')
  texte.textContent = '🕶️ Rester anonyme'
  etiquette.append(caseACocher, texte)

  const aide = document.createElement('p')
  aide.className = 'aide-anonyme'
  aide.textContent = estAnonyme
    ? 'Les autres invités et le propriétaire de la liste te voient comme « Invité(e) anonyme ».'
    : 'Ton nom est visible par le propriétaire et les autres invités (liste des invités, cochages, discussions).'

  caseACocher.addEventListener('change', async () => {
    // Retirer son anonymat : on demande confirmation d'abord
    if (!caseACocher.checked) {
      const ok = confirm(
        'Retirer ton anonymat sur la liste « ' + liste.titre + ' » ?\n\n' +
        'Le propriétaire verra ton nom dans la liste des invités, et les autres invités ' +
        'le verront aussi dans « Offert par … » et dans les discussions (même pour tes anciens messages).'
      )
      if (!ok) {
        caseACocher.checked = true // on annule : la case reste cochée
        return
      }
    }

    caseACocher.disabled = true
    const { error } = await supabase.rpc('changer_anonymat', {
      p_liste_id: liste.id,
      p_anonyme: caseACocher.checked,
    })
    if (error) {
      caseACocher.checked = !caseACocher.checked // on remet comme avant
      afficherErreur(aide, error, 'de changer ton anonymat')
      caseACocher.disabled = false
      return
    }
    // On recharge les invités (et l'interrupteur avec le bon texte)
    chargerInvites(liste, false)
  })

  zone.append(etiquette, aide)
}

// Affiche les personnes invitées sur la liste
async function chargerInvites(liste, estProprio) {
  // Fonction SQL (étape 13) : les noms des invités anonymes sont déjà masqués
  // pour les autres invités. Le propriétaire, lui, voit les vrais noms.
  const { data, error } = await supabase.rpc('invites_de_liste', { p_liste_id: liste.id })

  const ul = document.querySelector('#invites')
  if (!ul) return
  ul.innerHTML = ''
  if (error) {
    afficherErreur(ul, error, 'de charger les invités')
    return
  }

  // L'interrupteur « rester anonyme », pour les invités seulement
  if (!estProprio) {
    const moi = data.find((m) => m.est_moi)
    afficherInterrupteurAnonyme(liste, moi ? moi.anonyme : false)
  }

  if (data.length === 0) {
    ul.textContent = "Personne pour l'instant."
    return
  }

  for (const membre of data) {
    const li = document.createElement('li')
    const nom = document.createElement('span')
    nom.textContent = membre.nom
    // Petites précisions : « (toi) », et 🕶️ quand la personne est anonyme
    if (membre.est_moi) nom.textContent += ' (toi)'
    if (membre.anonyme && membre.est_moi) {
      nom.textContent += ' 🕶️'
      nom.title = 'Tu es anonyme : les autres (et le propriétaire) ne voient pas ton nom'
    }
    li.append(nom)

    // Le propriétaire peut retirer une personne de la liste, même anonyme :
    // il utilise son « jeton » (un numéro secret qui ne révèle pas qui c'est).
    if (estProprio) {
      const retirer = document.createElement('button')
      retirer.textContent = 'Retirer'
      retirer.className = 'btn-discret'
      retirer.addEventListener('click', async () => {
        if (!confirm('Retirer « ' + membre.nom + ' » de la liste ?')) return
        const { error } = await supabase.rpc('retirer_membre', {
          p_liste_id: liste.id,
          p_jeton: membre.jeton,
        })
        if (error) alert(traduireErreur(error, 'de retirer cette personne').texte)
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

memoriserCodeDuLien() // à faire AVANT demarrer(), pour lire ?rejoindre=… dans l'adresse
demarrer()

// ---------- Thème clair / foncé ----------
// Le choix est mémorisé dans le navigateur (localStorage), pour la prochaine visite.
const btnTheme = document.querySelector('#btn-theme')

// Quel thème est affiché en ce moment ? (choisi par la personne, sinon celui de l'appareil)
function themeActuel() {
  const choisi = document.documentElement.dataset.theme
  if (choisi) return choisi
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

// Le bouton montre le thème vers lequel on va passer
function majBoutonTheme() {
  const fonce = themeActuel() === 'dark'
  btnTheme.textContent = fonce ? '☀️' : '🌙'
  btnTheme.title = fonce ? 'Passer au thème clair' : 'Passer au thème foncé'
}

btnTheme.addEventListener('click', () => {
  const nouveau = themeActuel() === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = nouveau
  try {
    localStorage.setItem('theme', nouveau)
  } catch (e) {
    // Navigation privée stricte : on ne peut pas mémoriser, ce n'est pas grave
  }
  majBoutonTheme()
})
majBoutonTheme()

// ---------- PWA : on installe le service worker (version en ligne seulement) ----------
// Pas pendant « npm run dev », pour ne pas garder de vieilles copies en développement.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js')
}