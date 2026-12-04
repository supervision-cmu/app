/*
  =====================================================================
  CONNEXION / DÉCONNEXION
  =====================================================================
  - La connexion demande Internet (le serveur vérifie le code et le PIN).
  - Ensuite, l'agent RESTE connecté, même sans réseau, jusqu'à ce qu'il
    se déconnecte. Il peut donc travailler hors ligne pendant des jours.
  - Le PIN n'est jamais gardé sur le téléphone : on garde seulement le
    « jeton » renvoyé par le serveur.
  =====================================================================
*/

/** Appelée par le formulaire de connexion (bouton « Se connecter »). */
async function seConnecter(evenement) {
  evenement.preventDefault(); // empêche le rechargement de la page

  var code = document.getElementById('champ-code').value.trim().toUpperCase();
  var pin = document.getElementById('champ-pin').value.trim();
  var zoneMessage = document.getElementById('message-connexion');
  var bouton = document.getElementById('bouton-connexion');
  zoneMessage.textContent = '';

  if (!MODE_DEMO && !navigator.onLine) {
    zoneMessage.textContent = 'La première connexion nécessite Internet.';
    return;
  }

  bouton.disabled = true;
  bouton.textContent = 'Connexion…';
  try {
    var reponse;
    if (MODE_DEMO) {
      reponse = connexionDemo(code, pin);
    } else {
      reponse = await appelerServeur({ action: 'connexion', code: code, pin: pin });
    }

    if (!reponse.ok) {
      zoneMessage.textContent = reponse.erreur;
      return;
    }

    // Connexion réussie : on garde l'agent, son jeton et la configuration
    ecrireLocal('session', { agent: reponse.agent, jeton: reponse.jeton });
    ecrireLocal('config', reponse.config);
    document.getElementById('champ-pin').value = '';

    if (MODE_DEMO) creerFichesDemo();
    demarrerApplication();
    synchroniser(false); // récupère les fiches existantes de l'agent

  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    bouton.disabled = false;
    bouton.textContent = 'Se connecter';
  }
}

/** Menu « Se déconnecter ». Refuse si des fiches n'ont pas encore été envoyées. */
function seDeconnecter() {
  var enAttente = nombreDeFichesAEnvoyer();
  if (enAttente > 0) {
    alert(enAttente + ' fiche(s) ne sont pas encore envoyées.\n' +
      'Connectez-vous à Internet et synchronisez avant de vous déconnecter, sinon elles seraient perdues.');
    return;
  }
  var brouillons = toutesLesFiches().filter(function (f) { return f.etatEnvoi === 'brouillon'; }).length;
  var message = 'Se déconnecter ?';
  if (brouillons > 0) message += '\n\nAttention : ' + brouillons + ' brouillon(s) seront supprimés.';
  if (!confirm(message)) return;

  // On vide tout ce qui concerne l'agent (le prochain agent repartira de zéro)
  effacerLocal('session');
  effacerLocal('fiches');
  effacerLocal('derniereSynchro');
  effacerLocal('ficheEnCours');
  effacerLocal('demoInitialisee');
  effacerLocal('dernierTableau');              // ancienne copie du tableau de bord (versions 1.3)
  effacerGrand('donneesTableau').catch(function () {});   // données du tableau de bord (IndexedDB)
  tdbDonnees = undefined;                       // et leur copie en mémoire
  tdbFichesServeur = [];
  tdbActualisationEnCours = false;              // une mise à jour en cours pour l'ancien agent sera ignorée
  afficherEcranConnexion();
}

/** Affiche l'écran de connexion et cache la navigation. */
function afficherEcranConnexion() {
  document.getElementById('barre-haut').hidden = true;
  document.getElementById('barre-bas').hidden = true;
  document.getElementById('aide-demo').hidden = !MODE_DEMO;
  afficherEcran('ecran-connexion');
}

/** Raccourcis utilisés partout : l'agent connecté et la configuration. */
function agentConnecte() {
  var session = lireLocal('session', null);
  return session ? session.agent : null;
}

function configuration() {
  return lireLocal('config', null);
}

/** Un SUPERVISEUR consulte et contrôle, il ne remplit pas de nouvelles fiches (un AGENT ou un ADMIN, oui). */
function peutCreerFiche() {
  var agent = agentConnecte();
  return agent !== null && agent.role !== 'SUPERVISEUR';
}

/** Un superviseur ou un administrateur voit les fiches de tous les agents. */
function estSuperviseur() {
  var agent = agentConnecte();
  return agent !== null && (agent.role === 'SUPERVISEUR' || agent.role === 'ADMIN');
}
