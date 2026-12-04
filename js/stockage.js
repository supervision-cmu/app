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


/* ---------------------------------------------------------------------
 *  GRAND STOCKAGE (IndexedDB) : pour les données du tableau de bord
 * ---------------------------------------------------------------------
 *  localStorage (ci-dessus) est limité à environ 5 Mo sur un téléphone : trop peu pour
 *  les fiches de tous les établissements d'un superviseur sur un an. IndexedDB est la
 *  « base de données » intégrée au navigateur : elle accepte beaucoup plus, et garde les
 *  objets tels quels (pas besoin de JSON). Elle répond en différé, d'où « async / await ».
 *  Une seule « table » (object store) nommée « donnees », rangée par clé, comme localStorage.
 */
function ouvrirBaseLocale() {
  return new Promise(function (resoudre, rejeter) {
    var demande = indexedDB.open('saisie-terrain', 1);
    demande.onupgradeneeded = function () { demande.result.createObjectStore('donnees'); };  // la première fois
    demande.onsuccess = function () { resoudre(demande.result); };
    demande.onerror = function () { rejeter(demande.error); };
  });
}

/** Lit une valeur du grand stockage (null si absente). */
async function lireGrand(cle) {
  var base = await ouvrirBaseLocale();
  return new Promise(function (resoudre, rejeter) {
    var demande = base.transaction('donnees', 'readonly').objectStore('donnees').get(cle);
    demande.onsuccess = function () { resoudre(demande.result === undefined ? null : demande.result); };
    demande.onerror = function () { rejeter(demande.error); };
  });
}

/** Enregistre une valeur dans le grand stockage. */
async function ecrireGrand(cle, valeur) {
  var base = await ouvrirBaseLocale();
  return new Promise(function (resoudre, rejeter) {
    var transaction = base.transaction('donnees', 'readwrite');
    transaction.objectStore('donnees').put(valeur, cle);
    transaction.oncomplete = function () { resoudre(); };
    transaction.onerror = function () { rejeter(transaction.error); };
  });
}

/** Efface une valeur du grand stockage. */
async function effacerGrand(cle) {
  var base = await ouvrirBaseLocale();
  return new Promise(function (resoudre, rejeter) {
    var transaction = base.transaction('donnees', 'readwrite');
    transaction.objectStore('donnees').delete(cle);
    transaction.oncomplete = function () { resoudre(); };
    transaction.onerror = function () { rejeter(transaction.error); };
  });
}
