/*
  =====================================================================
  COMMUNICATION AVEC LE SERVEUR (Google Apps Script)
  =====================================================================
  Une seule fonction : elle envoie un objet au serveur et renvoie sa réponse.

  Détail technique : on envoie le JSON avec le type « text/plain ».
  Ainsi le navigateur n'envoie pas de requête de vérification préalable
  (« preflight CORS »), que Google Apps Script ne sait pas traiter.
  =====================================================================
*/

/**
 * Envoie « donnees » au serveur et renvoie la réponse (objet).
 * « async » signifie que la fonction attend la réponse du réseau sans bloquer l'écran.
 * On l'appelle avec « await » : var reponse = await appelerServeur({...});
 * « delaiSecondes » (facultatif, DELAI_SERVEUR par défaut) : temps d'attente maximum. Au-delà, on abandonne
 * avec une erreur, comme si le réseau était coupé : un réseau faible ou sans Internet réel
 * ne doit pas bloquer l'écran indéfiniment.
 */
// 90 secondes (30 avant la v1.50) : Google Apps Script met souvent 10 à 30 s à répondre (démarrage
// à froid, Sheet volumineux, plusieurs agents en même temps). 30 s faisait échouer des appels qui
// auraient abouti, d'où trop de messages « Impossible de joindre le serveur ».
var DELAI_SERVEUR = 90;

async function appelerServeur(donnees, delaiSecondes) {
  var delai = delaiSecondes || DELAI_SERVEUR;
  var controleur = new AbortController();                                 // permet d'annuler la requête
  var minuteur = setTimeout(function () { controleur.abort(); }, delai * 1000);
  try {
    var reponseHttp = await fetch(CONFIG.URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      // nomenclature 2 : « type de service » / « service » (v1.29). Le serveur refuse une application plus ancienne.
      body: JSON.stringify(Object.assign({ nomenclature: 2 }, donnees)),
      signal: controleur.signal
    });
    if (!reponseHttp.ok) {
      throw new Error('Le serveur a répondu avec une erreur ' + reponseHttp.status);
    }
    return await reponseHttp.json();
  } catch (erreur) {
    if (erreur.name === 'AbortError') throw new Error('pas de réponse du serveur après ' + delai + ' s');
    throw erreur;
  } finally {
    clearTimeout(minuteur);                                               // réponse reçue : on arrête le minuteur
  }
}
