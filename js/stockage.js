/*
  =====================================================================
  STOCKAGE LOCAL (sur le téléphone)
  =====================================================================
  On utilise « localStorage » : une petite mémoire du navigateur qui
  garde des textes même quand le téléphone est éteint ou hors ligne.
  On y range des objets JavaScript transformés en texte (JSON).

  Ce qui est rangé :
    'session'          -> l'agent connecté et son jeton
    'config'           -> les types de service, questions et établissements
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

/**
 * Nouvelle nomenclature (v1.29) : l'ancien « service » devient le « type de service »,
 * l'ancien « sous-service » devient le « service ». Les données gardées sur le téléphone
 * avant la mise à jour (configuration, fiches, session) sont converties une seule fois, au démarrage.
 * Une donnée déjà convertie est reconnue (typesService, typeServiceCode) : rien n'est refait.
 */
function migrerNomenclature() {
  var config = lireLocal('config', null);
  if (config && !config.typesService) {
    config.typesService = config.services || [];
    config.services = (config.sousServices || []).map(function (s) {
      return { etab: s.etab, typeService: s.fonction, code: s.code, nom: s.nom, ordre: s.ordre };
    });
    delete config.sousServices;
    (config.questions || []).forEach(function (q) { q.typeService = q.service; delete q.service; });
    (config.etablissements || []).forEach(function (e) { e.typesService = e.services || []; delete e.services; });
    ecrireLocal('config', config);
  }
  var fiches = lireLocal('fiches', null);
  if (fiches) {
    var changees = Object.keys(fiches).filter(function (id) { return migrerFiche(fiches[id]); }).length;
    if (changees) ecrireLocal('fiches', fiches);
  }
  var enCours = lireLocal('ficheEnCours', null);
  if (enCours && migrerFiche(enCours)) ecrireLocal('ficheEnCours', enCours);
  var session = lireLocal('session', null);
  if (session && session.agent && 'fonction' in session.agent) {
    session.agent.typeService = session.agent.fonction || '';
    session.agent.service = session.agent.sousService || '';
    delete session.agent.fonction; delete session.agent.sousService;
    ecrireLocal('session', session);
  }
}

/** Convertit une fiche à l'ancienne nomenclature. Renvoie true si elle a changé. */
function migrerFiche(f) {
  if (!f || f.typeServiceCode !== undefined || f.serviceCode === undefined) return false;
  f.typeServiceCode = f.serviceCode; f.typeServiceNom = f.serviceNom;
  f.serviceCode = f.sousServiceCode || ''; f.serviceNom = f.sousServiceNom || '';
  delete f.sousServiceCode; delete f.sousServiceNom;
  return true;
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
