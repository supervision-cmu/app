/*
  =====================================================================
  ÉCRAN « TABLEAU DE BORD »
  =====================================================================
  Tous les calculs sont faits sur le téléphone, à partir des fiches
  qu'il contient. Le tableau de bord fonctionne donc HORS LIGNE.
    - un agent voit les chiffres de ses propres fiches ;
    - un superviseur voit les chiffres de toutes les fiches reçues.

  Les graphiques sont de simples <div> dont la largeur (ou la hauteur)
  est proportionnelle à la valeur : aucune bibliothèque n'est nécessaire.

  Pour une analyse plus poussée (plusieurs mois, cartes...), utilisez
  l'onglet « Réponses » du Google Sheet avec un tableau croisé dynamique
  ou Looker Studio (gratuit). Voir le GUIDE.
  =====================================================================
*/

// Filtres du tableau de bord
var tdbPeriode = '30';     // '7', '30' ou 'tout'
var tdbService = '';       // '' = tous les services
var tdbEtablissement = ''; // '' = tous
var tdbAgent = '';         // '' = tous (superviseur seulement)

function afficherTableauDeBord() {
  var config = configuration();
  var fiches = fichesDuTableauDeBord();

  var html = '<h2>Tableau de bord</h2>' + htmlFiltres(config);

  if (fiches.length === 0) {
    html += '<p class="petit">Aucune fiche validée pour ces filtres.</p>';
    document.getElementById('ecran-tableau').innerHTML = html;
    afficherEcran('ecran-tableau');
    return;
  }

  html += htmlIndicateurs(fiches);
  html += htmlFichesParJour(fiches);
  if (!tdbService) html += htmlConformiteParService(fiches, config);
  html += htmlConformiteParQuestion(fiches, config);
  html += htmlIndicateursChiffres(fiches, config);
  html += htmlRepartitionDesChoix(fiches, config);
  html += htmlParEtablissement(fiches);
  html += '<button class="bouton" onclick="exporterCsv()">⬇ Exporter ces fiches (CSV / Excel)</button>';

  document.getElementById('ecran-tableau').innerHTML = html;
  afficherEcran('ecran-tableau');
}

/** Nombre de jours couverts par la période choisie. */
function nombreDeJoursPeriode() {
  if (tdbPeriode === 'tout') return configuration().params.joursHistorique;
  return Number(tdbPeriode);
}

/** Fiches VALIDÉES qui respectent les filtres (les brouillons ne comptent pas). */
function fichesDuTableauDeBord() {
  var jours = nombreDeJoursPeriode();
  return fichesVisibles().filter(function (f) {
    if (f.statut !== 'VALIDEE') return false;
    if (joursDepuis(f.dateVisite) >= jours) return false;
    if (tdbService && f.serviceCode !== tdbService) return false;
    if (tdbEtablissement && f.etabCode !== tdbEtablissement) return false;
    if (tdbAgent && f.agentCode !== tdbAgent) return false;
    return true;
  });
}

/* ---------- Filtres ---------- */

function htmlFiltres(config) {
  var html = '<div class="filtres">';

  html += '<select onchange="tdbPeriode = this.value; afficherTableauDeBord()">' +
    optionFiltre('7', '7 derniers jours', tdbPeriode) +
    optionFiltre('30', '30 derniers jours', tdbPeriode) +
    optionFiltre('tout', 'Tout (' + config.params.joursHistorique + ' jours)', tdbPeriode) +
    '</select>';

  html += '<select onchange="tdbService = this.value; afficherTableauDeBord()">' + optionFiltre('', 'Tous les services', tdbService);
  config.services.forEach(function (s) { html += optionFiltre(s.code, s.nom, tdbService); });
  html += '</select>';

  html += '<select onchange="tdbEtablissement = this.value; afficherTableauDeBord()">' + optionFiltre('', 'Tous les établissements', tdbEtablissement);
  config.etablissements.forEach(function (e) { html += optionFiltre(e.code, e.nom, tdbEtablissement); });
  html += '</select>';

  if (estSuperviseur()) {
    // Liste des agents présents dans les fiches
    var agents = {};
    fichesVisibles().forEach(function (f) { agents[f.agentCode] = f.agentNom; });
    html += '<select onchange="tdbAgent = this.value; afficherTableauDeBord()">' + optionFiltre('', 'Tous les agents', tdbAgent);
    Object.keys(agents).sort().forEach(function (code) { html += optionFiltre(code, agents[code], tdbAgent); });
    html += '</select>';
  }
  return html + '</div>';
}

function optionFiltre(valeur, libelle, valeurChoisie) {
  return '<option value="' + echapper(valeur) + '"' + (valeur === valeurChoisie ? ' selected' : '') + '>' + echapper(libelle) + '</option>';
}

/* ---------- Chiffres clés ---------- */

function htmlIndicateurs(fiches) {
  var etablissements = {};
  var agents = {};
  var sommeConformite = 0;
  var nbAvecConformite = 0;
  fiches.forEach(function (f) {
    etablissements[f.etabCode] = true;
    agents[f.agentCode] = true;
    var c = conformiteDeLaFiche(f);
    if (c !== null) { sommeConformite += c; nbAvecConformite++; }
  });
  var conformiteMoyenne = nbAvecConformite ? Math.round(sommeConformite / nbAvecConformite) + '\u00a0%' : '—';

  var html = '<div class="indicateurs">' +
    indicateur(fiches.length, 'Fiches validées') +
    indicateur(Object.keys(etablissements).length, 'Établissements visités') +
    indicateur(conformiteMoyenne, 'Conformité moyenne');
  if (estSuperviseur()) html += indicateur(Object.keys(agents).length, 'Agents actifs');
  html += indicateur(nombreDeFichesAEnvoyer(), 'Fiches à envoyer');
  return html + '</div>';
}

function indicateur(valeur, nom) {
  return '<div class="indicateur"><div class="valeur">' + echapper(valeur) + '</div><div class="nom">' + echapper(nom) + '</div></div>';
}

/* ---------- Fiches par jour (barres verticales) ---------- */

function htmlFichesParJour(fiches) {
  var jours = nombreDeJoursPeriode();

  // Compte des fiches pour chaque jour de la période (du plus ancien au plus récent)
  var compteParDate = {};
  fiches.forEach(function (f) { compteParDate[f.dateVisite] = (compteParDate[f.dateVisite] || 0) + 1; });
  var listeJours = [];
  for (var i = jours - 1; i >= 0; i--) {
    var d = new Date();
    d.setDate(d.getDate() - i);
    var texte = dateEnTexte(d);
    listeJours.push({ date: texte, nombre: compteParDate[texte] || 0 });
  }
  var maximum = Math.max.apply(null, listeJours.map(function (j) { return j.nombre; })) || 1;

  var html = '<div class="carte"><h3>Fiches par jour</h3><div class="barres-v">';
  listeJours.forEach(function (j) {
    var hauteur = Math.round(j.nombre * 100 / maximum);
    html += '<div class="colonne" title="' + dateLisible(j.date) + ' : ' + j.nombre + ' fiche(s)">' +
      '<div style="height:' + hauteur + '%"></div></div>';
  });
  html += '</div><div class="axe-dates"><span>' + dateLisible(listeJours[0].date) + '</span>' +
    '<span>max. ' + maximum + ' / jour</span><span>' + dateLisible(listeJours[listeJours.length - 1].date) + '</span></div></div>';
  return html;
}

/* ---------- Conformité (barres horizontales) ---------- */

/** Une ligne de graphique : libellé, barre proportionnelle, valeur. */
function barreHorizontale(libelle, pourcentage, texteValeur, infobulle) {
  return '<div class="barre-h" title="' + echapper(infobulle || '') + '">' +
    '<div class="nom">' + echapper(libelle) + '</div>' +
    '<div class="fond"><div class="plein" style="width:' + pourcentage + '%"></div></div>' +
    '<div class="val">' + echapper(texteValeur) + '</div></div>';
}

function htmlConformiteParService(fiches, config) {
  var html = '<div class="carte"><h3>Conformité moyenne par service</h3>';
  config.services.forEach(function (s) {
    var taux = fiches
      .filter(function (f) { return f.serviceCode === s.code; })
      .map(conformiteDeLaFiche)
      .filter(function (c) { return c !== null; });
    if (taux.length === 0) return;
    var moyenne = Math.round(taux.reduce(function (a, b) { return a + b; }, 0) / taux.length);
    html += barreHorizontale(s.nom, moyenne, moyenne + '\u00a0%', taux.length + ' fiche(s)');
  });
  return html + '</div>';
}

/** Pour chaque question qui a une « Réponse attendue » : % de fiches conformes. */
function htmlConformiteParQuestion(fiches, config) {
  var html = '<div class="carte"><h3>Conformité par question</h3>' +
    '<p class="petit">Part des fiches où la réponse est celle attendue (colonne « Réponse attendue »).</p>';
  var serviceAffiche = '';
  var auMoinsUne = false;

  config.questions.forEach(function (q) {
    if (!q.reponseAttendue) return;
    if (tdbService && q.service !== tdbService) return;
    var conformes = 0;
    var total = 0;
    fiches.forEach(function (f) {
      var r = f.reponses[q.id];
      if (f.serviceCode === q.service && r && (r.valeur === 'OUI' || r.valeur === 'NON')) {
        total++;
        if (r.valeur === q.reponseAttendue) conformes++;
      }
    });
    if (total === 0) return;
    if (!tdbService && q.service !== serviceAffiche) {
      html += '<h3 class="sous-section">' + echapper(nomDuService(q.service)) + '</h3>';
      serviceAffiche = q.service;
    }
    var pourcentage = Math.round(conformes * 100 / total);
    html += barreHorizontale(q.libelle, pourcentage, pourcentage + '\u00a0% (' + conformes + '/' + total + ')',
      'Réponse attendue : ' + q.reponseAttendue);
    auMoinsUne = true;
  });
  if (!auMoinsUne) html += '<p class="petit">Aucune question avec réponse attendue.</p>';
  return html + '</div>';
}

function nomDuService(code) {
  var s = trouver(configuration().services, 'code', code);
  return s ? s.nom : code;
}

/* ---------- Indicateurs chiffrés (questions de type NOMBRE) ---------- */

function htmlIndicateursChiffres(fiches, config) {
  var lignes = '';
  config.questions.forEach(function (q) {
    if (q.type !== 'NOMBRE' && q.type !== 'OUI_NON_NOMBRE') return;
    if (tdbService && q.service !== tdbService) return;
    var total = 0;
    var nbFiches = 0;
    fiches.forEach(function (f) {
      var r = f.reponses[q.id];
      if (!r || f.serviceCode !== q.service) return;
      var nombre = (q.type === 'NOMBRE') ? r.valeur : (r.valeur === 'OUI' ? r.nombre : 0);
      if (nombre === '' || nombre === undefined) return;
      total += Number(nombre);
      nbFiches++;
    });
    if (nbFiches === 0) return;
    lignes += '<tr><td>' + echapper(q.libelle) + '</td>' +
      '<td class="nombre">' + total.toLocaleString('fr-FR') + '</td>' +
      '<td class="nombre">' + (total / nbFiches).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + '</td>' +
      '<td class="nombre">' + nbFiches + '</td></tr>';
  });
  if (!lignes) return '';
  return '<div class="carte"><h3>Indicateurs chiffrés</h3><div class="defilement"><table>' +
    '<tr><th>Question</th><th class="nombre">Total</th><th class="nombre">Moyenne / fiche</th><th class="nombre">Fiches</th></tr>' +
    lignes + '</table></div></div>';
}

/* ---------- Répartition des réponses aux questions à choix ---------- */

function htmlRepartitionDesChoix(fiches, config) {
  var html = '';
  config.questions.forEach(function (q) {
    if (q.type !== 'CHOIX' && q.type !== 'CHOIX_MULTIPLE') return;
    if (tdbService && q.service !== tdbService) return;
    var compte = {};
    var nbFiches = 0;
    fiches.forEach(function (f) {
      var r = f.reponses[q.id];
      if (!r || !estRepondue(r)) return;
      nbFiches++;
      var valeurs = Array.isArray(r.valeur) ? r.valeur : [r.valeur];
      valeurs.forEach(function (v) { compte[v] = (compte[v] || 0) + 1; });
    });
    if (nbFiches === 0) return;
    html += '<div class="carte"><h3>' + echapper(q.libelle) + '</h3>' +
      '<p class="petit">' + nbFiches + ' fiche(s) concernée(s)' + (q.type === 'CHOIX_MULTIPLE' ? ' · plusieurs réponses possibles' : '') + '</p>';
    q.choix.forEach(function (choix) {
      var n = compte[choix] || 0;
      var pourcentage = Math.round(n * 100 / nbFiches);
      html += barreHorizontale(choix, pourcentage, n + ' (' + pourcentage + '\u00a0%)', '');
    });
    html += '</div>';
  });
  return html;
}

/* ---------- Tableau par établissement ---------- */

function htmlParEtablissement(fiches) {
  var parEtab = {};
  fiches.forEach(function (f) {
    if (!parEtab[f.etabCode]) parEtab[f.etabCode] = { nom: f.etabNom, nombre: 0, derniere: '', taux: [] };
    var e = parEtab[f.etabCode];
    e.nombre++;
    if (f.dateVisite > e.derniere) e.derniere = f.dateVisite;
    var c = conformiteDeLaFiche(f);
    if (c !== null) e.taux.push(c);
  });
  var liste = Object.keys(parEtab).map(function (code) { return parEtab[code]; });
  liste.sort(function (a, b) { return b.nombre - a.nombre; });

  var html = '<div class="carte"><h3>Par établissement</h3><div class="defilement"><table>' +
    '<tr><th>Établissement</th><th class="nombre">Fiches</th><th>Dernière visite</th><th class="nombre">Conformité</th></tr>';
  liste.forEach(function (e) {
    var moyenne = e.taux.length ? Math.round(e.taux.reduce(function (a, b) { return a + b; }, 0) / e.taux.length) + '\u00a0%' : '—';
    html += '<tr><td>' + echapper(e.nom) + '</td><td class="nombre">' + e.nombre + '</td>' +
      '<td>' + dateLisible(e.derniere) + '</td><td class="nombre">' + moyenne + '</td></tr>';
  });
  return html + '</table></div></div>';
}

/* ---------- Export CSV (s'ouvre dans Excel ou Google Sheets) ---------- */

function exporterCsv() {
  var config = configuration();
  var fiches = fichesDuTableauDeBord();
  var questions = config.questions.filter(function (q) { return !tdbService || q.service === tdbService; });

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
