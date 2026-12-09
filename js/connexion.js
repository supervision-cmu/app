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
    // PIN donné par l'administrateur : on propose tout de suite d'en choisir un (déjà rempli : un seul geste)
    if (reponse.agent.pinAChanger) ouvrirChangementPin(pin);

  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    bouton.disabled = false;
    bouton.textContent = 'Se connecter';
  }
}

/**
 * Vrai si aucun établissement n'est attribué à l'utilisateur (colonne vide dans l'onglet Agents).
 * Un ADMIN reçoit toujours tous les établissements : il n'est jamais dans ce cas.
 */
function sansEtablissement() {
  var config = configuration();
  return !config || config.etablissements.length === 0;
}

/** Message affiché à la place des types de service et du tableau de bord. */
function htmlSansEtablissement() {
  return '<div class="carte"><h2>Aucun établissement</h2>' +
    '<p>Aucun établissement ne vous est attribué : vous ne pouvez ni remplir de fiche, ni suivre un tableau de bord.</p>' +
    '<p class="petit">Contactez l\'administrateur. Dès qu\'il vous en attribue un, il apparaît ici à la synchronisation suivante ' +
    '(menu ☰ > Synchroniser maintenant).</p></div>';
}

/* ---------- Changer mon PIN (menu ☰) ---------- */

var ecranAvantPin = '';   // écran à réafficher en sortant (un formulaire en cours reste intact)

/**
 * Menu « Changer mon PIN » : ouvre l'écran avec des champs vides.
 * Juste après une connexion avec un PIN donné par l'administrateur, pinDonne = ce PIN :
 * on l'invite à choisir le sien, avec le PIN actuel déjà rempli ; « Plus tard » remplace « Annuler ».
 */
function ouvrirChangementPin(pinDonne) {
  var invitation = typeof pinDonne === 'string';
  ecranAvantPin = ecranVisible();
  ['pin-actuel', 'pin-nouveau', 'pin-confirmation'].forEach(function (id) { document.getElementById(id).value = ''; });
  document.getElementById('pin-actuel').value = invitation ? pinDonne : '';
  document.getElementById('invitation-pin').hidden = !invitation;
  document.getElementById('bouton-annuler-pin').textContent = invitation ? 'Plus tard' : 'Annuler';
  document.getElementById('message-pin').textContent = '';
  afficherEcran('ecran-pin');
  // Le PIN passe avant le choix du type de service : la fenêtre bloquante (choix.js) est cachée,
  // elle réapparaîtra à la fermeture de cet écran
  document.getElementById('choix-obligatoire').hidden = true;
  document.getElementById(invitation ? 'pin-nouveau' : 'pin-actuel').focus();
}

/** Bouton « Annuler », ou après le changement : retour à l'écran d'avant. */
function fermerChangementPin() {
  ['pin-actuel', 'pin-nouveau', 'pin-confirmation'].forEach(function (id) { document.getElementById(id).value = ''; });
  afficherEcran(ecranAvantPin && ecranAvantPin !== 'ecran-pin' ? ecranAvantPin : 'ecran-liste');
  verifierTypeServiceParDefaut();   // nouvel agent : choix du type de service, maintenant que le PIN est réglé (choix.js)
}

/**
 * Règles d'un nouveau PIN (les mêmes que sur le serveur, qui revérifie).
 * Renvoie le problème en clair, ou '' si le PIN convient.
 */
function problemeNouveauPin(nouveau, ancien) {
  if (!/^\d{4,8}$/.test(nouveau)) return 'Le nouveau PIN doit avoir de 4 à 8 chiffres.';
  if (nouveau === ancien) return 'Le nouveau PIN doit être différent du PIN actuel.';
  if (/^(\d)\1+$/.test(nouveau)) return 'Évitez un chiffre répété (ex. 0000).';
  if ('01234567890'.indexOf(nouveau) >= 0 || '09876543210'.indexOf(nouveau) >= 0) return 'Évitez une suite de chiffres (ex. 1234).';
  return '';
}

/** Formulaire « Changer mon PIN ». Le serveur vérifie le PIN actuel et garde le nouveau sans pouvoir le relire. */
async function changerPin(evenement) {
  evenement.preventDefault();
  var actuel = document.getElementById('pin-actuel').value.trim();
  var nouveau = document.getElementById('pin-nouveau').value.trim();
  var confirmation = document.getElementById('pin-confirmation').value.trim();
  var zoneMessage = document.getElementById('message-pin');
  var bouton = document.getElementById('bouton-pin');

  var probleme = problemeNouveauPin(nouveau, actuel);
  if (!probleme && nouveau !== confirmation) probleme = 'Les deux nouveaux PIN ne sont pas identiques.';
  if (!probleme && !MODE_DEMO && !navigator.onLine) probleme = 'Il faut Internet pour changer de PIN.';
  zoneMessage.textContent = probleme;
  if (probleme) return;

  var session = lireLocal('session', null);
  if (!session) return;
  bouton.disabled = true;
  bouton.textContent = 'Enregistrement…';
  try {
    var reponse = MODE_DEMO
      ? changerPinDemo(session.agent.code, actuel, nouveau)
      : await appelerServeur({ action: 'changerPin', code: session.agent.code, jeton: session.jeton,
                               ancienPin: actuel, nouveauPin: nouveau });
    if (!reponse.ok) {
      zoneMessage.textContent = reponse.erreur === 'SESSION_EXPIREE'
        ? 'Votre session n\'est plus valable : déconnectez-vous puis reconnectez-vous.'
        : reponse.erreur;
      return;
    }
    // Le jeton dépend du PIN : on garde le nouveau pour rester connecté sur ce téléphone
    var sessionActuelle = lireLocal('session', null);
    if (sessionActuelle && sessionActuelle.agent.code === session.agent.code) {
      sessionActuelle.jeton = reponse.jeton;
      sessionActuelle.agent.pinAChanger = false;
      ecrireLocal('session', sessionActuelle);
    }
    fermerChangementPin();
    afficherMessage('PIN modifié ✔ Utilisez le nouveau PIN à votre prochaine connexion.');
  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    bouton.disabled = false;
    bouton.textContent = 'Enregistrer le nouveau PIN';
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
  effacerLocal('identiteBase');   // identité de l'onglet Saisies (synchronisation.js)
  effacerLocal('typeServiceChoisi');   // premier choix du type de service pas encore envoyé (choix.js)
  effacerLocal('ficheEnCours');
  effacerLocal('demoInitialisee');
  // Choix de l'écran « Ma visite » et filtres : le prochain agent repart de SES valeurs par défaut
  choixEtablissement = ''; choixTypeService = null; choixDate = ''; rechercheService = '';
  filtreService = ''; filtreEtab = []; filtresParDefautPour = ''; tdbOnglet = 'ANOMALIES'; tdbEtabFiche = '';
  tdbFiltres.typeService = ''; tdbFiltres.etab = []; tdbFiltresOnglets = {};
  oublierEtatEcran();   // le prochain agent ne retrouve pas l'écran du précédent (app.js)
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

/** Seul un AGENT crée des fiches. Un SUPERVISEUR ou un ADMIN consulte, contrôle et peut modifier. */
function peutCreerFiche() {
  var agent = agentConnecte();
  return agent !== null && agent.role === 'AGENT';
}

/** Un superviseur ou un administrateur voit les fiches de tous les agents. */
function estSuperviseur() {
  var agent = agentConnecte();
  return agent !== null && (agent.role === 'SUPERVISEUR' || agent.role === 'ADMIN');
}
