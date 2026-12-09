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
  var changement = ecranVisible() !== idEcran;   // redessiner le même écran (synchronisation) ne remonte pas en haut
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

  if (changement) window.scrollTo(0, 0);
}

/**
 * Remplace le contenu d'une zone par du HTML, sans rien faire s'il n'a pas changé.
 * Sinon on garde ce que l'utilisateur avait sous les yeux : volets <details> ouverts ou fermés
 * (reconnus par le début de leur titre : « Hôpital A — 3 anomalies… » -> « Hôpital A »), champ en cours de saisie
 * et position dans la page.
 */
function remplacerContenu(zone, html) {
  if (zone.htmlAffiche === html) return;   // identique : on ne touche à rien
  var cleVolet = function (d) {
    var titre = d.querySelector('summary');
    if (!titre) return '';
    var texte = titre.textContent;
    var fin = texte.search(/ — |\(\d/);   // les compteurs qui suivent changent avec les données
    return (fin > 0 ? texte.slice(0, fin) : texte).replace(/[0-9]+/g, '#').trim();
  };
  var volets = {};
  zone.querySelectorAll('details').forEach(function (d) { volets[cleVolet(d)] = d.open; });
  var actif = document.activeElement;
  var champ = actif && actif.id && zone.contains(actif) ? { id: actif.id, debut: actif.selectionStart, fin: actif.selectionEnd } : null;
  var position = window.scrollY;

  zone.innerHTML = html;
  zone.htmlAffiche = html;

  zone.querySelectorAll('details').forEach(function (d) {
    var cle = cleVolet(d);
    if (Object.prototype.hasOwnProperty.call(volets, cle)) d.open = volets[cle];
  });
  if (champ && document.getElementById(champ.id)) {
    var nouveau = document.getElementById(champ.id);
    nouveau.focus();
    try { nouveau.setSelectionRange(champ.debut, champ.fin); } catch (e) { /* champ sans curseur (liste...) */ }
  }
  window.scrollTo(0, position);
}

/* ---------------------------------------------------------------------
 *  APRÈS UN RECHARGEMENT DE LA PAGE (geste « tirer pour actualiser » du navigateur, F5...)
 *  on retrouve l'écran, les filtres et la position où l'on était, au lieu de « Ma visite ».
 *  Gardé dans sessionStorage : propre à l'onglet, effacé quand on ferme l'application.
 * --------------------------------------------------------------------- */
var ECRANS_RETROUVABLES = ['ecran-choix', 'ecran-liste', 'ecran-tableau', 'ecran-admin'];

function sauverEtatEcran() {
  var agent = agentConnecte();
  if (!agent || ECRANS_RETROUVABLES.indexOf(ecranVisible()) < 0) return;
  try {
    sessionStorage.setItem('etatEcran', JSON.stringify({
      agent: agent.code, ecran: ecranVisible(), position: window.scrollY,
      choixEtablissement: choixEtablissement, choixTypeService: choixTypeService, choixDate: choixDate,
      filtreService: filtreService, filtreEtab: filtreEtab, filtreEtat: filtreEtat, filtreRecherche: filtreRecherche,
      tdbFiltres: tdbFiltres, tdbVueAnomalies: tdbVueAnomalies, adminOnglet: adminOnglet,
      tdbOnglet: tdbOnglet, tdbEtabFiche: tdbEtabFiche,   // onglet du tableau de bord (superviseur)
      tdbFiltresOnglets: tdbFiltresOnglets, tdbFiltresInitiaux: tdbFiltresInitiaux,   // filtres de chaque onglet
      filtresParDefautPour: filtresParDefautPour
    }));
  } catch (e) { /* stockage indisponible : on repartira de l'écran d'accueil */ }
}

function oublierEtatEcran() {
  try { sessionStorage.removeItem('etatEcran'); } catch (e) { /* rien */ }
}

/** Remet l'écran d'avant le rechargement. Renvoie false s'il n'y a rien à retrouver. */
function retrouverEtatEcran() {
  var etat = null;
  try { etat = JSON.parse(sessionStorage.getItem('etatEcran') || 'null'); } catch (e) { etat = null; }
  var agent = agentConnecte();
  if (!etat || etat.agent !== agent.code) return false;
  if (etat.ecran === 'ecran-choix' && !peutCreerFiche()) return false;
  if (etat.ecran === 'ecran-admin' && agent.role !== 'ADMIN') return false;
  choixEtablissement = etat.choixEtablissement || ''; choixTypeService = etat.choixTypeService === undefined ? null : etat.choixTypeService;
  choixDate = etat.choixDate || '';
  filtreService = etat.filtreService || ''; filtreEtab = etat.filtreEtab || []; filtreEtat = etat.filtreEtat || filtreEtat;
  filtreRecherche = etat.filtreRecherche || '';
  if (etat.tdbFiltres) tdbFiltres = { jours: etat.tdbFiltres.jours || '30', typeService: etat.tdbFiltres.typeService || '', etab: etat.tdbFiltres.etab || [] };
  tdbVueAnomalies = etat.tdbVueAnomalies || tdbVueAnomalies;
  tdbOnglet = etat.tdbOnglet || 'ANOMALIES';
  tdbEtabFiche = etat.tdbEtabFiche || '';
  tdbFiltresOnglets = etat.tdbFiltresOnglets || {};
  if (etat.tdbFiltresInitiaux) tdbFiltresInitiaux = etat.tdbFiltresInitiaux;
  tdbFiltresOnglets[tdbOnglet] = tdbFiltres;   // l'onglet affiché utilise les filtres retrouvés ci-dessus
  adminOnglet = etat.adminOnglet || 'AGENTS';
  filtresParDefautPour = etat.filtresParDefautPour || '';   // filtres choisis à la main : gardés
  if (etat.ecran === 'ecran-choix') afficherEcranChoix();
  if (etat.ecran === 'ecran-liste') afficherListe();
  if (etat.ecran === 'ecran-tableau') afficherTableauDeBord();
  if (etat.ecran === 'ecran-admin') ouvrirAdministration();
  // Le contenu arrive parfois un peu plus tard (tableau de bord, console) : on réessaie la position
  [100, 600, 1500].forEach(function (delai) {
    setTimeout(function () { if (window.scrollY < etat.position) window.scrollTo(0, etat.position); }, delai);
  });
  return true;
}

window.addEventListener('pagehide', sauverEtatEcran);
document.addEventListener('visibilitychange', function () { if (document.hidden) sauverEtatEcran(); });

/* ---------------------------------------------------------------------
 *  TIRER POUR ACTUALISER : en haut de l'écran, tirer vers le bas lance une SYNCHRONISATION
 *  (envoi des fiches + nouvelles données), sans recharger la page. Le geste du navigateur, qui
 *  rechargeait toute l'application, est désactivé dans style.css (overscroll-behavior-y).
 * --------------------------------------------------------------------- */
var tirerDepart = null;    // position du doigt au début du geste (null = pas de geste en cours)
var SEUIL_TIRER = 80;      // pixels à tirer pour déclencher

function indicateurTirer() {
  var bandeau = document.getElementById('tirer-actualiser');
  if (!bandeau) {
    bandeau = document.createElement('div');
    bandeau.id = 'tirer-actualiser';
    bandeau.setAttribute('aria-live', 'polite');
    document.body.appendChild(bandeau);
  }
  return bandeau;
}

document.addEventListener('touchstart', function (e) {
  // Seulement en haut de la page, avec un doigt, application ouverte, hors formulaire de saisie
  tirerDepart = (window.scrollY <= 0 && e.touches.length === 1 && agentConnecte() &&
                 ecranVisible() !== 'ecran-formulaire' && ecranVisible() !== 'ecran-connexion') ? e.touches[0].clientY : null;
}, { passive: true });

document.addEventListener('touchmove', function (e) {
  if (tirerDepart === null) return;
  var distance = e.touches[0].clientY - tirerDepart;
  var bandeau = indicateurTirer();
  bandeau.hidden = distance < 20;
  bandeau.textContent = distance >= SEUIL_TIRER ? '↻ Relâchez pour actualiser' : '↓ Tirez pour actualiser';
}, { passive: true });

document.addEventListener('touchend', function (e) {
  if (tirerDepart === null) return;
  var distance = e.changedTouches[0].clientY - tirerDepart;
  tirerDepart = null;
  var bandeau = indicateurTirer();
  if (distance >= SEUIL_TIRER) {
    bandeau.textContent = '↻ Actualisation…';
    setTimeout(function () { bandeau.hidden = true; }, 1200);
    synchroniser(true);   // envoie, reçoit, puis redessine l'écran (sans tout recharger)
  } else {
    bandeau.hidden = true;
  }
}, { passive: true });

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
  } else if (retrouverEtatEcran()) {
    // rechargement de la page : on reste où l'on était
  } else if (peutCreerFiche()) {
    afficherEcranChoix();
  } else {
    afficherTableauDeBord(); // un superviseur arrive directement sur le tableau de bord
  }
  verifierTypeServiceParDefaut();   // nouvel agent : choix obligatoire du type de service (choix.js)
}

/** Ouvre / ferme le menu ☰. */
function basculerMenu() {
  var menu = document.getElementById('menu');
  menu.hidden = !menu.hidden;
}

/**
 * Menu ☰ et liste des sections d'une fiche : toucher ailleurs (ou la touche Échap) les referme,
 * sans avoir à retoucher le bouton qui les a ouverts.
 */
function fermerLesMenusOuverts(cible) {
  var menus = [['menu', '[onclick="basculerMenu()"]'], ['liste-sections', '#bouton-sections']];
  menus.forEach(function (m) {
    var menu = document.getElementById(m[0]);
    if (!menu || menu.hidden) return;
    if (cible && (menu.contains(cible) || cible.closest(m[1]))) return;   // clic dans le menu ou sur son bouton
    menu.hidden = true;
    var bouton = document.querySelector(m[1]);
    if (bouton && bouton.hasAttribute('aria-expanded')) bouton.setAttribute('aria-expanded', 'false');
  });
}
document.addEventListener('click', function (e) { fermerLesMenusOuverts(e.target); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermerLesMenusOuverts(null); });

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
  var avaitUneVersion = !!navigator.serviceWorker.controller;   // faux au tout premier lancement
  navigator.serviceWorker.register('sw.js').then(function (inscription) {
    // Le navigateur ne cherche une nouvelle version qu'à l'ouverture d'une page. Une application
    // laissée ouverte (fréquent sur téléphone) ne la verrait jamais : on vérifie nous-mêmes
    // à chaque retour sur l'application et toutes les 30 minutes.
    var verifier = function () { if (navigator.onLine) inscription.update().catch(function () {}); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) verifier(); });
    setInterval(verifier, 30 * 60 * 1000);
  });
  // La nouvelle version a pris la main : ses fichiers sont prêts. On propose de recharger, sans le
  // faire d'office : une fiche en cours de saisie serait perdue.
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (avaitUneVersion) document.getElementById('bandeau-mise-a-jour').hidden = false;
  });
}

document.getElementById('bandeau-demo').hidden = !MODE_DEMO;
migrerNomenclature();   // données d'avant la v1.29 (stockage.js)

if (agentConnecte() && configuration()) {
  demarrerApplication();
  synchroniser(false);
} else {
  afficherEcranConnexion();
}
