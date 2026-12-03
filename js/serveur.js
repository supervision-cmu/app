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
 */
async function appelerServeur(donnees) {
  var reponseHttp = await fetch(CONFIG.URL_API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(donnees)
  });
  if (!reponseHttp.ok) {
    throw new Error('Le serveur a répondu avec une erreur ' + reponseHttp.status);
  }
  return await reponseHttp.json();
}
