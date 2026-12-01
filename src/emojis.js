// =====================================================================
// Choisir automatiquement un emoji selon le nom du cadeau
// ---------------------------------------------------------------------
// Comment ça marche :
//  1. On met le nom en minuscules et on enlève les accents
//     (« Écharpe » → « echarpe »).
//  2. On parcourt la liste ci-dessous, DANS L'ORDRE, et on prend le premier
//     emoji dont un des mots-clés apparaît dans le nom.
//     → Les mots-clés précis doivent donc être AVANT les mots-clés généraux
//       (ex. « jeu video » avant « jeu », « livre » avant « recette »).
//  3. Rien trouvé ? On met 🎁.
//
// Pour ajouter un mot : écris-le en minuscules, SANS accents, au singulier
// (le pluriel en « s » ou « x » est reconnu tout seul).
// =====================================================================

const DICTIONNAIRE = [
  // --- Lecture ---
  ['📚', ['livre', 'roman', 'bd', 'bande dessinee', 'manga', 'encyclopedie']],

  // --- Cartes-cadeaux, sorties, expériences ---
  ['💳', ['carte cadeau', 'carte-cadeau', 'gift card']],
  ['🎟️', ['billet', 'spectacle', 'concert', 'cinema', 'theatre', 'abonnement']],
  ['💆', ['massage', 'spa', 'soin']],
  ['✈️', ['voyage', 'avion']],
  ['🍽️', ['restaurant', 'souper', 'diner', 'brunch']],

  // --- Jeux ---
  ['🎮', ['jeu video', 'console', 'nintendo', 'switch', 'playstation', 'ps5', 'xbox', 'manette']],
  ['🧩', ['casse-tete', 'casse tete', 'puzzle']],
  ['🎲', ['jeu de societe', 'jeu', 'cartes a jouer', 'domino']],
  ['🧱', ['lego', 'blocs']],
  ['🧸', ['peluche', 'toutou', 'ourson', 'nounours']],
  ['🪀', ['jouet', 'yoyo', 'toupie']],

  // --- Électronique ---
  ['🎧', ['casque', 'ecouteur', 'airpods']],
  ['🔊', ['haut-parleur', 'haut parleur', 'enceinte', 'speaker']],
  ['📱', ['telephone', 'iphone', 'cellulaire', 'cell']],
  ['💻', ['ordinateur', 'laptop', 'macbook', 'clavier', 'souris']],
  ['📲', ['tablette', 'ipad', 'liseuse', 'kobo', 'kindle']],
  ['⌚', ['montre']],
  ['📷', ['camera', 'appareil photo', 'polaroid']],
  ['🔋', ['chargeur', 'batterie', 'pile']],

  // --- Vêtements et accessoires ---
  ['🧣', ['echarpe', 'foulard', 'cache-cou']],
  ['🧤', ['gant', 'mitaine']],
  ['🧦', ['chaussette', 'bas']],
  ['🥾', ['botte']],
  ['👟', ['soulier', 'chaussure', 'espadrille', 'sneaker']],
  ['🩴', ['sandale', 'pantoufle', 'gougoune']],
  ['🧥', ['manteau', 'veste', 'parka', 'blouson']],
  ['👕', ['chandail', 't-shirt', 'tshirt', 'gilet', 'hoodie', 'coton ouate', 'pull']],
  ['👗', ['robe', 'jupe']],
  ['👖', ['pantalon', 'pentalon', 'jean', 'legging']],
  ['🩱', ['maillot', 'bikini']],
  ['🧢', ['casquette', 'tuque', 'chapeau', 'bonnet']],
  ['🕶️', ['lunette']],
  ['🎒', ['sac a dos']],
  ['👜', ['sac a main', 'sacoche', 'sac', 'portefeuille']],
  ['🧳', ['valise', 'bagage']],
  ['☂️', ['parapluie']],
  ['💍', ['bague', 'bijou', 'collier', 'bracelet', "boucle d'oreille", 'boucles d oreilles', 'pendentif']],

  // --- Beauté ---
  ['💄', ['maquillage', 'rouge a levre', 'mascara', 'vernis']],
  ['🌸', ['parfum']],
  ['🧴', ['creme', 'lotion', 'shampoing', 'savon', 'gel douche']],

  // --- Maison ---
  ['🕯️', ['bougie', 'chandelle']],
  ['🖼️', ['cadre', 'affiche', 'tableau', 'poster']],
  ['🛏️', ['couverture', 'oreiller', 'plaid', 'draps', 'jete']],
  ['🪴', ['plante', 'cactus']],
  ['💐', ['fleur', 'bouquet']],

  // --- Cuisine, nourriture, boissons ---
  ['☕', ['tasse', 'cafe', 'the', 'cafetiere', 'theiere', 'mug']],
  ['🍫', ['chocolat', 'bonbon', 'friandise']],
  ['🍷', ['vin', 'champagne', 'bouteille']],
  ['🍺', ['biere']],
  ['🍳', ['poele', 'chaudron', 'casserole', 'cuisine', 'recette', 'mijoteuse', 'air fryer']],

  // --- Loisirs créatifs et musique ---
  ['🎨', ['peinture', 'dessin', 'crayon', 'coloriage', 'aquarelle', 'pinceau']],
  ['🧶', ['tricot', 'laine', 'crochet']],
  ['🎸', ['guitare', 'ukulele']],
  ['🎹', ['piano', 'synthetiseur']],
  ['🎵', ['musique', 'vinyle', 'disque', 'album']],

  // --- Sport et plein air ---
  ['🚲', ['velo', 'bicyclette']],
  ['⛸️', ['patin']],
  ['🎿', ['ski', 'planche a neige']],
  ['🏒', ['hockey']],
  ['⚽', ['ballon', 'soccer']],
  ['🧘', ['yoga']],
  ['🏋️', ['gym', 'haltere', 'poids']],
  ['🏕️', ['tente', 'camping', 'sac de couchage']],

  // --- Bricolage ---
  ['🔧', ['outil', 'perceuse', 'tournevis', 'cle', 'marteau']],

  // --- Animaux ---
  ['🐶', ['chien', 'chiot']],
  ['🐱', ['chat', 'chaton']],
]

// « Écharpe en Laine » → « echarpe en laine »
function normaliser(texte) {
  return texte
    .toLowerCase()
    .normalize('NFD') // sépare les lettres de leurs accents…
    .replace(/[̀-ͯ]/g, '') // … puis enlève les accents
}

// Le mot-clé apparaît-il comme un MOT (pas au milieu d'un autre mot) ?
// ex. « bas » trouve « bas de laine » mais pas « basket ».
// Le pluriel (s ou x à la fin) est accepté : « livres », « jeux ».
function contientMot(texte, mot) {
  const echappe = mot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('(^|[^a-z0-9])' + echappe + '[sx]?($|[^a-z0-9])').test(texte)
}

// Cherche un emoji dans un texte. Renvoie null si rien ne correspond.
function chercher(texte) {
  const t = normaliser(texte || '')
  for (const [emoji, mots] of DICTIONNAIRE) {
    if (mots.some((mot) => contientMot(t, mot))) return emoji
  }
  return null
}

// La fonction utilisée par le site : nom du cadeau → emoji
//
// Le symbole && permet de CHOISIR le mot qui décide de l'emoji :
//   « Cadeau pour papa &&montre »  → ⌚
//   « Livre &&recette »            → 🍳 (au lieu de 📚)
// Pour plusieurs mots, on les relie par un tiret : « &&jeu-video » → 🎮
// S'il y a plusieurs &&, le premier qui est reconnu gagne.
// Si aucun mot avec && n'est reconnu, on cherche dans tout le nom, comme avant.
// On utilise DEUX & pour qu'un & normal (« R&D », « Pain & beurre ») ne change rien.
export function emojiPourCadeau(nom) {
  const prioritaires = (nom || '').match(/&&[^\s&]+/g) || [] // ex. ["&&jeu-video"]
  for (const p of prioritaires) {
    const mot = p.slice(2) // on enlève les &&
    // On essaie d'abord avec des espaces (« jeu-video » → « jeu video »),
    // puis le mot tel quel (pour les mots qui ont vraiment un tiret, ex. « t-shirt »)
    const emoji = chercher(mot.replace(/[-_]/g, ' ')) || chercher(mot)
    if (emoji) return emoji
  }
  return chercher(nomAffiche(nom)) || '🎁'
}

// 🥚 Easter egg : un cadeau qui contient le mot secret « &&infini »
// ne se coche jamais. Quand un invité touche « Je l'offre », un message drôle
// s'affiche à la place. (Le mot est caché à l'affichage, comme tous les &&.)
//
// On peut choisir son propre message avec « : » , à mettre À LA FIN du nom :
//   « Chocolat &&infini : Le chocolat, c'est la vie ! »
// Tout ce qui suit les « : » est le message (et il est caché sur la carte).
const MESSAGE_INFINI_PAR_DEFAUT = 'Tu peux jamais trop en acheter ! 😄'
const MOTIF_MESSAGE_INFINI = /&&infini\s*:\s*(.*)$/i // « &&infini : le message »

export function estCadeauInfini(nom) {
  return /&&infini($|[\s&:])/.test(normaliser(nom || ''))
}

// Le message à afficher : le message personnalisé s'il y en a un, sinon celui par défaut
export function messageInfini(nom) {
  const trouve = (nom || '').match(MOTIF_MESSAGE_INFINI)
  const perso = trouve ? trouve[1].trim() : ''
  return perso || MESSAGE_INFINI_PAR_DEFAUT
}

// Le nom tel qu'on l'affiche : les mots avec && sont RETIRÉS (ils servent
// seulement à choisir l'emoji).
// « Cadeau pour papa &&montre » → « Cadeau pour papa »
// (un & tout seul reste : « R&D » → « R&D »)
export function nomAffiche(nom) {
  const sansMotsCles = (nom || '')
    .replace(MOTIF_MESSAGE_INFINI, '') // enlève « &&infini : le message » (jusqu'à la fin)
    .replace(/&&[^\s&]+/g, '') // enlève « &&montre », « &&jeu-video »…
    .replace(/\s+/g, ' ') // enlève les espaces en double laissés derrière
    .trim()
  // Si le nom ne contenait QUE des mots avec && (ex. « &&montre »),
  // on garde ces mots sans les &&, pour ne pas afficher un nom vide.
  return sansMotsCles || (nom || '').replace(/&&/g, '').trim()
}
