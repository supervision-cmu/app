/*
  =====================================================================
  OUTILS : petites fonctions utilisées par tous les autres fichiers
  =====================================================================
*/

/**
 * Protège un texte avant de l'insérer dans le HTML.
 * Exemple : « <b> » devient « &lt;b&gt; » et s'affiche tel quel au lieu
 * d'être interprété comme une balise. À utiliser pour TOUT texte venant
 * d'un utilisateur ou du Google Sheet.
 */
function echapper(texte) {
  if (texte === null || texte === undefined) return '';
  return String(texte)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Crée un identifiant unique pour une nouvelle fiche, ex. « f-1733160000000-x7k2p ». */
function nouvelIdentifiant() {
  var hasard = Math.random().toString(36).substring(2, 7);
  return 'f-' + Date.now() + '-' + hasard;
}

/** Date du jour au format « 2026-12-02 » (format utilisé partout pour les dates). */
function aujourdhui() {
  return dateEnTexte(new Date());
}

/** Objet Date -> « 2026-12-02 » (selon l'heure locale du téléphone). */
function dateEnTexte(date) {
  var annee = date.getFullYear();
  var mois = String(date.getMonth() + 1).padStart(2, '0');
  var jour = String(date.getDate()).padStart(2, '0');
  return annee + '-' + mois + '-' + jour;
}

/** « 2026-12-02 » -> « 02/12/2026 » pour l'affichage. */
function dateLisible(texteDate) {
  if (!texteDate) return '';
  var morceaux = texteDate.substring(0, 10).split('-');
  return morceaux[2] + '/' + morceaux[1] + '/' + morceaux[0];
}

/** Horodatage ISO -> « 02/12/2026 à 17:45 ». */
function dateHeureLisible(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  return dateLisible(dateEnTexte(d)) + ' à ' +
    String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

/** Nombre de jours entre une date « 2026-12-02 » et aujourd'hui. */
function joursDepuis(texteDate) {
  var date = new Date(texteDate + 'T00:00:00');
  var debutAujourdhui = new Date(aujourdhui() + 'T00:00:00');
  return Math.round((debutAujourdhui - date) / (1000 * 60 * 60 * 24));
}

/** Affiche un petit message en bas de l'écran pendant quelques secondes. */
var minuterieMessage = null;
function afficherMessage(texte) {
  var zone = document.getElementById('message-temporaire');
  zone.textContent = texte;
  zone.hidden = false;
  clearTimeout(minuterieMessage);
  minuterieMessage = setTimeout(function () { zone.hidden = true; }, 3500);
}

/** Cherche un élément dans une liste d'objets par la valeur d'une propriété. */
function trouver(liste, propriete, valeur) {
  for (var i = 0; i < liste.length; i++) {
    if (liste[i][propriete] === valeur) return liste[i];
  }
  return null;
}

/** Renvoie true si une réponse est remplie (texte non vide, nombre saisi, au moins un choix coché...). */
function estRepondue(reponse) {
  if (!reponse) return false;
  var v = reponse.valeur;
  if (Array.isArray(v)) return v.length > 0;
  return v !== undefined && v !== null && v !== '';
}

/** « Jeudi 4 décembre » : la date du jour, en toutes lettres. */
function dateDuJourEnClair() {
  var texte = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

/** Horodatage ISO -> « 09:40 » (heure du téléphone). */
function heureLisible(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

/**
 * Partage un texte : le téléphone propose WhatsApp, SMS, e-mail... (navigator.share).
 * Sur un ordinateur sans partage, le texte est copié : il suffit de le coller.
 */
function partagerTexte(texte) {
  if (navigator.share) {
    navigator.share({ text: texte }).catch(function () {});   // annulé par l'utilisateur : rien à faire
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(texte).then(function () { afficherMessage('Texte copié : collez-le où vous voulez.'); });
  } else {
    afficherMessage('Partage impossible sur cet appareil.');
  }
}
