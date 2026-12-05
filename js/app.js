/*
  =====================================================================
  DÉMARRAGE ET NAVIGATION
  =====================================================================
  Ce fichier est chargé en DERNIER. Il :
    1. enregistre le « service worker » (sw.js) qui permet d'ouvrir
       l'application sans Internet ;
    2. affiche l'écran de connexion, ou l'application si l'agent est
       déjà connecté ;
    3. gère le passage d'un écran à l'autre.
  =====================================================================
*/

/** Affiche un écran (une <section>) et cache tous les autres. */
function afficherEcran(idEcran) {
  document.querySelectorAll('.ecran').forEach(function (ecran) {
    ecran.hidden = (ecran.id !== idEcran);
  });

  // Met en évidence le bon onglet dans la barre du bas
  var ongletActif = {
    'ecran-choix': 'onglet-choix', 'ecran-formulaire': 'onglet-choix',
    'ecran-liste': 'onglet-liste', 'ecran-detail': 'onglet-liste',
    'ecran-tableau': 'onglet-tableau'
  }[idEcran];
  document.querySelectorAll('#barre-bas button').forEach(function (bouton) {
    bouton.classList.toggle('actif', bouton.id === ongletActif);
  });

  // Le tableau de bord et la console d'administration utilisent toute la largeur sur un ordinateur
  document.body.classList.toggle('vue-large', idEcran === 'ecran-tableau' || idEcran === 'ecran-admin');

  window.scrollTo(0, 0);
}

/** Nom de l'écran visible actuellement (ex. 'ecran-liste'). */
function ecranVisible() {
  var visible = document.querySelector('.ecran:not([hidden])');
  return visible ? visible.id : '';
}

/**
 * Après une synchronisation, redessine l'écran visible pour montrer les nouvelles données.
 * On ne touche JAMAIS au formulaire en cours de saisie (l'agent perdrait ce qu'il tape).
 */
function rafraichirEcranCourant() {
  var ecran = ecranVisible();
  if (ecran === 'ecran-liste') afficherListe();
  if (ecran === 'ecran-tableau') rafraichirTableauDeBord();
  if (ecran === 'ecran-choix') afficherServices();
}

/** Prépare l'application une fois l'agent connecté. */
function demarrerApplication() {
  var agent = agentConnecte();
  var config = configuration();

  document.getElementById('titre-application').textContent = config.params.nomApplication;
  document.getElementById('nom-agent').textContent = agent.nom + ' · ' + agent.role;
  document.getElementById('barre-haut').hidden = false;
  document.getElementById('barre-bas').hidden = false;
  document.getElementById('onglet-choix').hidden = !peutCreerFiche(); // pas d'onglet « Nouvelle fiche » pour un superviseur
  document.getElementById('menu-admin').hidden = agent.role !== 'ADMIN';  // console d'administration
  // Libellés de la barre du bas selon le rôle
  document.querySelector('#onglet-liste span').textContent = estSuperviseur() ? 'Fiches' : 'Mes fiches';
  document.getElementById('info-version').textContent = 'Version ' + CONFIG.VERSION_APPLICATION;
  afficherEtatSynchro();

  // Une saisie a-t-elle été interrompue (application fermée en plein formulaire) ?
  var ficheEnCours = lireLocal('ficheEnCours', null);
  if (ficheEnCours) {
    ficheCourante = ficheEnCours;
    ficheModifiee = true;
    dessinerFormulaire();
    afficherMessage('Votre saisie en cours a été retrouvée.');
  } else if (peutCreerFiche()) {
    afficherEcranChoix();
  } else {
    afficherTableauDeBord(); // un superviseur arrive directement sur le tableau de bord
  }
}

/** Ouvre / ferme le menu ☰. */
function basculerMenu() {
  var menu = document.getElementById('menu');
  menu.hidden = !menu.hidden;
}

/* ---------- Installation sur l'écran d'accueil (Android / Chrome) ---------- */

var demandeInstallation = null;
window.addEventListener('beforeinstallprompt', function (evenement) {
  evenement.preventDefault();            // on garde la demande pour plus tard
  demandeInstallation = evenement;
  document.getElementById('bouton-installer').hidden = false;
});

function installerApplication() {
  if (demandeInstallation) {
    demandeInstallation.prompt();
    demandeInstallation = null;
    document.getElementById('bouton-installer').hidden = true;
  }
}

/* ---------- Démarrage ---------- */

// Le service worker met les fichiers de l'application en mémoire pour un usage hors ligne.
// (Il ne fonctionne qu'en HTTPS, par exemple sur GitHub Pages.)
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js');
}

document.getElementById('bandeau-demo').hidden = !MODE_DEMO;

if (agentConnecte() && configuration()) {
  demarrerApplication();
  synchroniser(false);
} else {
  afficherEcranConnexion();
}
