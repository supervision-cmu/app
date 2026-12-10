/*
  =====================================================================
  SYNCHRONISATION (téléphone <-> Google Sheet)
  =====================================================================
  Quand a-t-elle lieu ?
    - au démarrage de l'application ;
    - juste après la validation d'une fiche ;
    - dès que le téléphone retrouve Internet (événement « online ») ;
    - toutes les 5 minutes ;
    - quand l'agent touche le bouton d'état en haut de l'écran.

  Que fait-elle ?
    1. envoie les fiches « à envoyer » (par paquets de 20) ;
    2. reçoit les fiches modifiées sur le serveur depuis la dernière fois ;
    3. reçoit la nouvelle configuration si les questions ont changé.

  Si le serveur est injoignable ou occupé, les fiches restent sur le
  téléphone et un nouvel essai est programmé automatiquement
  (30 s, puis 1 min, 2 min... jusqu'à 10 min maximum).
  =====================================================================
*/

var synchroEnCours = false;
var synchroARefaire = false;   // demandée pendant une synchronisation en cours : relancée dès qu'elle finit
var delaiAvantNouvelEssai = 30;   // en secondes ; double à chaque échec
var minuterieNouvelEssai = null;
var TAILLE_PAQUET = 20;           // nombre de fiches envoyées par requête

/**
 * Lance une synchronisation.
 * « manuelle » = true quand l'agent a touché le bouton : on affiche alors un message.
 */
async function synchroniser(manuelle) {
  var session = lireLocal('session', null);
  if (!session) return;
  // Déjà en cours : on ne lance pas une 2e synchronisation en parallèle, mais on la note.
  // Sans cela, ce qui venait d'être demandé (fiche validée, type de service choisi juste après la
  // connexion...) attendait la synchronisation automatique suivante, jusqu'à 5 minutes plus tard.
  if (synchroEnCours) { synchroARefaire = true; return; }

  // --- Mode démo : on fait semblant d'envoyer ---
  if (MODE_DEMO) {
    toutesLesFiches().forEach(function (fiche) {
      if (fiche.etatEnvoi !== 'a_envoyer') return;
      if (fiche.statut === 'SUPPRIMEE') {
        supprimerFicheLocale(fiche.id);
      } else {
        fiche.etatEnvoi = 'envoyee';
        fiche.synchroLe = new Date().toISOString();
        enregistrerFicheLocale(fiche);
      }
    });
    if (manuelle) afficherMessage('Démo : fiches marquées comme envoyées.');
    afficherEtatSynchro();
    rafraichirEcranCourant();
    return;
  }

  // --- Pas de réseau : inutile d'essayer ---
  if (!navigator.onLine) {
    if (manuelle) afficherMessage('Pas de connexion Internet. Les fiches sont gardées sur le téléphone.');
    afficherEtatSynchro();
    return;
  }

  synchroEnCours = true;
  afficherEtatSynchro();
  clearTimeout(minuterieNouvelEssai);

  try {
    var fichesAEnvoyer = toutesLesFiches().filter(function (f) { return f.etatEnvoi === 'a_envoyer'; });

    // Vérification du jour (une fois par jour, au premier appel) : voir oublierFichesDisparues
    var verifier = lireLocal('verificationFiches', '') !== aujourdhui();

    // On fait au moins UN appel (pour recevoir les nouveautés), puis un appel par paquet restant.
    do {
      var paquet = fichesAEnvoyer.splice(0, TAILLE_PAQUET); // retire les 20 premières de la liste
      var config = configuration();

      var reponse = await appelerServeur({
        action: 'synchroniser',
        code: session.agent.code,
        jeton: session.jeton,
        fiches: paquet.map(preparerPourEnvoi),
        depuis: heureDeReprise(),
        versionConfig: config ? config.version : '',
        // identifiants de toutes les fiches déjà envoyées (absent les autres fois : rien n'est envoyé)
        idsAVerifier: verifier ? idsDesFichesEnvoyees() : undefined,
        // type de service choisi à la première connexion, pas encore reçu par le serveur (choix.js)
        typeServiceChoisi: lireLocal('typeServiceChoisi', '') || undefined
      }, 120);  // 2 minutes au plus : l'écriture de 20 fiches (et la vérification du jour) prend plus qu'une simple lecture

      // Déconnexion pendant l'attente : la réponse concerne l'ancien agent, on n'écrit RIEN
      // (sinon sa session et ses fiches seraient réécrites sur le téléphone après la déconnexion)
      var sessionActuelle = lireLocal('session', null);
      if (!sessionActuelle || sessionActuelle.agent.code !== session.agent.code) return;

      if (!reponse.ok) {
        if (reponse.erreur === 'SESSION_EXPIREE') {
          // PIN changé sur CE téléphone pendant l'envoi : la requête portait l'ancien jeton.
          // Ce n'est pas une vraie expiration : on recommence avec le nouveau jeton.
          if (sessionActuelle.jeton !== session.jeton) {
            setTimeout(function () { synchroniser(manuelle); }, 1000);
            return;
          }
          alert('Votre PIN a changé ou votre compte a été désactivé. Reconnectez-vous (vos fiches non envoyées sont conservées).');
          effacerLocal('session');
          afficherEcranConnexion();
          return;
        }
        throw new Error(reponse.occupe ? 'Serveur occupé' : reponse.erreur);
      }

      // AVANT de marquer « envoyées » les fiches de ce paquet : seules les anciennes sont oubliées
      var baseVidee = baseVideeSurLeServeur(reponse.identiteBase);
      traiterResultatsEnvoi(reponse.resultats);
      integrerFichesDuServeur(reponse.fiches);
      if (verifier && Array.isArray(reponse.idsDisparus)) {
        oublierFichesDisparues(reponse.idsDisparus);
        ecrireLocal('verificationFiches', aujourdhui());   // faite pour aujourd'hui
        verifier = false;                                  // pas aux paquets suivants
      }
      // Choix du type de service reçu par le serveur : plus besoin de l'envoyer.
      // Sinon (ancien serveur, envoi raté) : on garde le choix fait sur le téléphone.
      var choixEnAttente = lireLocal('typeServiceChoisi', '');
      if (choixEnAttente && reponse.typeServiceChoisiRecu) effacerLocal('typeServiceChoisi');
      else if (choixEnAttente && reponse.agent && !reponse.agent.typeService) reponse.agent.typeService = choixEnAttente;
      if (reponse.agent) {
        // Périmètre à jour (établissements de l'agent, modifiables dans l'onglet Agents)
        // (on part de la session ACTUELLE : son jeton a pu changer pendant l'envoi, avec le PIN)
        // Service par défaut changé (fiche validée ici ou sur un autre téléphone) :
        // les filtres par défaut de « Mes fiches » et du tableau de bord seront recalculés
        var avant = sessionActuelle.agent || {};
        if ((avant.typeService || '') !== (reponse.agent.typeService || '') || (avant.service || '') !== (reponse.agent.service || '')) {
          filtresParDefautPour = '';
        }
        sessionActuelle.agent = reponse.agent;
        ecrireLocal('session', sessionActuelle);
      }
      if (reponse.config) {
        ecrireLocal('config', reponse.config);
        afficherMessage('Les formulaires ont été mis à jour.');
      }
      ecrireLocal('derniereSynchro', reponse.heureServeur);
      if (baseVidee) {
        // Les fiches déjà envoyées ont été oubliées : on repart de zéro (synchronisation complète)
        effacerLocal('derniereSynchro');
        setTimeout(function () { synchroniser(manuelle); }, 0);
        return;
      }

    } while (fichesAEnvoyer.length > 0);

    // Succès : on remet le délai d'attente à sa valeur de départ
    delaiAvantNouvelEssai = 30;
    verifierTypeServiceParDefaut();   // nouvel agent sans type de service par défaut (choix.js)
    nettoyerAnciennesFiches();
    if (manuelle) afficherMessage('Synchronisation terminée ✔');
    // Données du tableau de bord mises à jour en arrière-plan, quel que soit l'écran : elles seront
    // prêtes pour une consultation hors connexion (seulement les changements : quelques Ko).
    // Sur l'écran Tableau de bord, c'est rafraichirTableauDeBord (ci-dessous) qui s'en charge.
    if (ecranVisible() !== 'ecran-tableau') actualiserDonneesTableau();

  } catch (erreur) {
    // Échec : on réessaiera plus tard, en attendant de plus en plus longtemps
    if (manuelle) afficherMessage('Échec de la synchronisation (' + erreur.message + '). Nouvel essai automatique.');
    minuterieNouvelEssai = setTimeout(function () { synchroniser(false); }, delaiAvantNouvelEssai * 1000);
    delaiAvantNouvelEssai = Math.min(delaiAvantNouvelEssai * 2, 600);

  } finally {
    synchroEnCours = false;
    afficherEtatSynchro();
    rafraichirEcranCourant();
    // Une synchronisation a été demandée pendant celle-ci : on la lance maintenant (une seule fois)
    if (synchroARefaire) {
      synchroARefaire = false;
      setTimeout(function () { synchroniser(false); }, 0);
    }
  }
}

/**
 * Heure à partir de laquelle on demande les nouveautés au serveur.
 * On recule de 5 minutes par sécurité : une fiche enregistrée par un autre agent
 * pendant notre propre synchronisation ne sera ainsi jamais oubliée.
 * (Recevoir deux fois la même fiche n'est pas un problème : elle est simplement remplacée.)
 */
function heureDeReprise() {
  var derniere = lireLocal('derniereSynchro', null);
  if (!derniere) return null; // première fois : on reçoit tout l'historique
  var date = new Date(derniere);
  date.setMinutes(date.getMinutes() - 5);
  return date.toISOString();
}

/** Copie de la fiche sans les informations propres au téléphone (etatEnvoi, messageEnvoi). */
function preparerPourEnvoi(fiche) {
  var copie = Object.assign({}, fiche);
  delete copie.etatEnvoi;
  delete copie.messageEnvoi;
  return copie;
}

/** Met à jour chaque fiche envoyée selon la réponse du serveur. */
function traiterResultatsEnvoi(resultats) {
  resultats.forEach(function (resultat) {
    var fiche = lireFiche(resultat.id);
    if (!fiche) return;

    if (resultat.statut === 'ok') {
      if (fiche.statut === 'SUPPRIMEE') {
        supprimerFicheLocale(fiche.id); // suppression confirmée par le serveur
      } else {
        fiche.etatEnvoi = 'envoyee';
        fiche.synchroLe = resultat.synchroLe;
        delete fiche.messageEnvoi;
        enregistrerFicheLocale(fiche);
      }
    } else if (resultat.fiche) {
      // Conflit ou refus : on reprend la version du serveur et on prévient l'agent
      var versionServeur = resultat.fiche;
      versionServeur.etatEnvoi = 'envoyee';
      enregistrerFicheLocale(versionServeur);
      afficherMessage(fiche.etabNom + ' / ' + libelleService(fiche) + ' : ' + resultat.message);
    } else {
      // Erreur sans version serveur : la fiche reste « à envoyer », avec le message d'erreur
      fiche.messageEnvoi = resultat.message;
      enregistrerFicheLocale(fiche);
    }
  });
}

/** Range sur le téléphone les fiches reçues du serveur. */
/**
 * L'onglet Saisies a-t-il été vidé (ou ses premières lignes effacées) depuis la dernière synchronisation ?
 * (identiteBase : voir identiteDesSaisies, fichier 4_Synchronisation.gs)
 * Si oui : on oublie les fiches DÉJÀ ENVOYÉES (elles n'existent plus sur le serveur) et la date de la
 * dernière synchronisation, pour tout recevoir de nouveau. Les brouillons et les fiches pas encore
 * envoyées sont gardés : ils appartiennent à l'agent. Renvoie true si un nettoyage a eu lieu.
 */
function baseVideeSurLeServeur(identiteBase) {
  if (identiteBase === undefined) return false;   // ancien serveur
  var connue = lireLocal('identiteBase', null);
  ecrireLocal('identiteBase', identiteBase);
  if (connue === null || connue === identiteBase) return false;
  var fichesParId = lireLocal('fiches', {});
  Object.keys(fichesParId).forEach(function (id) {
    if (fichesParId[id].etatEnvoi === 'envoyee') delete fichesParId[id];
  });
  ecrireLocal('fiches', fichesParId);
  return true;
}

/** Identifiants de toutes les fiches déjà envoyées gardées sur ce téléphone (vérification du jour). */
function idsDesFichesEnvoyees() {
  var fichesParId = lireLocal('fiches', {});
  return Object.keys(fichesParId).filter(function (id) { return fichesParId[id].etatEnvoi === 'envoyee'; });
}

/**
 * Vérification du jour (v1.44) : la synchronisation habituelle ne reçoit que les fiches MODIFIÉES
 * sur le serveur. Une fiche effacée à la main dans le Google Sheet (onglet Saisies) ne l'est pas :
 * elle restait sur le téléphone. Une fois par jour, le téléphone envoie donc les identifiants de toutes
 * ses fiches déjà envoyées, et le serveur répond par ceux qui n'existent plus (idsDisparus, 4_Synchronisation).
 * On supprime ces fiches-là, et seulement si elles sont toujours « envoyées » : un brouillon ou une
 * modification pas encore envoyée n'est jamais touché.
 */
function oublierFichesDisparues(ids) {
  if (ids.length === 0) return;
  var fichesParId = lireLocal('fiches', {});
  ids.forEach(function (id) {
    if (fichesParId[id] && fichesParId[id].etatEnvoi === 'envoyee') delete fichesParId[id];
  });
  ecrireLocal('fiches', fichesParId);
}

function integrerFichesDuServeur(fichesServeur) {
  // UNE lecture et UNE écriture de la mémoire pour toutes les fiches reçues
  // (et non une par fiche : avec des milliers de fiches, le téléphone se figeait plusieurs minutes).
  var fichesParId = lireLocal('fiches', {});
  fichesServeur.forEach(function (ficheServeur) {
    var ficheLocale = fichesParId[ficheServeur.id];

    // Règle : si le téléphone a une modification PLUS RÉCENTE pas encore envoyée, on la garde.
    var modificationLocalePlusRecente = ficheLocale &&
      ficheLocale.etatEnvoi === 'a_envoyer' &&
      ficheLocale.modifieLe > ficheServeur.modifieLe;
    if (modificationLocalePlusRecente) return;

    if (ficheServeur.statut === 'SUPPRIMEE') {
      delete fichesParId[ficheServeur.id];
    } else {
      ficheServeur.etatEnvoi = 'envoyee';
      fichesParId[ficheServeur.id] = ficheServeur;
    }
  });
  ecrireLocal('fiches', fichesParId);
}

/** Met à jour la pastille d'état en haut de l'écran. */
function afficherEtatSynchro() {
  var bouton = document.getElementById('bouton-synchro');
  var enAttente = nombreDeFichesAEnvoyer();

  if (synchroEnCours) {
    bouton.textContent = '⟳ Envoi…';
  } else if (!navigator.onLine && !MODE_DEMO) {
    bouton.textContent = enAttente > 0 ? '⚠ Hors ligne · ' + enAttente : '⚠ Hors ligne';
  } else if (enAttente > 0) {
    bouton.textContent = '↑ ' + enAttente + ' à envoyer';
  } else {
    bouton.textContent = '✔ À jour';
  }
}

// Synchronisation automatique quand le réseau revient, et toutes les 5 minutes
window.addEventListener('online', function () { synchroniser(false); });
window.addEventListener('offline', afficherEtatSynchro);
setInterval(function () { synchroniser(false); }, 5 * 60 * 1000);
