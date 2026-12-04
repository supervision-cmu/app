/*
  =====================================================================
  ÉCRAN « MA VISITE » : l'établissement du jour et ses services
  =====================================================================
  1. L'établissement est celui de l'agent (colonne Etablissements de
     l'onglet Agents) ; le bouton « Changer » permet d'en choisir un
     autre, ou une autre date.
  2. L'application affiche les services de CET établissement
     (colonne « Services » de l'onglet Etablissements ; vide = tous),
     avec l'état de la fiche du jour : à faire, en cours, validée.
     Une fiche validée par un collègue compte aussi : chacun remplit
     pour son service.
  3. L'agent touche un service : sa fiche du jour s'ouvre (ou une
     nouvelle). Si un collègue a déjà rempli ce service, sa fiche
     s'ouvre en lecture.
  =====================================================================
*/

// On mémorise le dernier choix pour ne pas le redemander à chaque fiche
var choixEtablissement = '';
var choixDate = '';

function afficherEcranChoix() {
  // Un superviseur qui vient de modifier ou d'annuler une fiche revient à la liste des fiches
  if (!peutCreerFiche()) { afficherListe(); return; }
  var config = configuration();
  var agent = agentConnecte();
  if (!choixDate) choixDate = aujourdhui();
  // Par défaut : le (premier) établissement de l'agent
  if (!choixEtablissement && agent.etablissements && agent.etablissements.length) choixEtablissement = agent.etablissements[0];

  // Liste déroulante des établissements, triés par nom (cachée derrière « Changer »)
  var etablissements = config.etablissements.slice().sort(function (a, b) { return a.nom.localeCompare(b.nom); });
  var options = '<option value="">— Choisir —</option>';
  etablissements.forEach(function (e) {
    var selectionne = (e.code === choixEtablissement) ? ' selected' : '';
    options += '<option value="' + echapper(e.code) + '"' + selectionne + '>' +
      echapper(e.nom) + '</option>';
  });

  document.getElementById('ecran-choix').innerHTML =
    '<div class="accueil-entete">' +
    '  <span class="petit">' + echapper(dateDuJourEnClair()) + '</span>' +
    '  <strong>Bonjour, ' + echapper(agent.nom) + '</strong>' +
    '</div>' +
    '<div class="carte-visite" id="carte-visite"></div>' +
    '<div class="zone-changer" id="zone-changer" hidden>' +
    '  <label>Établissement' +
    '    <select id="choix-etablissement" onchange="choixEtablissement = this.value; afficherServices()">' + options + '</select>' +
    '  </label>' +
    '  <label>Date de la visite' +
    '    <input type="date" id="choix-date" value="' + choixDate + '" max="' + aujourdhui() + '"' +
    '           onchange="choixDate = this.value; afficherServices()">' +
    '  </label>' +
    '</div>' +
    '<div id="zone-services"></div>';

  afficherEcran('ecran-choix');
  afficherServices();
}

/** Bouton « Changer » : montre ou cache le choix de l'établissement et de la date. */
function basculerChangerVisite() {
  var zone = document.getElementById('zone-changer');
  zone.hidden = !zone.hidden;
}

/** Affiche la carte de la visite et la liste des services, avec l'état de la fiche du jour. */
function afficherServices() {
  var carte = document.getElementById('carte-visite');
  var zone = document.getElementById('zone-services');
  var etab = trouver(configuration().etablissements, 'code', choixEtablissement);
  if (!etab) {
    carte.innerHTML = '<span class="surtitre">Visite</span><strong>Aucun établissement choisi</strong>' +
      '<button class="bouton bouton-clair" onclick="basculerChangerVisite()">Choisir</button>';
    zone.innerHTML = '';
    document.getElementById('zone-changer').hidden = false;
    return;
  }
  var services = servicesDeLEtablissement(choixEtablissement);
  var etats = services.map(function (s) { return etatDuService(s, choixEtablissement, choixDate); });
  var faits = etats.filter(function (e) { return e.statut === 'faite'; }).length;
  var pourcentage = services.length ? Math.round(faits * 100 / services.length) : 0;

  carte.innerHTML =
    '<div class="ligne-visite">' +
    '  <div><span class="surtitre">' + (choixDate === aujourdhui() ? 'Visite en cours' : 'Visite du ' + dateLisible(choixDate)) + '</span>' +
    '  <strong>' + echapper(etab.nom) + '</strong></div>' +
    '  <button class="bouton bouton-clair" onclick="basculerChangerVisite()">Changer</button>' +
    '</div>' +
    '<div class="ligne-visite petit"><span>' + faits + ' service' + (faits > 1 ? 's' : '') + ' sur ' + services.length + ' fait' + (faits > 1 ? 's' : '') + '</span>' +
    '<strong>' + pourcentage + ' %</strong></div>' +
    '<div class="progression"><div style="width:' + pourcentage + '%"></div></div>';

  if (services.length === 0) {
    zone.innerHTML = '<p class="petit">Aucun service paramétré pour cet établissement.</p>';
    return;
  }

  var html = '';
  // Une saisie commencée : un gros bouton pour la reprendre
  var enCours = etats.filter(function (e) { return e.statut === 'en-cours'; })[0];
  if (enCours) {
    html += '<button class="bouton bouton-principal bouton-reprendre" onclick="ouvrirService(\'' + echapper(enCours.service.code) + '\')">' +
      'Reprendre : ' + echapper(enCours.service.nom) + ' (' + enCours.repondues + ' / ' + enCours.total + ') ›</button>';
  }
  html += '<h3 class="surtitre">Services de l\'établissement</h3><div class="liste-services">';
  etats.forEach(function (e) {
    html += '<button class="service ' + e.statut + '" onclick="ouvrirService(\'' + echapper(e.service.code) + '\')">' +
      '<span class="pastille-etat">' + e.pastille + '</span>' +
      '<span class="texte-service"><strong>' + echapper(e.service.nom) + '</strong><span class="petit">' + echapper(e.detail) + '</span></span>' +
      e.badge + '</button>';
  });
  html += '</div>' +
    '<button class="bouton bouton-ligne" onclick="partagerRapportDuJour()">📄 Mon rapport de mission</button>';
  zone.innerHTML = html;
}

/**
 * État de la fiche du jour pour un service :
 *  statut 'faite' (validée, par moi ou un collègue), 'en-cours' (mon brouillon) ou 'a-faire',
 *  plus le texte, la pastille et le badge à afficher.
 */
function etatDuService(service, codeEtab, date) {
  var total = questionsDuService(service.code).length;
  var mienne = chercherFicheDuJour(codeEtab, service.code, date);
  var fiche = mienne || chercherFicheDuJourCollegue(codeEtab, service.code, date);
  var e = { service: service, total: total, fiche: fiche, badge: '' };

  if (!fiche) {
    e.statut = 'a-faire'; e.pastille = ''; e.detail = 'À faire · ' + total + ' questions';
  } else if (fiche.statut === 'BROUILLON') {
    e.repondues = Object.keys(fiche.reponses).filter(function (id) { return estRepondue(fiche.reponses[id]); }).length;
    e.statut = 'en-cours'; e.pastille = e.repondues + '/' + total;
    e.detail = 'En cours · ' + Math.max(total - e.repondues, 0) + ' questions restantes';
  } else {
    e.statut = 'faite'; e.pastille = '✓';
    e.detail = 'Validée à ' + heureLisible(fiche.modifieLe) +
      (!mienne ? ' · par un collègue' : fiche.etatEnvoi === 'envoyee' ? ' · envoyée' : ' · en attente de réseau');
    e.badge = badgeAnomalies(anomaliesDeLaFiche(fiche, configuration()));
  }
  return e;
}

/** « 1 critique », « 2 importantes » ou « Conforme », à droite d'un service validé. */
function badgeAnomalies(anomalies) {
  var critiques = anomalies.filter(function (a) { return a.niveau === 'CRITIQUE'; }).length;
  var importantes = anomalies.filter(function (a) { return a.niveau === 'IMPORTANT'; }).length;
  if (critiques) return '<span class="badge critique">' + critiques + ' critique' + (critiques > 1 ? 's' : '') + '</span>';
  if (importantes) return '<span class="badge importante">' + importantes + ' importante' + (importantes > 1 ? 's' : '') + '</span>';
  return '<span class="badge conforme">Conforme</span>';
}

/**
 * « Mon rapport de mission » : le résumé de toutes MES fiches validées de la visite,
 * à partager (WhatsApp, SMS, e-mail...) ou à coller dans un rapport.
 */
function partagerRapportDuJour() {
  var agent = agentConnecte();
  var etab = trouver(configuration().etablissements, 'code', choixEtablissement);
  var fiches = toutesLesFiches().filter(function (f) {
    return f.etabCode === choixEtablissement && f.dateVisite === choixDate &&
      f.agentCode === agent.code && f.statut === 'VALIDEE';
  });
  if (fiches.length === 0) { afficherMessage('Aucune fiche validée pour cette visite.'); return; }
  var texte = 'Rapport de visite · ' + etab.nom + ' · ' + dateLisible(choixDate) + '\n';
  fiches.forEach(function (f) { texte += '\n' + resumeDeLaFiche(f, false); });
  partagerTexte(texte);
}

/** L'agent a touché un service : ouvre la fiche existante du jour, ou une nouvelle fiche. */
function ouvrirService(codeService) {
  var ficheExistante = chercherFicheDuJour(choixEtablissement, codeService, choixDate);
  if (ficheExistante) {
    ouvrirFormulaire(ficheExistante.id);
    return;
  }
  // Un collègue a déjà rempli ce service pour cette date : on ouvre sa fiche en lecture
  var ficheCollegue = chercherFicheDuJourCollegue(choixEtablissement, codeService, choixDate);
  if (ficheCollegue) {
    ouvrirDetail(ficheCollegue.id);
    return;
  }
  var config = configuration();
  var agent = agentConnecte();
  var etab = trouver(config.etablissements, 'code', choixEtablissement);
  var service = trouver(config.services, 'code', codeService);

  var nouvelleFiche = {
    id: nouvelIdentifiant(),
    dateVisite: choixDate,
    etabCode: etab.code, etabNom: etab.nom,
    serviceCode: service.code, serviceNom: service.nom,
    agentCode: agent.code, agentNom: agent.nom,
    statut: 'BROUILLON', etatEnvoi: 'brouillon',
    creeLe: new Date().toISOString(),
    reponses: {}
  };
  ouvrirFormulaire(null, nouvelleFiche);
}

/** Services d'un établissement qui ont au moins une question, dans l'ordre de l'onglet Services. */
function servicesDeLEtablissement(codeEtab) {
  var config = configuration();
  var etab = trouver(config.etablissements, 'code', codeEtab);
  return config.services.filter(function (s) {
    var proposeDansLEtab = etab.services.length === 0 || etab.services.indexOf(s.code) >= 0;
    return proposeDansLEtab && questionsDuService(s.code).length > 0;
  });
}

/** Questions d'un service, dans l'ordre (déjà trié par le serveur). */
function questionsDuService(codeService) {
  return configuration().questions.filter(function (q) { return q.service === codeService; });
}

/** Fiche de l'agent connecté pour ce site, ce service et cette date (ou null). */
function chercherFicheDuJour(codeEtab, codeService, date) {
  var agent = agentConnecte();
  var fiches = toutesLesFiches().filter(function (f) {
    return f.etabCode === codeEtab && f.serviceCode === codeService && f.dateVisite === date &&
      f.agentCode === agent.code && f.statut !== 'SUPPRIMEE';
  });
  return fiches.length > 0 ? fiches[0] : null;
}

/** Fiche VALIDÉE d'un autre agent pour ce site, ce service et cette date (ou null). */
function chercherFicheDuJourCollegue(codeEtab, codeService, date) {
  var agent = agentConnecte();
  var fiches = toutesLesFiches().filter(function (f) {
    return f.etabCode === codeEtab && f.serviceCode === codeService && f.dateVisite === date &&
      f.agentCode !== agent.code && f.statut === 'VALIDEE';
  });
  return fiches.length > 0 ? fiches[0] : null;
}
