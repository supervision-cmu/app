/*
  =====================================================================
  STOCKAGE LOCAL (sur le téléphone)
  =====================================================================
  On utilise « localStorage » : une petite mémoire du navigateur qui
  garde des textes même quand le téléphone est éteint ou hors ligne.
  On y range des objets JavaScript transformés en texte (JSON).

  Ce qui est rangé :
    'session'          -> l'agent connecté et son jeton
    'config'           -> les services, questions et établissements
    'fiches'           -> toutes les fiches, rangées par identifiant
    'derniereSynchro'  -> heure de la dernière synchronisation réussie
    'ficheEnCours'     -> le formulaire en cours de saisie (sauvegarde automatique)

  Capacité : environ 5 Mo, soit plusieurs milliers de fiches.
  Les fiches envoyées et plus anciennes que JOURS_HISTORIQUE sont
  effacées automatiquement du téléphone (elles restent dans le Sheet).

  ÉTAT D'ENVOI d'une fiche (propriété « etatEnvoi ») :
    'brouillon'  -> enregistrée, pas encore validée, jamais envoyée
    'a_envoyer'  -> validée (ou modifiée), en attente de synchronisation
    'envoyee'    -> identique à la version du serveur
  =====================================================================
*/

/** Lit une valeur. Renvoie « valeurParDefaut » si elle n'existe pas. */
function lireLocal(cle, valeurParDefaut) {
  var texte = localStorage.getItem(cle);
  if (texte === null) return valeurParDefaut;
  try {
    return JSON.parse(texte);
  } catch (e) {
    return valeurParDefaut;
  }
}

/** Écrit une valeur. Prévient l'utilisateur si la mémoire est pleine. */
function ecrireLocal(cle, valeur) {
  try {
    localStorage.setItem(cle, JSON.stringify(valeur));
  } catch (e) {
    alert('La mémoire de l\'application est pleine. Synchronisez vos fiches puis réduisez JOURS_HISTORIQUE dans le Google Sheet.');
    throw e;
  }
}

/** Efface une valeur. */
function effacerLocal(cle) {
  localStorage.removeItem(cle);
}

/* ---------- Fiches ---------- */

/** Renvoie TOUTES les fiches sous forme de liste (tableau). */
function toutesLesFiches() {
  var fichesParId = lireLocal('fiches', {});
  return Object.keys(fichesParId).map(function (id) { return fichesParId[id]; });
}

/** Renvoie une fiche à partir de son identifiant (ou null). */
function lireFiche(id) {
  var fichesParId = lireLocal('fiches', {});
  return fichesParId[id] || null;
}

/** Enregistre (ajoute ou remplace) une fiche. */
function enregistrerFicheLocale(fiche) {
  var fichesParId = lireLocal('fiches', {});
  fichesParId[fiche.id] = fiche;
  ecrireLocal('fiches', fichesParId);
}

/** Supprime définitivement une fiche du téléphone. */
function supprimerFicheLocale(id) {
  var fichesParId = lireLocal('fiches', {});
  delete fichesParId[id];
  ecrireLocal('fiches', fichesParId);
}

/** Nombre de fiches en attente d'envoi. */
function nombreDeFichesAEnvoyer() {
  return toutesLesFiches().filter(function (f) { return f.etatEnvoi === 'a_envoyer'; }).length;
}

/**
 * Efface du téléphone les fiches déjà envoyées et plus anciennes que la durée d'historique.
 * Les brouillons et fiches non envoyées ne sont JAMAIS effacés.
 */
function nettoyerAnciennesFiches() {
  var config = lireLocal('config', null);
  if (!config) return;
  var fichesParId = lireLocal('fiches', {});
  Object.keys(fichesParId).forEach(function (id) {
    var f = fichesParId[id];
    if (f.etatEnvoi === 'envoyee' && joursDepuis(f.dateVisite) > config.params.joursHistorique) {
      delete fichesParId[id];
    }
  });
  ecrireLocal('fiches', fichesParId);
}
