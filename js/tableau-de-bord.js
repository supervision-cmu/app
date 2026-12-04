/*
  =====================================================================
  ÉCRAN « TABLEAU DE BORD » (affichage)
  =====================================================================
  Les CHIFFRES sont calculés par calculerTableauDeBord()
  (fichier calcul-tableau-de-bord.js).
  Ce fichier-ci se contente de les AFFICHER.

  BUT PRINCIPAL : le SUIVI DES DYSFONCTIONNEMENTS (anomalies).
    - un AGENT suit les anomalies de son périmètre (son établissement, tous services,
      colonne Etablissements de l'onglet Agents) ;
    - un SUPERVISEUR suit les anomalies de tous les centres.

  D'où viennent les chiffres ? TOUJOURS d'un calcul fait sur le téléphone, sur :
    - les DONNÉES DU SERVEUR (action « donneesTableau ») : toutes les fiches que
      l'utilisateur a le droit de voir, sous une forme compacte. Elles sont gardées
      sur le téléphone (IndexedDB) ; ensuite, le serveur n'envoie plus que ce qui a changé ;
    - PLUS les fiches du téléphone, même pas encore envoyées.
    Avec ou sans réseau, les chiffres sont donc complets et tiennent compte des
    dernières saisies. Le réseau ne sert qu'à recevoir les fiches des collègues.
    Mode démo : calcul sur les fiches du téléphone.

  Rubriques affichées, dans l'ordre :
    1. suivi des anomalies (ouvertes / résolues)   2. alertes de suivi (visites, synchros)
    3. chiffres clés   4. utilisation de la CMU et prestations   5. conformité
    6. équipements     7. par établissement   8. activité des agents (superviseurs)   9. évolution
  =====================================================================
*/

// Filtres choisis (gardés quand on change d'écran). '' = tous.
var tdbFiltres = { jours: '30', service: '', etab: '', agent: '' };
var tdbDernierResultat = null;   // dernier tableau affiché
var tdbTexteSource = '';         // phrase indiquant d'où viennent les chiffres
var tdbGravite = 'CRITIQUE';       // liste affichée : 'CRITIQUE', 'IMPORTANT', 'INFO', 'REMONTER' ou '' (toutes)
var tdbToutAfficher = false;       // false = les 10 premières anomalies seulement

/** Ouvre l'écran : calcul IMMÉDIAT avec ce que le téléphone a déjà, puis mise à jour depuis le serveur. */
async function afficherTableauDeBord() {
  afficherEcran('ecran-tableau');
  // L'agent voit son établissement, sans filtres ; le superviseur voit ce qu'il y a « À traiter »
  document.getElementById('ecran-tableau').innerHTML =
    (estSuperviseur() ? '<h2>À traiter</h2>' + htmlFiltresTableau() : '') +
    '<div id="tdb-contenu"><p class="petit">Calcul en cours…</p></div>';
  await chargerDonneesGardees();
  calculerEtAfficher();
  actualiserDonneesTableau();
}

/** Après une synchronisation : les fiches du téléphone ont pu changer, celles du serveur aussi. */
function rafraichirTableauDeBord() {
  calculerEtAfficher();
  actualiserDonneesTableau();
}

/* ---------------------------------------------------------------------
 *  LES DONNÉES : celles du serveur (gardées sur le téléphone) + les fiches du téléphone
 * --------------------------------------------------------------------- */
var tdbDonnees;                    // données du serveur gardées sur le téléphone (undefined = pas encore lues)
var tdbFichesServeur = [];         // les mêmes, sous forme de fiches (refait seulement quand elles changent)
var tdbEtatReseau = '';            // '' = à jour ; sinon « Actualisation en cours… », « Hors ligne. »...
var tdbActualisationEnCours = false;

/** Lit (une seule fois) les données du serveur gardées sur le téléphone. */
async function chargerDonneesGardees() {
  if (tdbDonnees !== undefined || MODE_DEMO || !agentConnecte()) return;
  var codeAgent = agentConnecte().code;
  var gardees = null;
  try { gardees = await lireGrand('donneesTableau'); } catch (e) { /* stockage indisponible : on fera sans */ }
  // Déconnexion pendant la lecture : on ne remet rien en mémoire
  if (!agentConnecte() || agentConnecte().code !== codeAgent || tdbDonnees !== undefined) return;
  // Données d'un autre utilisateur (téléphone prêté) : on les ignore
  if (gardees && gardees.agentCode !== codeAgent) gardees = null;
  tdbDonnees = gardees;
  tdbFichesServeur = fichesDepuisDonnees(tdbDonnees);
}

/**
 * Demande au serveur ce qui a changé depuis la dernière fois, et l'ajoute aux données gardées.
 * Appelée à l'ouverture du tableau de bord, et après CHAQUE synchronisation réussie (synchronisation.js),
 * même sur un autre écran : les données sont ainsi prêtes pour une consultation hors connexion.
 */
async function actualiserDonneesTableau() {
  if (MODE_DEMO || tdbActualisationEnCours) return;
  var session = lireLocal('session', null);
  if (!session) return;
  var codeAgent = session.agent.code;          // pour reconnaître une déconnexion pendant l'attente
  tdbActualisationEnCours = true;
  await chargerDonneesGardees();               // sans elles, on rechargerait tout à chaque fois
  if (!navigator.onLine) {
    tdbActualisationEnCours = false;
    tdbEtatReseau = 'Hors ligne. ';
    if (ecranVisible() === 'ecran-tableau') redessinerTableau();
    return;
  }
  tdbEtatReseau = 'Actualisation en cours… ';
  if (ecranVisible() === 'ecran-tableau') redessinerTableau();
  try {
    // 5 minutes de marge : une fiche écrite pendant notre dernière lecture n'est pas perdue
    var depuis = tdbDonnees ? new Date(Date.parse(tdbDonnees.horodatage) - 5 * 60000).toISOString() : '';
    var reponse = await appelerServeur({ action: 'donneesTableau', code: codeAgent, jeton: session.jeton, depuis: depuis }, 60);
    if (!reponse.ok) throw new Error(reponse.erreur);
    var anciennes = tdbDonnees;
    // Signature différente (format, périmètre, questions utiles ou leur type, JOURS_TABLEAU,
    // rechargement forcé) : les données gardées ne valent plus, on recharge tout.
    // Les anciennes restent utilisées tant que les nouvelles ne sont pas arrivées.
    if (anciennes && reponse.signature !== anciennes.signature) {
      reponse = await appelerServeur({ action: 'donneesTableau', code: codeAgent, jeton: session.jeton, depuis: '' }, 60);
      if (!reponse.ok) throw new Error(reponse.erreur);
      anciennes = null;
    }
    // Déconnexion (ou autre utilisateur) pendant l'attente : cette réponse ne le concerne pas
    if (!agentConnecte() || agentConnecte().code !== codeAgent) { tdbActualisationEnCours = false; return; }
    tdbDonnees = fusionnerDonnees(anciennes, reponse);
    if (reponse.fiches.length > 0 || reponse.complet) tdbFichesServeur = fichesDepuisDonnees(tdbDonnees);
    try { await ecrireGrand('donneesTableau', tdbDonnees); } catch (e) { /* pas de copie : seul l'hors-ligne en pâtit */ }
    tdbEtatReseau = '';
  } catch (erreur) {
    tdbEtatReseau = 'Serveur injoignable (' + erreur.message + '). ';
  }
  tdbActualisationEnCours = false;
  if (ecranVisible() === 'ecran-tableau') calculerEtAfficher();
}

/** Ajoute la réponse du serveur aux données gardées (nouvelles fiches, modifiées, supprimées). */
function fusionnerDonnees(ancien, reponse) {
  var donnees = ancien || { agentCode: agentConnecte().code, fiches: {}, noms: {} };
  donnees.horodatage = reponse.horodatage;
  donnees.colonnes = reponse.colonnes;
  donnees.signature = reponse.signature;
  donnees.agents = reponse.agents;
  donnees.contacts = reponse.contacts;
  Object.keys(reponse.noms).forEach(function (code) { donnees.noms[code] = reponse.noms[code]; });
  reponse.fiches.forEach(function (ligne) {
    if (ligne[6] === 'S') delete donnees.fiches[ligne[0]];   // fiche supprimée sur le serveur
    else donnees.fiches[ligne[0]] = ligne;                   // nouvelle ou modifiée (même id = remplacée)
  });
  // On oublie les fiches devenues trop anciennes (paramètre JOURS_TABLEAU du Sheet)
  var limite = tdbDateMoinsJours(aujourdhui(), configuration().params.joursTableau || 365);
  Object.keys(donnees.fiches).forEach(function (id) {
    if (donnees.fiches[id][1] < limite) delete donnees.fiches[id];
  });
  return donnees;
}

/**
 * Transforme les fiches COMPACTES du serveur en fiches normales (même forme que celles du téléphone).
 * Compacte : [id, dateVisite, etabCode, serviceCode, agentCode, modifieLe, statut, n°colonne, valeur, ...]
 */
function fichesDepuisDonnees(donnees) {
  if (!donnees) return [];
  var config = configuration();
  var questions = {}, etabs = {}, services = {};
  config.questions.forEach(function (q) { questions[q.id] = q; });
  config.etablissements.forEach(function (e) { etabs[e.code] = e.nom; });
  config.services.forEach(function (s) { services[s.code] = s.nom; });
  return Object.keys(donnees.fiches).map(function (id) {
    var l = donnees.fiches[id];
    var reponses = {};
    for (var i = 7; i < l.length; i += 2) {
      var idQuestion = donnees.colonnes[l[i]];
      reponses[idQuestion] = reponseDepuisCompacte(l[i + 1], questions[idQuestion]);
    }
    return { id: l[0], dateVisite: l[1], etabCode: l[2], etabNom: etabs[l[2]] || l[2],
             serviceCode: l[3], serviceNom: services[l[3]] || l[3],
             agentCode: l[4], agentNom: donnees.noms[l[4]] || l[4],
             modifieLe: l[5], statut: 'VALIDEE', reponses: reponses };
  });
}

/** Inverse de valeurCompacte (serveur, fichier 7_TableauDeBord) : 5 -> { valeur: 'OUI', nombre: 5 }. */
function reponseDepuisCompacte(valeur, q) {
  if (q && q.type === 'OUI_NON_NOMBRE' && valeur !== 'NON') {
    return { valeur: 'OUI', nombre: valeur === 'OUI' ? '' : valeur };
  }
  return { valeur: valeur };
}

/**
 * Les fiches du calcul = celles du serveur + celles du téléphone.
 * Pour une même fiche, la version la plus récente gagne (le téléphone peut avoir une
 * modification pas encore envoyée). Brouillons exclus ; périmètre strict (voir liste.js).
 */
function fichesDuTableau() {
  var parId = {};
  tdbFichesServeur.forEach(function (f) { parId[f.id] = f; });
  toutesLesFiches().forEach(function (f) {
    if (f.statut === 'BROUILLON') return;
    var connue = parId[f.id];
    if (connue && connue.modifieLe > f.modifieLe) return;    // le serveur a une version plus récente
    if (f.statut === 'SUPPRIMEE') delete parId[f.id];
    else parId[f.id] = f;
  });
  return Object.keys(parId).map(function (id) { return parId[id]; })
    .filter(function (f) { return ficheDansMonPerimetre(f, true); });
}

/** Calcule les chiffres (même calcul que le serveur) et les affiche. Rapide : pas de réseau. */
function calculerEtAfficher() {
  var fiches = fichesDuTableau();
  // Agents : la liste complète du serveur (superviseurs), sinon ceux des fiches
  var agents = (tdbDonnees && tdbDonnees.agents.length) ? tdbDonnees.agents : agentsDesFiches(fiches);
  var tableau = calculerTableauDeBord({
    fiches: fiches,
    config: configuration(),
    filtres: { jours: Number(tdbFiltres.jours), service: tdbFiltres.service, etab: tdbFiltres.etab, agent: tdbFiltres.agent },
    aujourdhui: aujourdhui(),
    agents: agents,
    contacts: tdbDonnees ? tdbDonnees.contacts : null   // connu du serveur seulement : alerte SYNCHRO
  });
  dessinerTableau(tableau, texteSourceTableau());
}

function agentsDesFiches(fiches) {
  var agents = {};
  fiches.forEach(function (f) { agents[f.agentCode] = { code: f.agentCode, nom: f.agentNom }; });
  return Object.keys(agents).map(function (c) { return agents[c]; });
}

/** La phrase sous le titre : d'où viennent les chiffres, et de quand. */
function texteSourceTableau() {
  if (MODE_DEMO) return 'Démonstration : calcul sur les fiches de ce téléphone.';
  var texte = tdbEtatReseau;
  if (tdbDonnees) texte += 'Fiches du serveur reçues le ' + dateHeureLisible(tdbDonnees.horodatage);
  else texte += 'Pas encore de données du serveur : fiches de ce téléphone seulement (' + configuration().params.joursHistorique + ' derniers jours)';
  var nonEnvoyees = nombreDeFichesAEnvoyer();
  if (nonEnvoyees) texte += ', plus ' + nonEnvoyees + ' fiche(s) de ce téléphone pas encore envoyée(s)';
  return texte + '.';
}


/* ---------------------------------------------------------------------
 *  FILTRES
 * --------------------------------------------------------------------- */

function htmlFiltresTableau() {
  var config = configuration();
  var html = '<div class="filtres">';

  html += '<select onchange="changerFiltreTableau(\'jours\', this.value)">' +
    optionTdb('7', '7 derniers jours', tdbFiltres.jours) +
    optionTdb('30', '30 derniers jours', tdbFiltres.jours) +
    optionTdb('90', '90 derniers jours', tdbFiltres.jours) +
    optionTdb('365', '12 derniers mois', tdbFiltres.jours) +
    optionTdb('36500', 'Depuis le début', tdbFiltres.jours) + '</select>';

  html += '<select onchange="changerFiltreTableau(\'service\', this.value)">' + optionTdb('', 'Tous les services', tdbFiltres.service);
  config.services.forEach(function (s) { html += optionTdb(s.code, s.nom, tdbFiltres.service); });
  html += '</select>';

  html += '<select onchange="changerFiltreTableau(\'etab\', this.value)">' + optionTdb('', 'Tous les établissements', tdbFiltres.etab);
  config.etablissements.slice().sort(function (a, b) { return a.nom.localeCompare(b.nom); })
    .forEach(function (e) { html += optionTdb(e.code, e.nom, tdbFiltres.etab); });
  html += '</select>';

  return html + '</div>';
}

function optionTdb(valeur, libelle, valeurChoisie) {
  return '<option value="' + echapper(valeur) + '"' + (valeur === valeurChoisie ? ' selected' : '') + '>' + echapper(libelle) + '</option>';
}

function changerFiltreTableau(nom, valeur) {
  tdbFiltres[nom] = valeur;
  calculerEtAfficher();   // les données sont déjà sur le téléphone : recalcul immédiat, sans réseau
}


/* ---------------------------------------------------------------------
 *  AFFICHAGE DU TABLEAU (toutes les rubriques)
 * --------------------------------------------------------------------- */

function dessinerTableau(t, texteSource) {
  tdbDernierResultat = t;
  tdbTexteSource = texteSource;
  // D'où viennent les chiffres, et de quand : en haut pour le superviseur, en bas pour l'agent
  var source =
    '<p class="petit source-tableau">' + echapper(texteSource) +
    ' Période : ' + dateLisible(t.periode.debut) + ' au ' + dateLisible(t.periode.fin) + '. ' +
    '<button class="lien-commentaire" onclick="afficherTableauDeBord()">↻ Actualiser</button>' +
    ' · <button class="lien-commentaire" onclick="exporterCsv()">⬇ Exporter les fiches du téléphone (CSV)</button></p>';
  var html = '';

  if (estSuperviseur()) {
    html += source + htmlTableauSuperviseur(t);
    html += '<div class="grille-tableau">' + htmlIndicateursParFamille(t.indicateurs) + '</div>';
    html += htmlEquipements(t.equipements);
  } else {
    html += htmlTableauAgent(t) + source;
  }
  document.getElementById('tdb-contenu').innerHTML = html;
}

/* --- AGENT : « Mon établissement » --- */

/**
 * L'écran de l'agent : trois compteurs (critiques, importants, à suivre) qui servent d'onglets,
 * la liste des problèmes ouverts de la gravité choisie (les plus anciens d'abord),
 * le décompte par service et les problèmes réglés.
 */
function htmlTableauAgent(t) {
  var ouvertes = t.anomalies.ouvertes;
  if (['CRITIQUE', 'IMPORTANT', 'INFO'].indexOf(tdbGravite) < 0) tdbGravite = 'CRITIQUE';
  var config = configuration();
  var noms = (agentConnecte().etablissements || []).map(function (code) {
    var e = trouver(config.etablissements, 'code', code);
    return e ? e.nom : code;
  });

  var html = '<div class="accueil-entete"><span class="petit">Mon établissement</span>' +
    '<strong>' + echapper(noms.join(', ') || 'Mes fiches') + '</strong></div>';

  // Les trois compteurs-onglets
  var niveaux = [['CRITIQUE', 'critique', 'critiques'], ['IMPORTANT', 'important', 'importants'], ['INFO', 'à suivre', 'à suivre']];
  html += '<div class="onglets-gravite">';
  niveaux.forEach(function (n) {
    var nombre = ouvertes.filter(function (x) { return x.niveau === n[0]; }).length;
    html += '<button class="onglet-gravite niveau-' + n[0].toLowerCase() + (tdbGravite === n[0] ? ' actif' : '') + '" ' +
      'onclick="tdbGravite = \'' + n[0] + '\'; redessinerTableau()"><strong>' + nombre + '</strong><span>' + (nombre > 1 ? n[2] : n[1]) + '</span></button>';
  });
  html += '</div>';

  // La liste de la gravité choisie, les plus anciennes d'abord
  var liste = ouvertes.filter(function (x) { return x.niveau === tdbGravite; })
    .sort(function (a, b) { return b.jours - a.jours; });
  var titres = { CRITIQUE: 'Critiques', IMPORTANT: 'Importants', INFO: 'À suivre' };
  html += '<h3 class="surtitre">' + titres[tdbGravite] + ', les plus anciens d\'abord</h3>';
  if (liste.length === 0) {
    html += '<p class="conforme">✔ Rien en ce moment.</p>';
  } else {
    html += '<div class="liste-compacte">';
    // Plusieurs établissements : on précise lequel sur chaque ligne
    liste.forEach(function (x) { html += htmlLigneAnomalie(x, noms.length > 1); });
    html += '</div>';
  }

  // Par service : critiques / importants / à suivre
  var parService = {};
  var services = [];
  ouvertes.forEach(function (x) {
    if (!parService[x.serviceNom]) { parService[x.serviceNom] = { CRITIQUE: 0, IMPORTANT: 0, INFO: 0 }; services.push(x.serviceNom); }
    parService[x.serviceNom][x.niveau]++;
  });
  if (services.length > 0) {
    html += '<h3 class="surtitre">Par service</h3><div class="carte"><table class="par-service">' +
      '<tr><th></th><th class="nombre niveau-critique">Crit.</th><th class="nombre niveau-important">Imp.</th><th class="nombre">À suivre</th></tr>';
    services.forEach(function (s) {
      var c = parService[s];
      html += '<tr><td>' + echapper(s) + '</td><td class="nombre niveau-critique">' + c.CRITIQUE + '</td>' +
        '<td class="nombre niveau-important">' + c.IMPORTANT + '</td><td class="nombre">' + c.INFO + '</td></tr>';
    });
    html += '</table></div>';
  }

  // Ce qui a été réglé : ça montre que les constats servent à quelque chose
  var reglees = t.anomalies.resolues;
  if (reglees.length > 0) {
    html += '<details class="carte reglees"><summary>✔ ' + reglees.length + ' point' + (reglees.length > 1 ? 's' : '') +
      ' réglé' + (reglees.length > 1 ? 's' : '') + ' ces 30 derniers jours</summary><ul>';
    reglees.forEach(function (x) {
      html += '<li>' + echapper(x.message) + ' <span class="petit">· ' + echapper(x.serviceNom) + ' · ' + dateLisible(x.fin).substring(0, 5) + '</span></li>';
    });
    html += '</ul></details>';
  }
  return html;
}

/** Une ligne compacte : problème, service (et ce qui a été fait sur place), ancienneté. */
function htmlLigneAnomalie(x, avecEtablissement) {
  var fiche = x.ficheId ? lireFiche(x.ficheId) : null;
  var sousTitre = (avecEtablissement ? x.etabNom + ' · ' : '') + x.serviceNom + (x.action ? ' · ' + x.action.toLowerCase() : '');
  return '<button class="ligne-anomalie niveau-' + x.niveau.toLowerCase() + '"' +
    (fiche ? ' onclick="ouvrirDetail(\'' + echapper(x.ficheId) + '\')"' : ' disabled') + '>' +
    '<span class="texte-service"><strong>' + echapper(x.message) + '</strong><span class="petit">' + echapper(sousTitre) + '</span></span>' +
    '<span class="anciennete">' + x.jours + ' j</span></button>';
}


/* --- SUPERVISEUR : « À traiter » et vue du réseau --- */

/**
 * L'écran du superviseur, centré sur les établissements (jamais sur les agents) :
 *  - quatre compteurs : critiques, importantes, établissements sans fiche récente, critiques à remonter ;
 *  - la liste « À traiter » de la gravité choisie, les plus anciennes d'abord ;
 *  - la vue du réseau : chiffres, tableau des établissements, couverture.
 * Sur un ordinateur, la liste et la vue du réseau sont côte à côte.
 */
function htmlTableauSuperviseur(t) {
  var a = t.anomalies;
  var critiques = a.ouvertes.filter(function (x) { return x.niveau === 'CRITIQUE'; });
  var importantes = a.ouvertes.filter(function (x) { return x.niveau === 'IMPORTANT'; });
  var aRemonter = critiques.filter(function (x) { return x.jours > 7; });
  var sansFiche = t.parEtablissement.filter(function (e) { return !e.derniereVisite || joursDepuis(e.derniereVisite) > 14; });

  var html = '<div class="compteurs">' +
    compteur(critiques.length, 'critiques', 'CRITIQUE', 'critique') +
    compteur(importantes.length, 'importantes', 'IMPORTANT', 'importante') +
    '<a class="compteur" href="#couverture"><strong>' + sansFiche.length + '</strong><span>sans fiche récente</span></a>' +
    compteur(aRemonter.length, 'à remonter', 'REMONTER', '') +
    '</div>';

  html += '<div class="grille-superviseur"><section>' + htmlATraiter(t, aRemonter) + '</section>' +
    '<section>' + htmlReseau(t, sansFiche) + '</section></div>';
  return html;
}

/** Un compteur cliquable : choisit la liste affichée dessous. */
function compteur(nombre, libelle, gravite, classe) {
  return '<button class="compteur ' + classe + (tdbGravite === gravite ? ' actif' : '') + '" ' +
    'onclick="tdbGravite = \'' + gravite + '\'; tdbToutAfficher = false; redessinerTableau()">' +
    '<strong>' + nombre + '</strong><span>' + libelle + '</span></button>';
}

/** La liste « À traiter » : cartes des anomalies ouvertes, les plus anciennes d'abord. */
function htmlATraiter(t, aRemonter) {
  var liste = tdbGravite === 'REMONTER' ? aRemonter
    : t.anomalies.ouvertes.filter(function (x) { return !tdbGravite || x.niveau === tdbGravite; });
  liste = liste.slice().sort(function (a, b) { return b.jours - a.jours; });

  var puces = [['CRITIQUE', 'Critiques'], ['IMPORTANT', 'Importantes'], ['', 'Tout']];
  var html = '<div class="puces">';
  puces.forEach(function (p) {
    html += '<button class="puce' + (tdbGravite === p[0] ? ' active' : '') + '" onclick="tdbGravite = \'' + p[0] + '\'; tdbToutAfficher = false; redessinerTableau()">' + p[1] + '</button>';
  });
  html += '</div>';

  if (liste.length === 0) return html + '<p class="conforme">✔ Rien à traiter dans cette liste.</p>';
  var visibles = tdbToutAfficher ? liste : liste.slice(0, 10);
  visibles.forEach(function (x) {
    var fiche = x.ficheId ? lireFiche(x.ficheId) : null;
    html += '<article class="carte-a-traiter niveau-' + x.niveau.toLowerCase() + '">' +
      '<div class="ligne-visite"><span class="etiquette-niveau niveau-' + x.niveau.toLowerCase() + '">' +
      (x.niveau === 'CRITIQUE' ? 'CRITIQUE' : x.niveau === 'IMPORTANT' ? 'IMPORTANT' : 'À SUIVRE') + ' · ouverte depuis ' + x.jours + ' j</span>' +
      (x.nbConstats >= 3 ? '<span class="etiquette-recurrent">RÉCURRENT</span>' : '') + '</div>' +
      '<strong class="titre-carte">' + echapper(x.message) + '</strong>' +
      '<span>' + echapper(x.etabNom) + ' · ' + echapper(x.serviceNom) + '</span>' +
      '<span class="petit">Constatée ' + x.nbConstats + ' fois · dernière le ' + dateLisible(x.derniereConstatation).substring(0, 5) +
      (x.action ? ' · sur place : ' + echapper(x.action.toLowerCase()) : '') + '</span>' +
      (x.niveau === 'CRITIQUE' && x.jours > 7 ? '<span class="a-remonter">À remonter au district</span>' : '') +
      (fiche ? '<button class="bouton" onclick="ouvrirDetail(\'' + echapper(x.ficheId) + '\')">Voir la dernière fiche</button>' : '') +
      '</article>';
  });
  if (liste.length > visibles.length) {
    html += '<button class="bouton" onclick="tdbToutAfficher = true; redessinerTableau()">Afficher les ' + (liste.length - visibles.length) + ' suivantes</button>';
  }
  return html;
}

/** La vue du réseau : chiffres de la période, établissements, couverture, incidents. */
function htmlReseau(t, sansFiche) {
  var a = t.anomalies;
  var avecFiches = t.parEtablissement.filter(function (e) { return e.nbFiches > 0; }).length;
  var html = '<div class="chiffres-reseau">' +
    '<div><strong>' + a.resume.nouvelles + '</strong><span>nouvelles sur la période</span></div>' +
    '<div><strong>' + (a.resolues.length ? mediane(a.resolues.map(function (x) { return x.jours; })) + ' j' : '–') + '</strong>' +
    '<span>délai médian de levée (' + a.resolues.length + ' levées)</span></div>' +
    '<div><strong>' + avecFiches + ' / ' + t.parEtablissement.length + '</strong><span>établissements avec fiches</span></div>' +
    '</div>';

  // Établissements : les critiques d'abord, puis les importantes rapportées au nombre de fiches
  var lignes = t.parEtablissement.map(function (e) {
    var ouvertes = a.ouvertes.filter(function (x) { return x.etabCode === e.code; });
    var crit = ouvertes.filter(function (x) { return x.niveau === 'CRITIQUE'; });
    var imp = ouvertes.filter(function (x) { return x.niveau === 'IMPORTANT'; }).length;
    return { e: e, crit: crit, parFiche: e.nbFiches ? imp / e.nbFiches : null };
  }).sort(function (x, y) { return y.crit.length - x.crit.length || (y.parFiche || 0) - (x.parFiche || 0); });

  html += '<div class="carte"><h3>Établissements</h3><div class="defilement"><table>' +
    '<tr><th>Établissement</th><th>Critiques</th><th class="nombre">Importantes par fiche</th><th class="nombre">Fiches</th><th class="nombre">Conformité</th></tr>';
  lignes.forEach(function (l) {
    html += '<tr><td><strong>' + echapper(l.e.nom) + '</strong></td>' +
      '<td>' + (l.crit.length ? '<strong class="non-conforme">' + l.crit.length + ' · ' + echapper(l.crit[0].message) + '</strong>' : '0') + '</td>' +
      '<td class="nombre">' + (l.parFiche === null ? '–' : l.parFiche.toFixed(1).replace('.', ',')) + '</td>' +
      '<td class="nombre">' + l.e.nbFiches + '</td>' +
      '<td class="nombre">' + (l.e.conformite === null ? '–' : l.e.conformite + ' % <span class="petit">(' + l.e.nbFiches + ')</span>') + '</td></tr>';
  });
  html += '</table></div></div>';

  // Couverture : les établissements dont on n'a pas de fiche depuis plus de 14 jours
  html += '<div class="carte" id="couverture"><h3>Couverture</h3>' +
    '<p>' + avecFiches + ' établissement' + (avecFiches > 1 ? 's' : '') + ' sur ' + t.parEtablissement.length + ' ont envoyé des fiches sur la période.</p>';
  sansFiche.forEach(function (e) {
    html += '<div class="ligne-couverture"><span><strong>' + echapper(e.nom) + '</strong><br><span class="petit">' +
      (e.derniereVisite ? 'dernière fiche le ' + dateLisible(e.derniereVisite) : 'aucune fiche') + '</span></span>' +
      '<span class="a-relancer">à relancer</span></div>';
  });
  html += '</div>';

  // Incidents (règles de suivi EVENEMENT) de la période
  if (a.incidents.length > 0) {
    html += '<details class="carte"><summary><strong>Incidents de la période (' + a.incidents.length + ')</strong></summary><ul class="liste-anomalies">';
    a.incidents.forEach(function (x) { html += htmlIncident(x); });
    html += '</ul></details>';
  }
  return html;
}

/** Médiane d'une liste de nombres : moins sensible qu'une moyenne à un cas très long. */
function mediane(nombres) {
  var tries = nombres.slice().sort(function (a, b) { return a - b; });
  var milieu = Math.floor(tries.length / 2);
  return tries.length % 2 ? tries[milieu] : Math.round((tries[milieu - 1] + tries[milieu]) / 2);
}

/** Un groupe d'incidents (suivi EVENEMENT) : combien de jours, sur combien de visites, total, dates. */
function htmlIncident(x) {
  var details = x.nbIncidents + ' jour' + (x.nbIncidents > 1 ? 's' : '') + ' sur ' + x.nbVisites + ' visite' + (x.nbVisites > 1 ? 's' : '') +
    (x.total ? ' · ' + x.total.toLocaleString('fr-FR') + ' au total' : '') +
    ' · dernier le ' + dateLisible(x.dernier);
  var dates = x.dates.map(function (d) { return dateLisible(d).substring(0, 5); }).join(', ');
  return '<li class="anomalie niveau-' + echapper(x.niveau.toLowerCase()) + '">' +
    etiquetteNiveau(x.niveau) + ' <strong>' + echapper(x.message) + '</strong> · ' + echapper(x.serviceNom) +
    (x.recurrent ? ' <span class="etiquette-recurrent">⟳ RÉCURRENT</span>' : '') +
    '<div class="petit">' + echapper(details) + '</div>' +
    '<div class="petit">Dates : ' + echapper(dates) + '</div></li>';
}

/** « ✖ CRITIQUE », « ⚠ IMPORTANT », « ℹ À SUIVRE » : la couleur est toujours accompagnée d'un symbole et d'un mot. */
function etiquetteNiveau(niveau) {
  var texte = niveau === 'CRITIQUE' ? '✖ CRITIQUE' : niveau === 'INFO' ? 'ℹ À SUIVRE' : '⚠ IMPORTANT';
  return '<span class="etiquette-niveau niveau-' + echapper(niveau.toLowerCase()) + '">' + texte + '</span>';
}

/** Redessine avec les mêmes chiffres (changement d'affichage, sans nouveau calcul). */
function redessinerTableau() {
  if (tdbDernierResultat) dessinerTableau(tdbDernierResultat, texteSourceTableau());
}

/* --- 3. Indicateurs RATIO (barres en %) et TOTAL (tableau), regroupés par famille --- */
function htmlIndicateursParFamille(indicateurs) {
  var familles = [];
  var parFamille = {};
  indicateurs.forEach(function (i) {
    if (!parFamille[i.famille]) { parFamille[i.famille] = []; familles.push(i.famille); }
    parFamille[i.famille].push(i);
  });

  var html = '';
  familles.forEach(function (famille) {
    html += '<div class="carte"><h3>' + echapper(famille) + '</h3>';
    var totaux = '';
    parFamille[famille].forEach(function (i) {
      if (i.type === 'RATIO') {
        html += i.valeur === null
          ? barreHorizontale(i.libelle, 0, '–', 'Pas de données sur la période')
          : barreHorizontale(i.libelle, Math.min(i.valeur, 100), String(i.valeur).replace('.', ',') + ' %',
                             i.numerateur + ' sur ' + i.denominateur + ' (' + i.nbFiches + ' fiches)');
      } else {
        totaux += '<tr><td>' + echapper(i.libelle) + '</td><td class="nombre">' +
          (i.valeur === null ? '–' : Number(i.valeur).toLocaleString('fr-FR')) + '</td></tr>';
      }
    });
    if (totaux) html += '<table><tr><th>Indicateur</th><th class="nombre">Total</th></tr>' + totaux + '</table>';
    html += '</div>';
  });
  return html;
}

/** Une ligne de graphique : libellé, barre proportionnelle, valeur. */
function barreHorizontale(libelle, pourcentage, texteValeur, infobulle) {
  return '<div class="barre-h" title="' + echapper(infobulle || '') + '">' +
    '<div class="nom">' + echapper(libelle) + '</div>' +
    '<div class="fond"><div class="plein" style="width:' + pourcentage + '%"></div></div>' +
    '<div class="val">' + echapper(texteValeur) + '</div></div>';
}

/* --- 4. Équipements : tableau établissements × équipements (dernière visite) --- */
function htmlEquipements(eq) {
  if (eq.colonnes.length === 0 || eq.lignes.length === 0) return '';
  var html = '<div class="carte"><h3>Équipements et outils (dernière visite)</h3>' +
    '<p class="petit">✔ conforme · ✖ non conforme · – pas encore relevé. Ligne du bas : établissements conformes / relevés.</p>' +
    '<div class="defilement"><table class="matrice"><tr><th>Établissement</th>';
  eq.colonnes.forEach(function (c) { html += '<th class="col-etroite">' + echapper(c.libelle) + '</th>'; });
  html += '</tr>';
  eq.lignes.forEach(function (l) {
    html += '<tr><td>' + echapper(l.nom) + '</td>';
    eq.colonnes.forEach(function (c) {
      var cas = l.cases[c.id];
      if (!cas) html += '<td class="centre petit">–</td>';
      else html += '<td class="centre ' + (cas.conforme ? 'conforme' : 'non-conforme') + '" title="' +
        echapper(cas.valeur + ' le ' + dateLisible(cas.date)) + '">' + (cas.conforme ? '✔' : '✖') + '</td>';
    });
    html += '</tr>';
  });
  html += '<tr class="ligne-total"><td>Conformes / relevés</td>';
  eq.colonnes.forEach(function (c) { html += '<td class="centre">' + (c.connus ? c.ok + '/' + c.connus : '–') + '</td>'; });
  return html + '</tr></table></div></div>';
}


/* ---------- Export CSV (s'ouvre dans Excel ou Google Sheets) ---------- */

function exporterCsv() {
  var config = configuration();
  // Mêmes filtres que l'écran : période, service, établissement, agent
  var debut = tdbDateMoinsJours(aujourdhui(), Number(tdbFiltres.jours) - 1);
  var fiches = fichesVisibles().filter(function (f) {
    return f.statut === 'VALIDEE' && f.dateVisite >= debut &&
      (!tdbFiltres.service || f.serviceCode === tdbFiltres.service) &&
      (!tdbFiltres.etab || f.etabCode === tdbFiltres.etab) &&
      (!tdbFiltres.agent || f.agentCode === tdbFiltres.agent);
  });
  var questions = config.questions.filter(function (q) { return !tdbFiltres.service || q.service === tdbFiltres.service; });

  // Ligne de titres, puis une ligne par fiche, une colonne par question
  var lignes = [];
  lignes.push(['Date visite', 'Établissement', 'Service', 'Agent', 'Conformité (%)'].concat(
    questions.map(function (q) { return q.id + ' - ' + q.libelle; })));

  fiches.forEach(function (f) {
    var conformite = conformiteDeLaFiche(f);
    var ligne = [f.dateVisite, f.etabNom, f.serviceNom, f.agentNom, conformite === null ? '' : conformite];
    questions.forEach(function (q) {
      var r = f.reponses[q.id];
      ligne.push(r && q.service === f.serviceCode ? texteReponse(q, r) : '');
    });
    lignes.push(ligne);
  });

  // Format CSV « à la française » : séparateur point-virgule, textes entre guillemets
  var csv = lignes.map(function (ligne) {
    return ligne.map(function (cellule) { return '"' + String(cellule).replace(/"/g, '""') + '"'; }).join(';');
  }).join('\r\n');

  // Le caractère ﻿ au début permet à Excel de bien lire les accents
  var fichier = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  var lien = document.createElement('a');
  lien.href = URL.createObjectURL(fichier);
  lien.download = 'fiches-' + aujourdhui() + '.csv';
  lien.click();
}
