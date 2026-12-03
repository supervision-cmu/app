/*
  =====================================================================
  ÉCRAN « TABLEAU DE BORD » (affichage)
  =====================================================================
  Les CHIFFRES sont calculés par calculerTableauDeBord()
  (fichier calcul-tableau-de-bord.js, identique côté serveur).
  Ce fichier-ci se contente de les AFFICHER.

  BUT PRINCIPAL : le SUIVI DES DYSFONCTIONNEMENTS (anomalies).
    - un AGENT suit les anomalies de son périmètre (son établissement, tous services,
      colonne Etablissements de l'onglet Agents) ;
    - un SUPERVISEUR suit les anomalies de tous les centres.

  D'où viennent les chiffres ?
    - Avec Internet : le serveur calcule sur TOUTES les fiches que
      l'utilisateur a le droit de voir (action « tableauDeBord »).
      Le résultat est gardé sur le téléphone pour être revu hors ligne.
    - Hors ligne : le dernier résultat du serveur, ou à défaut un calcul
      sur les fiches présentes sur le téléphone.
    - Mode démo : calcul sur les fiches du téléphone.

  Rubriques affichées, dans l'ordre :
    1. suivi des anomalies (ouvertes / résolues)   2. alertes de suivi (visites, synchros)
    3. chiffres clés   4. utilisation de la CMU et prestations   5. conformité
    6. équipements     7. par établissement   8. activité des agents (superviseurs)   9. évolution
  =====================================================================
*/

// Filtres choisis (gardés quand on change d'écran). '' = tous.
var tdbFiltres = { jours: '30', service: '', etab: '', agent: '' };
var tdbDernierResultat = null;   // dernier tableau affiché
var tdbModeServeur = false;      // true si les chiffres viennent du serveur
var tdbTexteSource = '';         // phrase indiquant d'où viennent les chiffres
var tdbVueAnomalies = 'ouvertes';  // 'ouvertes', 'resolues' ou 'incidents'
var tdbGravite = '';               // '' (toutes), 'CRITIQUE', 'IMPORTANT' ou 'INFO'

/** Ouvre l'écran et lance le calcul (ou le chargement depuis le serveur). */
function afficherTableauDeBord() {
  afficherEcran('ecran-tableau');
  document.getElementById('ecran-tableau').innerHTML =
    '<h2>Tableau de bord</h2>' + htmlFiltresTableau() +
    '<div id="tdb-contenu"><p class="petit">Calcul en cours…</p></div>';

  if (MODE_DEMO) {
    calculerTableauLocal('Démonstration : calcul sur les fiches de ce téléphone.');
  } else if (navigator.onLine) {
    chargerTableauDepuisServeur();
  } else {
    afficherTableauHorsLigne();
  }
}

/** Après une synchronisation : on recalcule seulement si les chiffres sont locaux. */
function rafraichirTableauDeBord() {
  if (!tdbModeServeur) afficherTableauDeBord();
}

/** Chiffres calculés par le serveur sur toutes les fiches. */
async function chargerTableauDepuisServeur() {
  var session = lireLocal('session', null);
  try {
    var reponse = await appelerServeur({
      action: 'tableauDeBord', code: session.agent.code, jeton: session.jeton, filtres: tdbFiltres
    });
    if (!reponse.ok) throw new Error(reponse.erreur);
    // On garde le résultat pour pouvoir le revoir hors ligne
    ecrireLocal('dernierTableau', { filtres: tdbFiltres, tableau: reponse.tableau, calculeLe: reponse.calculeLe });
    tdbModeServeur = true;
    dessinerTableau(reponse.tableau, 'Toutes les fiches du Google Sheet · calculé le ' + dateHeureLisible(reponse.calculeLe) + '.');
  } catch (erreur) {
    afficherTableauHorsLigne('Serveur injoignable (' + erreur.message + '). ');
  }
}

/** Sans réseau : dernier résultat du serveur pour les mêmes filtres, sinon calcul local. */
function afficherTableauHorsLigne(prefixe) {
  var dernier = lireLocal('dernierTableau', null);
  if (dernier && JSON.stringify(dernier.filtres) === JSON.stringify(tdbFiltres)) {
    tdbModeServeur = true;
    dessinerTableau(dernier.tableau, (prefixe || 'Hors ligne. ') +
      'Chiffres du serveur du ' + dateHeureLisible(dernier.calculeLe) + ' (non actualisés).');
  } else {
    calculerTableauLocal((prefixe || 'Hors ligne. ') +
      'Calcul limité aux fiches présentes sur ce téléphone (' + configuration().params.joursHistorique + ' derniers jours).');
  }
}

/** Calcul sur les fiches du téléphone, avec le même calcul que le serveur. */
function calculerTableauLocal(texteSource) {
  var fiches = fichesDuPerimetre(true);   // périmètre strict : mon établissement (voir liste.js)
  // Liste des agents connus d'après les fiches (le serveur, lui, a la liste complète)
  var agents = {};
  fiches.forEach(function (f) { agents[f.agentCode] = { code: f.agentCode, nom: f.agentNom }; });

  var tableau = calculerTableauDeBord({
    fiches: fiches,
    config: configuration(),
    filtres: { jours: Number(tdbFiltres.jours), service: tdbFiltres.service, etab: tdbFiltres.etab, agent: tdbFiltres.agent },
    aujourdhui: aujourdhui(),
    agents: Object.keys(agents).map(function (c) { return agents[c]; }),
    contacts: null           // inconnu sur le téléphone : pas d'alerte SYNCHRO
  });
  tdbModeServeur = false;
  dessinerTableau(tableau, texteSource);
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

  if (estSuperviseur()) {
    // Agents : ceux du dernier résultat (liste complète du serveur), sinon ceux des fiches du téléphone
    var agents = {};
    if (tdbDernierResultat) tdbDernierResultat.agents.forEach(function (a) { agents[a.code] = a.nom; });
    fichesVisibles().forEach(function (f) { agents[f.agentCode] = f.agentNom; });
    html += '<select onchange="changerFiltreTableau(\'agent\', this.value)">' + optionTdb('', 'Tous les agents', tdbFiltres.agent);
    Object.keys(agents).sort().forEach(function (code) { html += optionTdb(code, agents[code], tdbFiltres.agent); });
    html += '</select>';
  }
  return html + '</div>';
}

function optionTdb(valeur, libelle, valeurChoisie) {
  return '<option value="' + echapper(valeur) + '"' + (valeur === valeurChoisie ? ' selected' : '') + '>' + echapper(libelle) + '</option>';
}

function changerFiltreTableau(nom, valeur) {
  tdbFiltres[nom] = valeur;
  afficherTableauDeBord();
}


/* ---------------------------------------------------------------------
 *  AFFICHAGE DU TABLEAU (toutes les rubriques)
 * --------------------------------------------------------------------- */

function dessinerTableau(t, texteSource) {
  tdbDernierResultat = t;
  tdbTexteSource = texteSource;
  var html =
    '<p class="petit source-tableau">' + echapper(texteSource) +
    ' Période : ' + dateLisible(t.periode.debut) + ' au ' + dateLisible(t.periode.fin) + '. ' +
    '<button class="lien-commentaire" onclick="afficherTableauDeBord()">↻ Actualiser</button>' +
    (tdbModeServeur ? '' : ' · <button class="lien-commentaire" onclick="exporterCsv()">⬇ Exporter (CSV)</button>') + '</p>';

  html += htmlSuiviAnomalies(t.anomalies);
  html += htmlAlertes(t.alertes);
  html += htmlChiffresCles(t.chiffresCles);
  html += '<div class="grille-tableau">';
  html += htmlIndicateursParFamille(t.indicateurs);
  html += htmlConformite(t.conformite);
  html += '</div>';
  html += htmlEquipements(t.equipements);
  html += htmlParEtablissement(t.parEtablissement, t.indicateurs);
  html += '<div class="grille-tableau">';
  if (estSuperviseur()) html += htmlActiviteAgents(t.agents);
  html += htmlEvolution(t.evolution);
  html += '</div>';

  document.getElementById('tdb-contenu').innerHTML = html;
}

/* --- 1. Suivi des anomalies : résumé, puis liste complète regroupée par établissement --- */
function htmlSuiviAnomalies(a) {
  var r = a.resume;
  var html = '<div class="carte carte-anomalies"><h3>Suivi des anomalies</h3>' +
    '<div class="indicateurs">' +
    indicateur(r.ouvertes, 'Anomalies ouvertes') +
    indicateur(r.critiques, 'dont critiques') +
    indicateur(r.nouvelles, 'Nouvelles sur la période') +
    indicateur(r.resolues, 'Résolues sur la période') +
    indicateur(r.delaiMoyenResolution === null ? '–' : r.delaiMoyenResolution + ' j', 'Délai moyen de résolution') +
    indicateur(r.incidents, 'Incidents sur la période' + (r.recurrents ? ' (' + r.recurrents + ' récurrents)' : '')) +
    '</div>';

  // Choix : ouvertes / résolues, et gravité
  html += '<div class="boutons-bascule">' +
    '<button class="' + (tdbVueAnomalies === 'ouvertes' ? 'actif' : '') + '" onclick="choisirVueAnomalies(\'ouvertes\')">Ouvertes (' + r.ouvertes + ')</button>' +
    '<button class="' + (tdbVueAnomalies === 'resolues' ? 'actif' : '') + '" onclick="choisirVueAnomalies(\'resolues\')">Résolues sur la période (' + r.resolues + ')</button>' +
    '<button class="' + (tdbVueAnomalies === 'incidents' ? 'actif' : '') + '" onclick="choisirVueAnomalies(\'incidents\')">Incidents de la période (' + r.incidents + ')</button>' +
    '<select onchange="tdbGravite = this.value; redessinerTableau()">' +
    optionTdb('', 'Toutes gravités', tdbGravite) + optionTdb('CRITIQUE', 'Critiques', tdbGravite) +
    optionTdb('IMPORTANT', 'Importantes', tdbGravite) + optionTdb('INFO', 'À suivre', tdbGravite) + '</select></div>';

  var source = tdbVueAnomalies === 'ouvertes' ? a.ouvertes : tdbVueAnomalies === 'resolues' ? a.resolues : a.incidents;
  var liste = source.filter(function (x) { return !tdbGravite || x.niveau === tdbGravite; });
  if (liste.length === 0) {
    var vide = { ouvertes: 'Aucune anomalie ouverte.', resolues: 'Aucune anomalie résolue sur la période.',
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
    // Les 5 premiers établissements et ceux qui ont une anomalie critique sont dépliés
    html += '<details class="groupe-etab"' + (index < 5 || critiques ? ' open' : '') + '><summary>' +
      echapper(g.nom) + ' <span class="petit">— ' + g.liste.length + (tdbVueAnomalies === 'incidents' ? ' type' : ' anomalie') + (g.liste.length > 1 ? 's' : '') +
      (critiques ? ', dont ' + critiques + ' critique' + (critiques > 1 ? 's' : '') : '') + '</span></summary><ul class="liste-anomalies">';
    g.liste.forEach(function (x) {
      if (tdbVueAnomalies === 'incidents') { html += htmlIncident(x); return; }
      var details = (x.statut === 'OUVERTE')
        ? 'Depuis le ' + dateLisible(x.debut) + ' (' + x.jours + ' j) · constatée ' + x.nbConstats + ' fois · ' +
          'dernier constat le ' + dateLisible(x.derniereConstatation) + ' par ' + x.agent
        : 'Du ' + dateLisible(x.debut) + ' au ' + dateLisible(x.fin) + ' (' + x.jours + ' j) · résolue, constat de ' + x.resoluPar;
      html += '<li class="anomalie niveau-' + echapper(x.niveau.toLowerCase()) + '">' +
        etiquetteNiveau(x.niveau) + ' <strong>' + echapper(x.message) + '</strong> · ' + echapper(x.serviceNom) +
        (x.message !== x.libelle ? '<div class="petit">' + echapper(x.libelle) + ' : ' + echapper(x.valeur) + '</div>' : '') +
        '<div class="petit">' + echapper(details) + '</div></li>';
    });
    html += '</ul></details>';
  });
  return html + '</div>';
}

/** Un groupe d'incidents (suivi EVENEMENT) : combien de jours, sur combien de visites, total, dates. */
function htmlIncident(x) {
  var details = x.nbIncidents + ' jour' + (x.nbIncidents > 1 ? 's' : '') + ' sur ' + x.nbVisites + ' visite' + (x.nbVisites > 1 ? 's' : '') +
    (x.total ? ' · ' + x.total.toLocaleString('fr-FR') + ' au total' : '') +
    ' · dernier le ' + dateLisible(x.dernier) + ' par ' + x.agent;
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

function choisirVueAnomalies(vue) {
  tdbVueAnomalies = vue;
  redessinerTableau();
}

/** Redessine avec les mêmes chiffres (changement d'affichage, sans nouveau calcul). */
function redessinerTableau() {
  if (tdbDernierResultat) dessinerTableau(tdbDernierResultat, tdbTexteSource);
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
        (a.service ? ' · ' + echapper(a.service) : '') +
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

function indicateur(valeur, nom) {
  return '<div class="indicateur"><div class="valeur">' + echapper(valeur) + '</div><div class="nom">' + echapper(nom) + '</div></div>';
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
    '<tr><th>Établissement</th><th class="nombre">Anomalies ouvertes</th><th class="nombre">Fiches</th><th>Dernière visite</th><th class="nombre">Conformité</th>';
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

/* --- 6. Conformité : par service, points non conformes les plus fréquents --- */
function htmlConformite(c) {
  var html = '<div class="carte"><h3>Conformité</h3>';
  if (c.parService.length === 0) return html + '<p class="petit">Pas de fiche sur la période.</p></div>';
  html += '<p class="petit">Moyenne par service :</p>';
  c.parService.forEach(function (s) {
    html += barreHorizontale(s.nom, s.conformite || 0, (s.conformite === null ? '–' : s.conformite + ' %'), s.nbFiches + ' fiches');
  });
  if (c.pointsNonConformes.length) {
    html += '<p class="petit" style="margin-top:14px">Points le plus souvent non conformes :</p>';
    c.pointsNonConformes.forEach(function (p) {
      html += barreHorizontale(p.libelle, p.pourcentage, p.pourcentage + ' % (' + p.nonConformes + '/' + p.total + ')',
                               'Part des visites où la réponse n\'était pas la réponse attendue');
    });
  }
  return html + '</div>';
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

/* --- 8. Évolution : fiches et conformité par jour ou par semaine --- */
function htmlEvolution(ev) {
  var points = ev.points;
  if (points.length === 0) return '';
  var maximum = Math.max.apply(null, points.map(function (p) { return p.nbFiches; })) || 1;
  var unite = (ev.unite === 'semaine') ? 'semaine du ' : '';

  var barresFiches = '', barresConformite = '';
  points.forEach(function (p) {
    barresFiches += '<div class="colonne" title="' + unite + dateLisible(p.debut) + ' : ' + p.nbFiches + ' fiche(s)">' +
      '<div style="height:' + Math.round(p.nbFiches * 100 / maximum) + '%"></div></div>';
    barresConformite += '<div class="colonne" title="' + unite + dateLisible(p.debut) + ' : ' +
      (p.conformite === null ? 'pas de fiche' : 'conformité ' + p.conformite + ' %') + '">' +
      '<div style="height:' + (p.conformite || 0) + '%"></div></div>';
  });
  var axe = '<div class="axe-dates"><span>' + dateLisible(points[0].debut) + '</span><span>' +
    dateLisible(points[points.length - 1].debut) + '</span></div>';

  return '<div class="carte"><h3>Évolution (par ' + ev.unite + ')</h3>' +
    '<p class="petit">Nombre de fiches (maximum ' + maximum + ')</p><div class="barres-v">' + barresFiches + '</div>' + axe +
    '<p class="petit" style="margin-top:14px">Conformité moyenne (0 à 100 %)</p><div class="barres-v">' + barresConformite + '</div>' + axe +
    '</div>';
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
