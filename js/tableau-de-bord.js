/*
  =====================================================================
  ÉCRAN « TABLEAU DE BORD » (affichage)
  =====================================================================
  Les CHIFFRES sont calculés par calculerTableauDeBord()
  (fichier calcul-tableau-de-bord.js).
  Ce fichier-ci se contente de les AFFICHER.

  BUT PRINCIPAL : le SUIVI DES DYSFONCTIONNEMENTS (anomalies).
    - un AGENT suit les anomalies de son périmètre (son établissement, tous types de service,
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

// Filtres de l'onglet affiché (gardés quand on change d'écran). '' = tous.
var tdbFiltres = { jours: '30', typeService: '', etab: [] };   // etab : liste de codes, [] = tous
// Superviseur : chaque onglet a SES filtres. Un onglet pas encore ouvert part des filtres par défaut
// de l'utilisateur (tdbFiltresInitiaux, posés par appliquerFiltresParDefaut de liste.js).
var tdbFiltresOnglets = {};
var tdbFiltresInitiaux = { jours: '30', typeService: '', etab: [] };

function copieFiltres(f) {
  return { jours: f.jours, typeService: f.typeService, etab: (f.etab || []).slice() };
}

/** Nouveaux filtres par défaut (connexion, service par défaut changé) : tous les onglets repartent d'eux. */
function reinitialiserFiltresOnglets() {
  tdbFiltresInitiaux = copieFiltres(tdbFiltres);
  tdbFiltresOnglets = {};
}
var tdbDernierResultat = null;   // dernier tableau affiché
var tdbTexteSource = '';         // phrase indiquant d'où viennent les chiffres
var tdbVueAnomalies = 'ouvertes';  // 'ouvertes', 'resolues' ou 'incidents'
var tdbGravite = '';               // '' (toutes), 'CRITIQUE', 'IMPORTANT' ou 'INFO'
var tdbEntrees = null;             // données du dernier calcul (la fiche établissement refait le calcul pour UN établissement)

// Onglets du superviseur, comme les feuilles du classeur de suivi (l'agent n'a que le suivi des anomalies)
// [code, libellé, icône (tracé SVG 24×24)]
var ONGLETS_TABLEAU = [
  ['ANOMALIES', 'Anomalies', 'M12 3l9 16H3z M12 10v4 M12 17v.01'],
  ['TABLEAU', 'Tableau de bord', 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2'],
  ['FICHE', 'Fiche établissement', 'M6 3h9l4 4v14H6z M14 3v5h5 M9 13h7 M9 17h7'],
  ['SERVICES', 'Vue services', 'M3 4h18v16H3z M3 10h18 M3 15h18 M9 4v16'],
  ['AGENTS', 'Agents', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21c0-4 3-6 7-6s7 2 7 6 M17 11a3 3 0 1 0 0-6 M22 21c0-3-2-5-5-5']
];
var tdbOnglet = 'ANOMALIES';
var tdbEtabFiche = '';             // établissement de l'onglet « Fiche établissement » ('' = le premier)

/** Ouvre l'écran : calcul IMMÉDIAT avec ce que le téléphone a déjà, puis mise à jour depuis le serveur. */
async function afficherTableauDeBord() {
  afficherEcran('ecran-tableau');
  appliquerFiltresParDefaut();   // service, sinon type de service, sinon établissement de l'agent (liste.js)
  if (sansEtablissement()) {   // colonne Etablissements vide : rien à suivre
    document.getElementById('ecran-tableau').innerHTML = '<h2>Tableau de bord</h2>' + htmlSansEtablissement();
    return;
  }
  document.getElementById('ecran-tableau').innerHTML =
    '<h2>Tableau de bord</h2>' +
    '<div id="tdb-contenu"><p class="petit">Calcul en cours…</p></div>';
  await chargerDonneesGardees();
  calculerEtAfficher();
  actualiserDonneesTableau();
}

/** Après une synchronisation : les fiches du téléphone ont pu changer, celles du serveur aussi. */
function rafraichirTableauDeBord() {
  // Établissements attribués ou retirés entre-temps : on redessine tout l'écran
  if (sansEtablissement() || !document.getElementById('tdb-contenu')) { afficherTableauDeBord(); return; }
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
    // Vérification du jour : comme pour les fiches (oublierFichesDisparues, synchronisation.js), on envoie
    // une fois par jour les identifiants des fiches gardées ; le serveur répond par celles qui n'existent plus
    var verifier = !!tdbDonnees && tdbDonnees.verifieLe !== aujourdhui();
    var reponse = await appelerServeur({ action: 'donneesTableau', code: codeAgent, jeton: session.jeton, depuis: depuis,
      idsAVerifier: verifier ? Object.keys(tdbDonnees.fiches) : undefined }, 120);   // 2 min : 365 jours de données
    if (!reponse.ok) throw new Error(reponse.erreur);
    var anciennes = tdbDonnees;
    // Signature différente (format, périmètre, questions utiles ou leur type, JOURS_TABLEAU,
    // rechargement forcé) : les données gardées ne valent plus, on recharge tout.
    // Les anciennes restent utilisées tant que les nouvelles ne sont pas arrivées.
    if (anciennes && reponse.signature !== anciennes.signature) {
      reponse = await appelerServeur({ action: 'donneesTableau', code: codeAgent, jeton: session.jeton, depuis: '' }, 120);
      if (!reponse.ok) throw new Error(reponse.erreur);
      anciennes = null;
    }
    // Déconnexion (ou autre utilisateur) pendant l'attente : cette réponse ne le concerne pas
    if (!agentConnecte() || agentConnecte().code !== codeAgent) { tdbActualisationEnCours = false; return; }
    tdbDonnees = fusionnerDonnees(anciennes, reponse);
    var disparues = (anciennes && verifier && Array.isArray(reponse.idsDisparus)) ? reponse.idsDisparus : [];
    disparues.forEach(function (id) { delete tdbDonnees.fiches[id]; });
    // Tout rechargé (données à jour) ou vérification faite : plus de vérification aujourd'hui
    if (!anciennes || (verifier && Array.isArray(reponse.idsDisparus))) tdbDonnees.verifieLe = aujourdhui();
    if (reponse.fiches.length > 0 || reponse.complet || disparues.length > 0) tdbFichesServeur = fichesDepuisDonnees(tdbDonnees);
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
  donnees.reseau = reponse.reseau || [];   // résumés des fiches hors périmètre (rang dans le réseau), toujours complets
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
 * Compacte : [id, dateVisite, etabCode, typeServiceCode, agentCode, modifieLe, statut, n°colonne, valeur, ...]
 * typeServiceCode peut porter le service : 'URGENCES|URG_PED' (format v2).
 */
function fichesDepuisDonnees(donnees) {
  if (!donnees) return [];
  var config = configuration();
  var questions = {}, etabs = {}, typesService = {};
  config.questions.forEach(function (q) { questions[q.id] = q; });
  config.etablissements.forEach(function (e) { etabs[e.code] = e.nom; });
  config.typesService.forEach(function (s) { typesService[s.code] = s.nom; });
  var nomsDesServices = {};   // nomsDesServices['URGENCES|URG_PED'] = 'Urgence de pédiatrie'
  (config.services || []).forEach(function (x) { nomsDesServices[x.typeService + '|' + x.code] = x.nom; });
  return Object.keys(donnees.fiches).map(function (id) {
    var l = donnees.fiches[id];
    var reponses = {};
    for (var i = 7; i < l.length; i += 2) {
      var idQuestion = donnees.colonnes[l[i]];
      reponses[idQuestion] = reponseDepuisCompacte(l[i + 1], questions[idQuestion]);
    }
    var morceaux = String(l[3]).split('|');   // 'URGENCES|URG_PED' -> type de service + service
    var serviceCode = morceaux[1] || '';
    return { id: l[0], dateVisite: l[1], etabCode: l[2], etabNom: etabs[l[2]] || l[2],
             typeServiceCode: morceaux[0], typeServiceNom: typesService[morceaux[0]] || morceaux[0],
             serviceCode: serviceCode, serviceNom: serviceCode ? (nomsDesServices[l[3]] || serviceCode) : '',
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
  tdbEntrees = {
    fiches: fiches,
    config: configuration(),
    filtres: { jours: Number(tdbFiltres.jours), typeService: tdbFiltres.typeService, etab: tdbFiltres.etab },
    aujourdhui: aujourdhui(),
    agents: agents,
    contacts: tdbDonnees ? tdbDonnees.contacts : null,   // connu du serveur seulement : alerte SYNCHRO
    reseau: tdbDonnees ? (tdbDonnees.reseau || []) : []   // rang des établissements dans le réseau
  };
  var tableau = calculerTableauDeBord(tdbEntrees);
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

/** Filtres de l'onglet affiché. sansEtab : la fiche établissement a son propre choix d'établissement. */
function htmlFiltresTableau(sansEtab) {
  var config = configuration();
  // Chaque liste a son intitulé (Période, Type de service, Établissement) : on sait ce qu'on filtre
  var html = '<div class="filtres filtres-tableau">';

  html += '<label class="filtre"><span>Période</span><select onchange="changerFiltreTableau(\'jours\', this.value)">' +
    optionTdb('7', '7 derniers jours', tdbFiltres.jours) +
    optionTdb('30', '30 derniers jours', tdbFiltres.jours) +
    optionTdb('90', '90 derniers jours', tdbFiltres.jours) +
    optionTdb('365', '12 derniers mois', tdbFiltres.jours) +
    optionTdb('36500', 'Depuis le début', tdbFiltres.jours) + '</select></label>';

  html += '<label class="filtre"><span>Type de service</span><select onchange="changerFiltreTableau(\'typeService\', this.value)">' + optionTdb('', 'Tous les types de service', tdbFiltres.typeService);
  choixDuFiltreService(config).forEach(function (s) { html += optionTdb(s.valeur, s.nom, tdbFiltres.typeService); });
  html += '</select></label>';

  if (!sansEtab) html += '<label class="filtre"><span>Établissement</span><select onchange="changerFiltreTableau(\'etab\', listeDEtabs(this.value))">' +
    htmlOptionsEtab(config, tdbFiltres.etab, (agentConnecte() || {}).etablissements) + '</select></label>';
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
  // La ligne « source » (heure de réception...) change à chaque actualisation : elle a sa propre zone,
  // pour que le reste ne soit redessiné que si les chiffres ont vraiment changé (voir remplacerContenu)
  var source =
    echapper(texteSource) +
    ' Période : ' + dateLisible(t.periode.debut) + ' au ' + dateLisible(t.periode.fin) + '. ' +
    '<button class="lien-commentaire" onclick="afficherTableauDeBord()">↻ Actualiser</button>' /* +
    ' · <button class="lien-commentaire" onclick="exporterCsv()">⬇ Exporter les fiches du téléphone (CSV)</button></p>' */;

  var suivi = htmlFichesIncoherentes(t.incoherentes) + htmlFichesIncoherentes(t.aVerifier, true) + htmlSuiviAnomalies(t.anomalies) +
    htmlAlertes(t.alertes);
  var html;
  if (!estSuperviseur()) {
    // L'agent constate les dysfonctionnements : pas d'onglets, pas de taux (il pourrait être tenté de
    // « l'améliorer » en saisissant de faux chiffres).
    html = htmlFiltresTableau() + suivi + htmlChiffresCles(t.chiffresCles);
  } else {
    // Superviseur / administrateur : des onglets, comme les feuilles du classeur de suivi,
    // chacun avec SES filtres, affichés sous les onglets
    html = htmlOngletsTableau() + htmlFiltresTableau(tdbOnglet === 'FICHE');
    if (tdbOnglet === 'ANOMALIES') html += suivi;
    else if (tdbOnglet === 'TABLEAU') {
      html += htmlChiffresCles(t.chiffresCles) + htmlPriseEnCharge(t.pec) +
        '<div class="grille-tableau">' + htmlIndicateursParFamille(t.indicateurs) + '</div>' +
        htmlEquipements(t.equipements) + htmlParEtablissement(t.parEtablissement, t.indicateurs);
    }
    else if (tdbOnglet === 'FICHE') html += htmlFicheEtablissement(t);
    else if (tdbOnglet === 'SERVICES') html += htmlVueServices(t.pec);
    else if (tdbOnglet === 'AGENTS') html += '<div class="grille-tableau">' + htmlActiviteAgents(t.agents) + '</div>';
  }


  var zone = document.getElementById('tdb-contenu');
  if (!document.getElementById('tdb-corps')) {
    zone.innerHTML = '<p class="petit source-tableau" id="tdb-source"></p><div id="tdb-corps"></div>';
  }
  document.getElementById('tdb-source').innerHTML = source;
  remplacerContenu(document.getElementById('tdb-corps'), html);
  activerCourbes();   // survol des courbes (prise en charge effective)
}

/* --- 1. Suivi des anomalies : résumé, puis liste complète regroupée par établissement --- */
/**
 * Fiches de la période aux chiffres incohérents (onglet Controles) : elles ne sont comptées nulle part
 * dans le tableau de bord. On les liste pour qu'elles soient corrigées (ou leurs auteurs relancés).
 */
function htmlFichesIncoherentes(liste, avertissement) {
  if (!liste || liste.length === 0) return '';
  var s = liste.length > 1 ? 's' : '';
  // avertissement : fiches validées après confirmation de chiffres inhabituels (comptées)
  return '<details class="carte alerte-incoherence' + (avertissement ? ' a-verifier' : '') + '"><summary><strong>⚠ ' + liste.length + ' fiche' + s +
    (avertissement ? ' à vérifier</strong> <span class="petit">(chiffres inhabituels confirmés par l\'agent, comptée' + s + ')</span>'
                   : ' aux chiffres incohérents</strong> <span class="petit">(non comptée' + s + ' dans ce tableau)</span>') + '</summary>' +
    '<ul class="liste-incoherences">' + liste.map(function (x) {
      var f = x.fiche;
      return '<li><strong>' + echapper(f.etabNom) + '</strong> · ' + echapper(libelleService(f)) + ' · ' + dateLisible(f.dateVisite) +
        ' · ' + echapper(f.agentNom) + '<br><span class="petit">' + x.messages.map(echapper).join('<br>') + '</span></li>';
    }).join('') + '</ul></details>';
}

function htmlSuiviAnomalies(a) {
  var r = a.resume;
  // Les incidents récurrents comptent comme des situations ouvertes (et critiques s'ils sont de gravité CRITIQUE)
  var ouvertes = r.ouvertes + a.recurrents.length;
  var critiques = r.critiques + a.recurrents.filter(function (x) { return x.niveau === 'CRITIQUE'; }).length;
  // Couleurs : seulement ce qui demande une action (rouge / orange) ou mérite d'être valorisé (vert)
  var seuilDelai = Number(configuration().params.delaiResolutionJours) || 7;   // onglet Paramètres
  var delai = r.delaiMoyenResolution;
  var html = '<div class="carte carte-anomalies"><h3>Suivi des anomalies</h3>' +
    '<div class="indicateurs">' +
    indicateur(ouvertes, 'Anomalies ouvertes et incidents récurrents',
      critiques > 0 || a.recurrents.length > 0 ? 'alerte' : ouvertes > 0 ? 'attention' : '') +
    indicateur(critiques, 'dont critiques', critiques > 0 ? 'alerte' : 'ok') +
    // Plus de nouvelles que de résolues : la situation se dégrade
    indicateur(r.nouvelles, 'Nouvelles anomalies sur la période', r.nouvelles > r.resolues ? 'attention' : '') +
    indicateur(r.resolues, 'Anomalies résolues sur la période', r.resolues > 0 ? 'ok' : '') +
    indicateur(delai === null ? '–' : delai + ' j', 'Délai moyen de résolution',
      delai === null ? '' : delai > 2 * seuilDelai ? 'alerte' : delai > seuilDelai ? 'attention' : '') +
    // Les incidents isolés sont normaux : seule la mention des récurrents est en rouge
    indicateur(r.incidents, 'Incidents sur la période', '', r.recurrents ? '(' + r.recurrents + ' récurrent' + (r.recurrents > 1 ? 's' : '') + ')' : '') +
    '</div>';

  // Choix : ouvertes / résolues, et gravité
  html += '<div class="boutons-bascule">' +
    '<button class="' + (tdbVueAnomalies === 'ouvertes' ? 'actif' : '') + '" onclick="choisirVueAnomalies(\'ouvertes\')">Anomalies ouvertes et incidents récurrents (' + (r.ouvertes + a.recurrents.length) + ')</button>' +
    '<button class="' + (tdbVueAnomalies === 'resolues' ? 'actif' : '') + '" onclick="choisirVueAnomalies(\'resolues\')">Anomalies résolues sur la période (' + r.resolues + ')</button>' +
    '<button class="' + (tdbVueAnomalies === 'incidents' ? 'actif' : '') + '" onclick="choisirVueAnomalies(\'incidents\')">Incidents de la période (' + r.incidents + ')</button>';

  // Onglet « Anomalies ouvertes et incidents récurrents » : les anomalies, puis les incidents récurrents
  var source = tdbVueAnomalies === 'ouvertes' ? a.ouvertes.concat(a.recurrents) : tdbVueAnomalies === 'resolues' ? a.resolues : a.incidents;
  // Le filtre de gravité n'apparaît que si la liste mélange plusieurs gravités (ou si un filtre est déjà choisi)
  var gravites = {};
  source.forEach(function (x) { gravites[x.niveau] = true; });
  if (Object.keys(gravites).length > 1 || tdbGravite) {
    html += '<select onchange="tdbGravite = this.value; redessinerTableau()">' +
      optionTdb('', 'Toutes gravités', tdbGravite) + optionTdb('CRITIQUE', 'Critiques', tdbGravite) +
      optionTdb('IMPORTANT', 'Importantes', tdbGravite) + optionTdb('INFO', 'À suivre', tdbGravite) + '</select>';
  }
  html += '</div>';

  var liste = source.filter(function (x) { return !tdbGravite || x.niveau === tdbGravite; });
  if (liste.length === 0) {
    var vide = { ouvertes: 'Aucune anomalie ouverte ni incident récurrent.', resolues: 'Aucune anomalie résolue sur la période.',
                 incidents: 'Aucun incident sur la période.' };
    return html + '<p class="conforme">✔ ' + vide[tdbVueAnomalies] + '</p></div>';
  }

  // Regroupement par établissement, en gardant l'ordre (les plus graves d'abord)
  var groupes = [];
  var parEtab = {};
  liste.forEach(function (x) {
    if (!parEtab[x.etabCode]) { parEtab[x.etabCode] = { nom: x.etabNom, liste: [] }; groupes.push(parEtab[x.etabCode]); }
    parEtab[x.etabCode].liste.push(x);
  });

  groupes.forEach(function (g, index) {
    var critiques = g.liste.filter(function (x) { return x.niveau === 'CRITIQUE'; }).length;
    var alerte = critiques || g.liste.some(function (x) { return x.type === 'INCIDENT' || x.recurrent; });
    // Les 5 premiers établissements et ceux qui ont une anomalie critique sont dépliés
    html += '<details class="groupe-etab"' + (index < 5 || alerte ? ' open' : '') + '><summary>' +
      echapper(g.nom) + ' <span class="petit">— ' + htmlCompteGroupe(g.liste) + '</span></summary><ul class="liste-anomalies">';
    var titreRecurrents = false;
    // Onglet des ouvertes : un sous-titre « Anomalies ouvertes » avant les anomalies de l'établissement
    if (tdbVueAnomalies === 'ouvertes' && g.liste.some(function (x) { return x.type !== 'INCIDENT'; })) {
      html += '<li class="sous-titre-liste">Anomalies ouvertes</li>';
    }
    g.liste.forEach(function (x) {
      if (tdbVueAnomalies === 'incidents') { html += htmlIncident(x); return; }
      if (x.type === 'INCIDENT') {
        // Sous les anomalies de l'établissement, un sous-titre puis ses incidents récurrents
        if (!titreRecurrents) { html += '<li class="sous-titre-liste">Incidents récurrents</li>'; titreRecurrents = true; }
        html += htmlIncidentRecurrent(x);
        return;
      }
      var details = (x.statut === 'OUVERTE')
        ? 'Depuis le ' + dateLisible(x.debut) + ' (' + x.jours + ' j) · constatée ' + x.nbConstats + ' fois · ' +
          'dernier constat le ' + dateLisible(x.derniereConstatation) + ' par ' + x.agent
        : 'Du ' + dateLisible(x.debut) + ' au ' + dateLisible(x.fin) + ' (' + x.jours + ' j) · résolue, constat de ' + x.resoluPar;
      html += '<li class="anomalie niveau-' + echapper(x.niveau.toLowerCase()) + '">' +
        etiquetteNiveau(x.niveau) + ' <strong>' + echapper(x.message) + '</strong> · ' + echapper(x.typeServiceNom) +
        (x.message !== x.libelle ? '<div class="petit">' + echapper(x.libelle) + ' : ' + echapper(x.valeur) + '</div>' : '') +
        '<div class="petit">' + echapper(details) + '</div></li>';
    });
    html += '</ul></details>';
  });
  return html + '</div>';
}

/**
 * Ce que contient un établissement, pour son en-tête, avec le détail par gravité :
 *  - onglet des ouvertes : « 4 anomalies ouvertes (1 critique, 2 importantes, 1 à suivre) · 1 incident récurrent (important) » ;
 *  - onglet des résolues : « 3 anomalies résolues (1 critique, 2 importantes) » ;
 *  - onglet Incidents : « 5 types d'incidents (1 critique, 4 importants) · 13 incidents · dont 1 récurrent ».
 */
function htmlCompteGroupe(liste) {
  function pluriel(n, mot) { return n + ' ' + mot.replace(/(\S+)/g, function (m) { return n > 1 ? m + 's' : m; }); }
  // « (1 critique, 2 importantes, 1 à suivre) » ; feminin : true pour « anomalie »
  function parGravite(elements, feminin) {
    var morceaux = [];
    [['CRITIQUE', 'critique'], ['IMPORTANT', feminin ? 'importante' : 'important']].forEach(function (n) {
      var nb = elements.filter(function (x) { return x.niveau === n[0]; }).length;
      if (nb) morceaux.push(pluriel(nb, n[1]));
    });
    var aSuivre = elements.filter(function (x) { return x.niveau === 'INFO'; }).length;
    if (aSuivre) morceaux.push(aSuivre + ' à suivre');
    return morceaux.length ? ' (' + morceaux.join(', ') + ')' : '';
  }
  if (tdbVueAnomalies === 'incidents') {
    var nbRecurrents = liste.filter(function (x) { return x.recurrent; }).length;
    return liste.length + (liste.length > 1 ? ' types d\'incidents' : ' type d\'incident') + parGravite(liste, false) +
      ' · ' + pluriel(liste.reduce(function (s, x) { return s + x.nbIncidents; }, 0), 'incident') +
      (nbRecurrents ? ' · dont ' + pluriel(nbRecurrents, 'récurrent') : '');
  }
  if (tdbVueAnomalies === 'resolues') return pluriel(liste.length, 'anomalie résolue') + parGravite(liste, true);
  var recurrents = liste.filter(function (x) { return x.type === 'INCIDENT'; });
  var anomalies = liste.filter(function (x) { return x.type !== 'INCIDENT'; });
  return [anomalies.length ? pluriel(anomalies.length, 'anomalie ouverte') + parGravite(anomalies, true) : '',
          recurrents.length ? pluriel(recurrents.length, 'incident récurrent') + parGravite(recurrents, false) : '']
    .filter(Boolean).join(' · ');
}

/**
 * Un incident récurrent, dans la liste des ouvertes : il garde sa gravité, fond et badge RÉCURRENT rouges.
 * « 3 incidents sur les 5 dernières fiches », avec la frise de ces 5 fiches.
 */
function htmlIncidentRecurrent(x) {
  var frise = x.fenetre.map(function (s) {
    return '<span class="point-frise' + (s.incident ? ' plein' : '') + '" title="' + dateLisible(s.date) + (s.incident ? ' : incident' : ' : rien à signaler') + '"></span>';
  }).join('');
  var fiche = lireFiche(x.ficheId);
  return '<li class="anomalie niveau-' + echapper(x.niveau.toLowerCase()) + ' recurrent">' +
    etiquetteNiveau(x.niveau) + ' <span class="etiquette-recurrent">⟳ RÉCURRENT</span> <strong>' + echapper(x.message) + '</strong> · ' + echapper(x.typeServiceNom) +
    '<div class="frise">' + frise + '</div>' +
    '<div class="petit">' + x.nbConstats + ' incidents sur les ' + x.fenetre.length + ' dernières fiches · depuis le ' + dateLisible(x.debut) +
    ' · dernier le ' + dateLisible(x.derniereConstatation) + '</div>' +
    (fiche ? '<button class="lien-commentaire" onclick="ouvrirDetail(\'' + echapper(x.ficheId) + '\')">Voir la dernière fiche</button>' : '') + '</li>';
}

/**
 * Un groupe d'incidents (suivi EVENEMENT), sur une ligne qu'on peut déplier :
 *  - une frise : un point par fiche de la période (plein = incident), les 20 dernières ;
 *  - « 4 fiches sur 5 (80 %) · nombre déclaré : 14 · dernier le 04/12 · 2 fiches sans incident depuis » ;
 *  - RÉCURRENT, badge et fond rouges (la gravité ne change pas), si l'incident est récurrent en ce moment
 *    (3 incidents sur les 5 dernières fiches, voir tdbIncidentsRecurrents) ;
 *  - déplié : les fiches concernées, qu'on ouvre d'un toucher.
 */
function htmlIncident(x) {
  var part = Math.round(x.nbIncidents * 100 / x.nbVisites);
  var sansIncidentDepuis = 0;
  for (var i = x.suite.length - 1; i >= 0 && !x.suite[i].incident; i--) sansIncidentDepuis++;

  var frise = (x.suite.length > 20 ? '<span class="petit">… </span>' : '') + x.suite.slice(-20).map(function (s) {
    return '<span class="point-frise' + (s.incident ? ' plein' : '') + '" title="' + dateLisible(s.date) + (s.incident ? ' : incident' : ' : rien à signaler') + '"></span>';
  }).join('');

  var details = x.nbIncidents + ' fiche' + (x.nbIncidents > 1 ? 's' : '') + ' sur ' + x.nbVisites + ' (' + part + ' %)' +
    (x.total ? ' · nombre déclaré : ' + x.total.toLocaleString('fr-FR') : '') +
    ' · dernier le ' + dateLisible(x.dernier).substring(0, 5) +
    (sansIncidentDepuis ? ' · ' + sansIncidentDepuis + ' fiche' + (sansIncidentDepuis > 1 ? 's' : '') + ' sans incident depuis' : '');

  // Les fiches concernées : un bouton si la fiche est sur ce téléphone, sinon la date seule
  var fiches = x.suite.filter(function (s) { return s.incident; }).map(function (s) {
    var date = dateLisible(s.date).substring(0, 5);
    return lireFiche(s.ficheId) ? '<button class="puce" onclick="ouvrirDetail(\'' + echapper(s.ficheId) + '\')">' + date + '</button>' : '<span class="puce">' + date + '</span>';
  }).join(' ');

  // Un incident récurrent garde sa gravité ; le fond et le badge RÉCURRENT passent en rouge
  return '<li class="incident niveau-' + echapper(x.niveau.toLowerCase()) + (x.recurrent ? ' recurrent' : '') + '"><details><summary>' +
    etiquetteNiveau(x.niveau) + ' <strong>' + echapper(x.message) + '</strong> · ' + echapper(x.typeServiceNom) +
    (x.recurrent ? ' <span class="etiquette-recurrent">⟳ RÉCURRENT</span>' : '') +
    '<div class="frise">' + frise + '</div>' +
    '<div class="petit">' + echapper(details) + '</div></summary>' +
    '<div class="fiches-incident"><span class="petit">Fiches concernées :</span> ' + fiches + '</div></details></li>';
}

/** « ✖ CRITIQUE », « ⚠ IMPORTANT », « ℹ À SUIVRE » : la couleur est toujours accompagnée d'un symbole et d'un mot. */
function etiquetteNiveau(niveau) {
  var texte = niveau === 'CRITIQUE' ? '✖ CRITIQUE' : niveau === 'INFO' ? 'ℹ À SUIVRE' : '⚠ IMPORTANT';
  return '<span class="etiquette-niveau niveau-' + echapper(niveau.toLowerCase()) + '">' + texte + '</span>';
}

function choisirVueAnomalies(vue) {
  tdbVueAnomalies = vue;
  redessinerTableau();
}

/** Redessine avec les mêmes chiffres (changement d'affichage, sans nouveau calcul). */
// La largeur des courbes suit l'écran : on redessine quand la fenêtre change de taille (rotation du téléphone…)
var minuterieRedimension = null;
window.addEventListener('resize', function () {
  clearTimeout(minuterieRedimension);
  minuterieRedimension = setTimeout(function () {
    if (ecranVisible() === 'ecran-tableau' && document.querySelector('.cadre-courbe')) redessinerTableau();
  }, 300);
});
function redessinerTableau() {
  if (tdbDernierResultat) dessinerTableau(tdbDernierResultat, texteSourceTableau());
}

/* --- 2. Alertes de suivi (visites, synchronisations) : affichées seulement s'il y en a --- */
function htmlAlertes(alertes) {
  if (alertes.length === 0) return '';
  // Regroupement : { 'Lecteur FAMOCO en panne': [alerte, alerte...] } en gardant l'ordre (gravité)
  var groupes = [];
  var parMessage = {};
  alertes.forEach(function (a) {
    if (!parMessage[a.message]) {
      parMessage[a.message] = { niveau: a.niveau, message: a.message, liste: [] };
      groupes.push(parMessage[a.message]);
    }
    parMessage[a.message].liste.push(a);
  });

  var html = '<div class="carte"><h3>Alertes de suivi (' + alertes.length + ')</h3>';
  groupes.forEach(function (g) {
    var critique = (g.niveau === 'CRITIQUE');
    html += '<details class="groupe-alerte niveau-' + echapper(g.niveau.toLowerCase()) + '"' + (critique ? ' open' : '') + '>' +
      '<summary><span class="etiquette-niveau">' + (critique ? '✖ CRITIQUE' : g.niveau === 'INFO' ? 'ℹ INFO' : '⚠ IMPORTANT') + '</span> ' +
      echapper(g.message) + ' <span class="petit">(' + g.liste.length + ')</span></summary><ul>';
    g.liste.forEach(function (a) {
      html += '<li><strong>' + echapper(a.etablissement || a.agent) + '</strong>' +
        (a.typeService ? ' · ' + echapper(a.typeService) : '') +
        (a.date ? ' · ' + dateLisible(a.date) : '') +
        (a.etablissement && a.agent ? ' · ' + echapper(a.agent) : '') +
        ' <span class="petit">— ' + echapper(a.detail) + '</span></li>';
    });
    html += '</ul></details>';
  });
  return html + '</div>';
}

/* --- 2. Chiffres clés --- */
function htmlChiffresCles(c) {
  var html = '<div class="indicateurs">' +
    indicateur(c.nbFiches, 'Fiches validées') +
    indicateur(c.nbEtablissementsVisites + ' / ' + c.nbEtablissements, 'Établissements visités') +
    indicateur(c.conformiteMoyenne === null ? '–' : c.conformiteMoyenne + ' %', 'Conformité moyenne');
  if (estSuperviseur()) html += indicateur(c.nbAgentsActifs, 'Agents actifs');
  html += indicateur(nombreDeFichesAEnvoyer(), 'Fiches à envoyer (ce téléphone)');
  return html + '</div>';
}

/**
 * Une carte « chiffre clé ».
 * ton (facultatif) : 'alerte' (rouge), 'attention' (orange), 'ok' (vert) ou '' (neutre).
 * mentionAlerte (facultatif) : un complément affiché en rouge après le nom, ex. « (3 récurrents) ».
 * La couleur n'est jamais seule : le texte dit la même chose (daltoniens, impression).
 */
function indicateur(valeur, nom, ton, mentionAlerte) {
  return '<div class="indicateur' + (ton ? ' ton-' + ton : '') + '"><div class="valeur">' + echapper(valeur) + '</div>' +
    '<div class="nom">' + echapper(nom) + (mentionAlerte ? ' <span class="mention-alerte">' + echapper(mentionAlerte) + '</span>' : '') + '</div></div>';
}

/* --- Onglets du superviseur --- */
function htmlOngletsTableau() {
  // Barre d'onglets bleu foncé, collée sous l'en-tête quand on fait défiler : toujours visible
  return '<nav class="onglets-tableau" role="tablist" aria-label="Rubriques du tableau de bord">' + ONGLETS_TABLEAU.map(function (o) {
    return '<button role="tab" aria-selected="' + (o[0] === tdbOnglet) + '" class="' + (o[0] === tdbOnglet ? 'actif' : '') +
      '" onclick="choisirOngletTableau(\'' + o[0] + '\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + o[2] + '"/></svg><span>' + o[1] + '</span></button>';
  }).join('') + '</nav>';
}

function choisirOngletTableau(onglet) {
  tdbFiltresOnglets[tdbOnglet] = tdbFiltres;   // on range les filtres de l'onglet quitté…
  tdbOnglet = onglet;
  tdbFiltres = tdbFiltresOnglets[onglet] || copieFiltres(tdbFiltresInitiaux);   // … et on prend ceux du nouvel onglet
  tdbFiltresOnglets[onglet] = tdbFiltres;
  calculerEtAfficher();   // les chiffres dépendent des filtres de l'onglet
  window.scrollTo(0, 0);
}

/* --- Onglet « Fiche établissement » (une page, imprimable) --- */
function choisirEtabFiche(code) {
  tdbEtabFiche = code;
  redessinerTableau();
}

function htmlFicheEtablissement(t) {
  // Tous les établissements proposant le type de service filtré (la fiche a son propre choix d'établissement)
  var etabs = etablissementsDuService(configuration(), configuration().etablissements, tdbFiltres.typeService);
  if (etabs.length === 0 || !tdbEntrees) return '<p class="petit">Aucun établissement pour ces filtres.</p>';
  if (!etabs.some(function (e) { return e.code === tdbEtabFiche; })) tdbEtabFiche = etabs[0].code;
  var etab = etabs.filter(function (e) { return e.code === tdbEtabFiche; })[0];
  // Même calcul que le tableau de bord, pour cet établissement seulement (filtres période et service gardés)
  var f = calculerTableauDeBord(Object.assign({}, tdbEntrees, { filtres: Object.assign({}, tdbEntrees.filtres, { etab: [etab.code] }) }));
  var p = f.pec;
  var html = '<div class="choix-fiche"><select onchange="choisirEtabFiche(this.value)" aria-label="Établissement">' +
    etabs.map(function (e) { return '<option value="' + echapper(e.code) + '"' + (e.code === etab.code ? ' selected' : '') + '>' + echapper(e.nom) + '</option>'; }).join('') +
    '</select><button class="bouton bouton-clair" onclick="window.print()">🖨 Imprimer</button></div>';
  html += '<div class="carte" id="fiche-etablissement"><h3>Fiche de suivi de la prise en charge CMU — ' + echapper(etab.nom) + '</h3>' +
    '<p class="petit">Du ' + dateLisible(f.periode.debut) + ' au ' + dateLisible(f.periode.fin) +
    (tdbFiltres.typeService ? ' · ' + echapper(nomDuFiltreService(configuration(), tdbFiltres.typeService)) : '') + '</p>';
  // Résultats
  var e = p && p.etablissements[0];
  // Le taux en grand (même présentation que le tableau de bord), avec le rang dans le réseau
  if (p && p.global.valeur !== null) {
    html += htmlResumePec(p, [['Rang', e && e.rang ? e.rang + ' / ' + e.total : '–'], ['Fiches', f.chiffresCles.nbFiches]]);
  }
  var lignes = p && p.global.valeur !== null ? [] : [['Fiches validées', f.chiffresCles.nbFiches]];
  f.indicateurs.filter(function (i) { return i.type === 'RATIO' && i.valeur !== null; }).forEach(function (i) { lignes.push([i.libelle, texteTaux(i.valeur)]); });
  if (lignes.length) html += '<h4 class="titre-section">Autres indicateurs</h4><table class="table-fiche">' + lignes.map(function (l) {
    return '<tr><td>' + echapper(l[0]) + '</td><td class="nombre">' + l[1] + '</td></tr>';
  }).join('') + '</table>';
  if (p) html += htmlCourbePec(p, 'Évolution du taux, jour par jour');
  // Les services les plus éloignés de la cible
  if (p && p.services.length) {
    var bas = p.services.slice().reverse().slice(0, 10);
    html += '<h4 class="titre-section">Les ' + bas.length + ' services les plus éloignés de la cible</h4>' + htmlClassement(bas, p, p.services.length + ' services de l\'établissement');
  }
  // Problèmes en cours
  var ouvertes = f.anomalies.ouvertes.concat(f.anomalies.recurrents);
  html += '<h4>Anomalies ouvertes (' + ouvertes.length + ')</h4>' + (ouvertes.length
    ? '<ul class="liste-priorite">' + ouvertes.map(function (a) {
        return '<li>' + etiquetteNiveau(a.niveau) + ' ' + echapper(a.message || a.libelle) + ' <span class="petit">· ' +
          echapper(a.typeServiceNom) + (a.debut ? ' · depuis le ' + dateLisible(a.debut) : '') + '</span></li>';
      }).join('') + '</ul>'
    : '<p class="petit">Aucune anomalie ouverte.</p>');
  // Équipements (dernière visite)
  var eq = f.equipements;
  if (eq.lignes.length) {
    html += '<h4>Équipements et outils (dernière visite)</h4><table class="table-fiche">' + eq.colonnes.map(function (c) {
      var cas = eq.lignes[0].cases[c.id];
      return '<tr><td>' + echapper(c.libelle) + '</td><td class="' + (!cas ? '' : cas.conforme ? 'conforme' : 'non-conforme') + '">' +
        (!cas ? '–' : (cas.conforme ? '✔ ' : '✖ ') + echapper(cas.valeur) + ' <span class="petit">(' + dateLisible(cas.date) + ')</span>') + '</td></tr>';
    }).join('') + '</table>';
  }
  return html + '</div>';
}

/* --- Onglet « Vue services » : services × établissements --- */
function htmlVueServices(p) {
  if (!p || p.vueServices.lignes.length === 0) return '<p class="petit">Pas de données sur la période et les filtres choisis.</p>';
  var v = p.vueServices;
  var cellule = function (c) {
    return !c || c.valeur === null ? '<td class="centre petit">–</td>'
      : '<td class="nombre sans-coupure case-pec pec-' + c.situation.toLowerCase() + '" title="' + c.num + ' bénéficiaires sur ' + c.den + ' assurés reçus">' +
        texteTaux(c.valeur) + '</td>';
  };
  var html = '<div class="carte"><h3>Vue services × établissements</h3>' +
    '<p class="petit">Taux de prise en charge effective de chaque service. ' +
    '<span class="pec-atteinte case-pec">vert</span> ≥ ' + texteTaux(p.cible) + ' · <span class="pec-tolerance case-pec">orange</span> zone de tolérance · ' +
    '<span class="pec-rouge case-pec">rouge</span> < ' + texteTaux(p.cible - p.tolerance) + '. – = pas de données.</p>' +
    '<div class="defilement"><table class="matrice vue-services"><tr><th>Service</th>' +
    v.colonnes.map(function (c) { return '<th class="nombre col-etroite">' + echapper(c.nom) + '</th>'; }).join('') +
    '<th class="nombre col-etroite">Ensemble</th></tr>';
  var type = '';
  v.lignes.forEach(function (l) {
    if (l.typeServiceNom !== type) {
      type = l.typeServiceNom;
      html += '<tr class="ligne-groupe"><td colspan="' + (v.colonnes.length + 2) + '">' + echapper(type) + '</td></tr>';
    }
    html += '<tr><td>' + echapper(l.nom) + '</td>' + v.colonnes.map(function (c) { return cellule(l.cases[c.code]); }).join('') + cellule(l) + '</tr>';
  });
  return html + '</table></div></div>';
}

/* --- Prise en charge effective des assurés CMU : cible, écart, situation, rang --- */
// [classe, libellé complet, libellé court (tableaux, écran étroit)]
var LIBELLES_SITUATION = { ATTEINTE: ['conforme', '● Cible atteinte', '● Atteinte'], TOLERANCE: ['importante', '● Zone de tolérance', '● Tolérance'],
  ROUGE: ['critique', '● Zone rouge', '● Rouge'] };

function htmlSituation(situation, court) {
  if (!situation) return '<span class="petit">–</span>';
  var s = LIBELLES_SITUATION[situation];
  return '<span class="badge ' + s[0] + '">' + (court ? s[2] : s[1]) + '</span>';
}

function texteTaux(v) { return v === null || v === undefined ? '–' : String(v).replace('.', ',') + ' %'; }
function texteEcart(v) { return v === null || v === undefined ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ',') + ' pt'; }

/* --- Courbe du taux jour par jour (SVG dessiné à la main, sans bibliothèque) ---
 * Une ligne (le taux de chaque jour de visite), un point par jour, la cible en tirets, la zone de
 * tolérance en bande orange pâle. Survol / doigt : un trait vertical suit le jour le plus proche et
 * une bulle donne la date, le taux et « bénéficiaires sur assurés ». Les valeurs restent lisibles sans
 * survol dans « Voir les valeurs » (tableau). La largeur suit l'écran (redessin quand il change). */
var COURBE_HAUTEUR = 220;

function htmlCourbePec(p, titre) {
  var jours = p.jours.filter(function (j) { return j.valeur !== null; });
  if (jours.length === 0) return '';
  var zone = document.getElementById('tdb-contenu');
  var largeur = Math.max(280, (zone ? zone.clientWidth : 360) - 34);   // largeur de la carte, moins ses marges intérieures
  var marge = { gauche: 40, droite: 14, haut: 14, bas: 28 };
  var l = largeur - marge.gauche - marge.droite, h = COURBE_HAUTEUR - marge.haut - marge.bas;
  // Échelle verticale : de 10 points sous la plus petite valeur (ou sous la zone de tolérance) à 100 %
  var bas = Math.max(0, Math.floor(Math.min(p.cible - p.tolerance, Math.min.apply(null, jours.map(function (j) { return j.valeur; }))) / 10) * 10 - 10);
  var haut = Math.max(100, Math.ceil(Math.max.apply(null, jours.map(function (j) { return j.valeur; })) / 10) * 10);
  var debut = new Date(p.jours[0].date + 'T00:00:00').getTime(), fin = new Date(jours[jours.length - 1].date + 'T00:00:00').getTime();
  var x = function (date) { return marge.gauche + (fin === debut ? l / 2 : (new Date(date + 'T00:00:00').getTime() - debut) / (fin - debut) * l); };
  var y = function (v) { return marge.haut + h - (Math.min(v, haut) - bas) / (haut - bas) * h; };
  var svg = '<svg class="courbe" width="' + largeur + '" height="' + COURBE_HAUTEUR + '" role="img" aria-label="' +
    echapper(titre + ' : de ' + texteTaux(jours[0].valeur) + ' le ' + dateLisible(jours[0].date) + ' à ' +
    texteTaux(jours[jours.length - 1].valeur) + ' le ' + dateLisible(jours[jours.length - 1].date)) + '">';
  // Grille discrète (tous les 10 points) et graduations
  for (var v = bas; v <= haut; v += 10) {
    svg += '<line class="grille" x1="' + marge.gauche + '" x2="' + (marge.gauche + l) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
      '<text class="graduation" x="' + (marge.gauche - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>';
  }
  // Zone de tolérance et cible
  svg += '<rect class="bande-tolerance" x="' + marge.gauche + '" y="' + y(p.cible) + '" width="' + l + '" height="' + (y(p.cible - p.tolerance) - y(p.cible)) + '"/>' +
    '<line class="ligne-cible" x1="' + marge.gauche + '" x2="' + (marge.gauche + l) + '" y1="' + y(p.cible) + '" y2="' + y(p.cible) + '"/>' +
    '<text class="etiquette-cible" x="' + (marge.gauche + l) + '" y="' + (y(p.cible) - 5) + '" text-anchor="end">Cible ' + texteTaux(p.cible) + '</text>';
  // Dates en bas : début, milieu, fin, sans chevauchement.
  // Un seul jour : une seule date, au centre. Date du milieu : le jour le plus proche du centre,
  // seulement s'il est à plus de 50 px des deux bords (sinon les textes se chevauchent).
  var etiquettes = [];
  if (fin === debut) {
    etiquettes.push([jours[0], 'middle']);
  } else {
    etiquettes.push([jours[0], 'start']);
    var centre = marge.gauche + l / 2, milieu = jours[0];
    jours.forEach(function (j) { if (Math.abs(x(j.date) - centre) < Math.abs(x(milieu.date) - centre)) milieu = j; });
    if (x(milieu.date) - marge.gauche > 50 && marge.gauche + l - x(milieu.date) > 50) etiquettes.push([milieu, 'middle']);
    etiquettes.push([jours[jours.length - 1], 'end']);
  }
  etiquettes.forEach(function (e) {
    svg += '<text class="graduation" x="' + x(e[0].date) + '" y="' + (COURBE_HAUTEUR - 8) + '" text-anchor="' + e[1] + '">' + dateLisible(e[0].date).slice(0, 5) + '</text>';
  });
  // La courbe et ses points (couleur de la situation du jour, pour le point seulement)
  svg += '<path class="trace" d="' + jours.map(function (j, i) { return (i ? 'L' : 'M') + x(j.date).toFixed(1) + ' ' + y(j.valeur).toFixed(1); }).join(' ') + '"/>';
  jours.forEach(function (j) {
    svg += '<circle class="point pec-' + j.situation.toLowerCase() + '" cx="' + x(j.date).toFixed(1) + '" cy="' + y(j.valeur).toFixed(1) + '" r="' + (jours.length > 60 ? 2.5 : 4) + '"/>';
  });
  svg += '<line class="curseur" y1="' + marge.haut + '" y2="' + (marge.haut + h) + '" x1="0" x2="0" visibility="hidden"/></svg>';
  var donnees = jours.map(function (j) { return [Math.round(x(j.date)), j.date, j.valeur, j.num, j.den, j.situation]; });
  return '<div class="bloc-courbe"><h4>' + echapper(titre) + '</h4>' +
    '<div class="cadre-courbe" data-points="' + echapper(JSON.stringify(donnees)) + '">' + svg + '<div class="bulle" hidden></div></div>' +
    '<p class="legende-courbe petit"><span class="pastille-legende trace-legende"></span> taux du jour · ' +
    '<span class="pastille-legende cible-legende"></span> cible · <span class="pastille-legende tolerance-legende"></span> zone de tolérance</p>' +
    '<details class="valeurs-courbe"><summary>Voir les valeurs</summary><div class="defilement"><table>' +
    '<tr><th>Jour</th><th class="nombre">Taux</th><th class="nombre">Bénéficiaires / assurés</th></tr>' +
    jours.slice().reverse().map(function (j) {
      return '<tr><td>' + dateLisible(j.date) + '</td><td class="nombre">' + texteTaux(j.valeur) + '</td><td class="nombre">' + j.num + ' / ' + j.den + '</td></tr>';
    }).join('') + '</table></div></details></div>';
}

/** Rend les courbes interactives (après chaque affichage). La bulle est remplie avec textContent. */
function activerCourbes() {
  document.querySelectorAll('.cadre-courbe').forEach(function (cadre) {
    if (cadre.dataset.actif) return;
    cadre.dataset.actif = '1';
    var points = JSON.parse(cadre.dataset.points);
    var curseur = cadre.querySelector('.curseur'), bulle = cadre.querySelector('.bulle');
    var montrer = function (evenement) {
      var rect = cadre.querySelector('svg').getBoundingClientRect();
      var px = evenement.clientX - rect.left, proche = points[0];
      points.forEach(function (pt) { if (Math.abs(pt[0] - px) < Math.abs(proche[0] - px)) proche = pt; });
      curseur.setAttribute('x1', proche[0]); curseur.setAttribute('x2', proche[0]); curseur.setAttribute('visibility', 'visible');
      bulle.hidden = false;
      bulle.textContent = '';
      var valeur = document.createElement('strong'); valeur.textContent = texteTaux(proche[2]);
      var detail = document.createElement('span'); detail.textContent = dateLisible(proche[1]) + ' · ' + proche[3] + ' / ' + proche[4] + ' assurés';
      bulle.appendChild(valeur); bulle.appendChild(detail);
      bulle.style.left = Math.min(Math.max(proche[0] - 70, 0), rect.width - 150) + 'px';
    };
    var cacher = function () { curseur.setAttribute('visibility', 'hidden'); bulle.hidden = true; };
    cadre.addEventListener('pointermove', montrer);
    cadre.addEventListener('pointerdown', montrer);
    cadre.addEventListener('pointerleave', cacher);
  });
}

/** Petite jauge horizontale : le taux, avec un repère à la cible. */
function htmlJauge(valeur, situation, cible) {
  return '<div class="jauge" aria-hidden="true"><span class="rempli pec-' + String(situation).toLowerCase() + '" style="width:' +
    Math.min(100, Math.max(0, valeur)) + '%"></span><span class="repere-cible" style="left:' + cible + '%"></span></div>';
}

/** Tableau classé (établissements ou services) : rang, nom, jauge, taux, écart. */
function htmlClassement(lignes, p, avecTotal, sousTitre) {
  return '<div class="classement">' + lignes.map(function (e) {
    var causes = e.causes ? '<div class="causes">' + (e.causes.length
      ? e.causes.map(function (c) { return '<span class="cause' + (c.niveau === 'CRITIQUE' ? ' critique' : '') + '">' + echapper(c.message) + '</span>'; }).join('')
      : '<span class="cause">Aucune anomalie ouverte : chercher la cause sur place</span>') + '</div>' : '';
    return '<div class="ligne-classement">' +
      '<span class="rang-rond pec-' + String(e.situation).toLowerCase() + '" title="Rang">' + e.rang + '</span>' +
      '<div class="corps-classement"><div class="haut-classement"><span class="nom-classement">' + echapper(e.nom) +
      (sousTitre && sousTitre(e) ? '<span class="petit"> · ' + echapper(sousTitre(e)) + '</span>' : '') + '</span>' +
      '<span class="valeurs-classement"><strong>' + texteTaux(e.valeur) + '</strong><span class="petit">' + texteEcart(e.ecart) + '</span></span></div>' +
      htmlJauge(e.valeur, e.situation, p.cible) + causes + '</div></div>';
  }).join('') + (avecTotal ? '<p class="petit">Rang sur ' + avecTotal + ' (1 = meilleur). Le trait vertical marque la cible.</p>' : '') + '</div>';
}

/** Le taux en grand, sa situation, puis cible, écart, bénéficiaires (et des détails en plus : rang, réseau…). */
function htmlResumePec(p, enPlus) {
  var g = p.global;
  return '<div class="resume-pec pec-' + g.situation.toLowerCase() + '">' +
    '<div class="chiffre-pec"><span class="valeur-pec">' + texteTaux(g.valeur) + '</span>' + htmlSituation(g.situation) + '</div>' +
    '<dl class="details-pec">' +
    '<div><dt>Cible</dt><dd>' + texteTaux(p.cible) + '</dd></div>' +
    '<div><dt>Écart</dt><dd>' + texteEcart(g.ecart) + '</dd></div>' +
    '<div><dt>Bénéficiaires</dt><dd>' + Number(g.num).toLocaleString('fr-FR') + ' / ' + Number(g.den).toLocaleString('fr-FR') + '</dd></div>' +
    (enPlus || []).map(function (d) { return '<div><dt>' + echapper(d[0]) + '</dt><dd>' + echapper(String(d[1])) + '</dd></div>'; }).join('') +
    '</dl></div>';
}

function htmlPriseEnCharge(p) {
  if (!p) return '';
  var g = p.global;
  var html = '<section class="carte carte-pec"><div class="entete-carte"><h3>' + echapper(p.libelle) + '</h3>' +
    '<p class="petit">Assurés CMU ayant bénéficié d\'une prestation CMU / assurés CMU reçus</p></div>';
  if (g.valeur === null) return html + '<p class="petit">Pas de données sur la période et les filtres choisis.</p></section>';
  html += htmlResumePec(p, p.reseau.valeur !== null && p.reseau.valeur !== g.valeur ? [['Réseau', texteTaux(p.reseau.valeur)]] : []);
  html += htmlCourbePec(p, 'Évolution du taux, jour par jour');
  // Où retourner d'abord
  if (p.aRevisiter.length) {
    html += '<div class="encart-priorite"><h4>À revisiter en priorité</h4><p class="petit">Zone rouge et dernière visite il y a plus de ' + p.delaiRevisite + ' jours</p><ul>' +
      p.aRevisiter.map(function (s) {
        return '<li><span class="nom-classement">' + echapper(s.nom) + '</span><span class="petit"> · ' + echapper(s.etabNom) + '</span>' +
          '<span class="droite"><strong>' + texteTaux(s.valeur) + '</strong> <span class="petit">· il y a ' + s.joursDepuisVisite + ' j</span></span></li>';
      }).join('') + '</ul></div>';
  }
  var etabs = p.etablissements.filter(function (e) { return e.valeur !== null; });
  if (etabs.length) html += '<h4 class="titre-section">Par établissement</h4>' + htmlClassement(etabs, p, etabs[0].total + ' établissements du réseau');
  if (p.services.length) {
    var plusieurs = p.services.some(function (s) { return s.etabCode !== p.services[0].etabCode; });
    html += '<h4 class="titre-section">Par service</h4>' +
      htmlClassement(p.services, p, p.services.length + ' services affichés', plusieurs ? function (s) { return s.etabNom; } : null);
  }
  return html + '</section>';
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

/* --- 5. Par établissement : fiches, dernière visite, conformité, ratios --- */
function htmlParEtablissement(lignes, indicateurs) {
  var ratios = indicateurs.filter(function (i) { return i.type === 'RATIO'; });
  var html = '<div class="carte"><h3>Par établissement</h3><div class="defilement"><table>' +
    '<tr><th>Établissement</th><th class="nombre col-etroite">Anomalies ouvertes et incidents récurrents</th><th class="nombre">Fiches</th><th>Dernière visite</th><th class="nombre">Conformité</th>';
  ratios.forEach(function (i) { html += '<th class="nombre col-etroite">' + echapper(i.libelle) + '</th>'; });
  html += '</tr>';
  lignes.forEach(function (e) {
    html += '<tr><td>' + echapper(e.nom) + '</td>' +
      '<td class="nombre">' + (e.anomaliesOuvertes ? '<strong class="non-conforme">' + e.anomaliesOuvertes + '</strong>' : '0') + '</td>' +
      '<td class="nombre">' + e.nbFiches + '</td>' +
      '<td>' + (e.derniereVisite ? dateLisible(e.derniereVisite) : '<span class="non-conforme">jamais</span>') + '</td>' +
      '<td class="nombre">' + (e.conformite === null ? '–' : e.conformite + ' %') + '</td>';
    ratios.forEach(function (i) {
      var v = e.indicateurs[i.id];
      html += '<td class="nombre">' + (v === null || v === undefined ? '–' : String(v).replace('.', ',') + ' %') + '</td>';
    });
    html += '</tr>';
  });
  return html + '</table></div></div>';
}

/* --- 7. Activité des agents (superviseurs) --- */
function htmlActiviteAgents(agents) {
  var html = '<div class="carte"><h3>Activité des agents</h3><div class="defilement"><table>' +
    '<tr><th>Agent</th><th class="nombre">Fiches</th><th class="nombre">Sites</th><th>Dernière fiche</th><th>Dernière synchro</th></tr>';
  agents.forEach(function (a) {
    var synchro = '–';
    if (a.dernierContact) synchro = dateLisible(a.dernierContact.substring(0, 10)) + (a.joursSansContact > 3 ? ' ⚠' : '');
    else if (a.dernierContact === '') synchro = '<span class="non-conforme">jamais</span>';
    html += '<tr><td>' + echapper(a.nom) + '</td><td class="nombre">' + a.nbFiches + '</td><td class="nombre">' + a.nbEtablissements + '</td>' +
      '<td>' + (a.derniereFiche ? dateLisible(a.derniereFiche) : '–') + '</td><td>' + synchro + '</td></tr>';
  });
  return html + '</table></div></div>';
}


/* ---------- Export CSV (s'ouvre dans Excel ou Google Sheets) ---------- */

function exporterCsv() {
  var config = configuration();
  // Mêmes filtres que l'écran : période, type de service, établissement
  var debut = tdbDateMoinsJours(aujourdhui(), Number(tdbFiltres.jours) - 1);
  var fiches = fichesVisibles().filter(function (f) {
    return f.statut === 'VALIDEE' && f.dateVisite >= debut &&
      serviceCorrespond(f, tdbFiltres.typeService) &&
      etabCorrespond(f.etabCode, tdbFiltres.etab);
  });
  // Questions du type de service filtré ('URGENCES|URG_PED' -> celles d'URGENCES : un service a la grille de son type de service)
  var questions = config.questions.filter(function (q) { return !tdbFiltres.typeService || q.typeService === tdbFiltres.typeService.split('|')[0]; });

  // Ligne de titres, puis une ligne par fiche, une colonne par question
  var lignes = [];
  lignes.push(['Date visite', 'Établissement', 'Type de service', 'Agent', 'Conformité (%)'].concat(
    questions.map(function (q) { return q.id + ' - ' + q.libelle; })));

  fiches.forEach(function (f) {
    var conformite = conformiteDeLaFiche(f);
    var ligne = [f.dateVisite, f.etabNom, libelleService(f), f.agentNom, conformite === null ? '' : conformite];
    questions.forEach(function (q) {
      var r = f.reponses[q.id];
      ligne.push(r && q.typeService === f.typeServiceCode ? texteReponse(q, r) : '');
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
