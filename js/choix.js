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
     Toucher un service validé déplie son résumé rapide (points à
     régler, « Modifier la fiche », « Voir la fiche »). Une fiche validée
     se partage d'un toucher (icône à droite) ; un bouton partage le
     résumé de tous les services d'un coup.
     Une fiche validée par un collègue compte aussi : chacun remplit
     pour son service.
  3. L'agent touche un service à faire ou en cours : sa fiche s'ouvre
     (ou une nouvelle).
  =====================================================================
*/

// On mémorise le dernier choix pour ne pas le redemander à chaque fiche
var choixEtablissement = '';
var choixDate = '';
var choixFonction = null;   // grande fonction affichée ('' = toutes) ; null = pas encore choisie

function afficherEcranChoix() {
  // Un superviseur qui vient de modifier ou d'annuler une fiche revient à la liste des fiches
  if (!peutCreerFiche()) { afficherListe(); return; }
  var config = configuration();
  var agent = agentConnecte();
  if (sansEtablissement()) {   // colonne Etablissements vide : rien à remplir
    document.getElementById('ecran-choix').innerHTML = htmlSansEtablissement();
    afficherEcran('ecran-choix');
    return;
  }
  if (!choixDate) choixDate = aujourdhui();
  // Par défaut : le premier établissement de l'agent présent dans sa configuration.
  // Aussi quand le choix mémorisé n'est pas (ou plus) dans sa liste : agent précédent sur le même téléphone,
  // établissement retiré, code mal saisi dans l'onglet Agents...
  if (!trouver(config.etablissements, 'code', choixEtablissement)) {
    var siens = (agent.etablissements || []).filter(function (code) { return trouver(config.etablissements, 'code', code); });
    choixEtablissement = siens.length ? siens[0] : (config.etablissements.length === 1 ? config.etablissements[0].code : '');
  }
  // Par défaut : la grande fonction de l'agent (colonne Fonction de l'onglet Agents) ; vide = toutes
  if (choixFonction === null) choixFonction = agent.fonction || '';
  var optionsFonctions = '<option value="">Tous les services</option>';
  servicesDeLEtablissement(choixEtablissement).forEach(function (s) {
    optionsFonctions += '<option value="' + echapper(s.code) + '"' + (s.code === choixFonction ? ' selected' : '') + '>' + echapper(s.nom) + '</option>';
  });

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
    '  <label>Service' +
    '    <select id="choix-fonction" onchange="choixFonction = this.value; afficherServices()">' + optionsFonctions + '</select>' +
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
  // Après une synchronisation, les établissements attribués ont pu changer : on redessine tout l'écran
  if (!document.getElementById('carte-visite') || sansEtablissement()) { afficherEcranChoix(); return; }
  var carte = document.getElementById('carte-visite');
  var zone = document.getElementById('zone-services');
  var etab = trouver(configuration().etablissements, 'code', choixEtablissement);
  if (!etab) {
    // remplacerContenu partout dans ces deux zones : il garde en mémoire ce qui est affiché
    remplacerContenu(carte, '<span class="surtitre">Visite</span><strong>Aucun établissement choisi</strong>' +
      '<button class="bouton bouton-clair" onclick="basculerChangerVisite()">Choisir</button>');
    remplacerContenu(zone, '');
    document.getElementById('zone-changer').hidden = false;
    return;
  }
  var services = postesDeLEtablissement(choixEtablissement);   // sous-services à la place des fonctions
  var etats = services.map(function (s) { return etatDuService(s, choixEtablissement, choixDate); });
  var faits = etats.filter(function (e) { return e.statut === 'faite'; }).length;
  var pourcentage = services.length ? Math.round(faits * 100 / services.length) : 0;

  remplacerContenu(carte,
    '<div class="ligne-visite">' +
    '  <div><span class="surtitre">' + (choixDate === aujourdhui() ? 'Visite en cours' : 'Visite du ' + dateLisible(choixDate)) + '</span>' +
    '  <strong>' + echapper(etab.nom) + '</strong></div>' +
    '  <button class="bouton bouton-clair" onclick="basculerChangerVisite()">Changer</button>' +
    '</div>' +
    '<div class="ligne-visite petit"><span>' + faits + ' service' + (faits > 1 ? 's' : '') + ' sur ' + services.length + ' fait' + (faits > 1 ? 's' : '') + '</span>' +
    '<strong>' + pourcentage + ' %</strong></div>' +
    '<div class="progression"><div style="width:' + pourcentage + '%"></div></div>');

  if (services.length === 0) {
    remplacerContenu(zone, '<p class="petit">Aucun service paramétré pour cet établissement.</p>');
    return;
  }

  var html = htmlBandeauValidation();
  // Une saisie commencée : un gros bouton pour la reprendre
  var enCours = etats.filter(function (e) { return e.statut === 'en-cours'; })[0];
  if (enCours) {
    html += '<button class="bouton bouton-principal bouton-reprendre" onclick="ouvrirService(\'' + echapper(enCours.service.code) + '\')">' +
      'Reprendre : ' + echapper(enCours.service.nom) + ' (' + enCours.repondues + ' / ' + enCours.total + ') ›</button>';
  }
  html += '<h3 class="surtitre">Services de l\'établissement</h3><div class="liste-services">';
  var nbValidees = 0;
  var groupe = '';   // service dont on affiche les sous-services ('' = aucun groupe ouvert)
  etats.forEach(function (e) {
    // Les sous-services d'un service sont regroupés sous son nom, en retrait ; un service sans sous-service reste seul
    var nouveauGroupe = e.service.sousCode ? e.service.fonction : '';
    if (nouveauGroupe !== groupe) {
      if (groupe) html += '</div>';
      if (nouveauGroupe) {
        var nb = etats.filter(function (x) { return x.service.sousCode && x.service.fonction === nouveauGroupe; }).length;
        html += '<div class="groupe-sous-services" role="group" aria-label="' + echapper(e.service.fonctionNom) + '">' +
          '<div class="titre-groupe">' + echapper(e.service.fonctionNom) + ' <span class="petit">· ' + nb + ' sous-service' + (nb > 1 ? 's' : '') + '</span></div>';
      }
      groupe = nouveauGroupe;
    }
    // Un bloc bordé : la tuile du service et, quand sa fiche est validée, l'icône de partage à droite du badge.
    // Toucher un service validé déplie son résumé (au lieu d'ouvrir la fiche).
    var code = echapper(e.service.code);
    var deplie = (e.statut === 'faite' && serviceDeplie === e.service.code);
    var action = (e.statut === 'faite') ? 'deplierService(\'' + code + '\')' : 'ouvrirService(\'' + code + '\')';
    html += '<div class="bloc-service"><div class="ligne-service ' + e.statut + (deplie ? ' deplie' : '') + '"><button class="service" onclick="' + action + '"' +
      (e.statut === 'faite' ? ' aria-expanded="' + deplie + '"' : '') + '>' +
      '<span class="pastille-etat">' + e.pastille + '</span>' +
      '<span class="texte-service"><strong>' + echapper(e.service.nom) + '</strong><span class="petit">' + echapper(e.detail) + '</span></span>' +
      e.badge + '</button>';
    if (e.statut === 'faite') {
      nbValidees++;
      html += '<button class="bouton-partage" onclick="partagerTexte(resumeDeLaFiche(lireFiche(\'' + echapper(e.fiche.id) + '\'), true))" ' +
        'aria-label="Partager le résumé : ' + echapper(e.service.nom) + '" title="Partager le résumé">' + ICONE_PARTAGE + '</button>';
    }
    html += '</div>' + (deplie ? htmlResumeService(e.fiche) : '') + '</div>';
  });
  if (groupe) html += '</div>';   // ferme le dernier groupe
  html += '</div>';
  if (nbValidees > 0) {
    html += '<button class="bouton bouton-ligne" onclick="partagerResumeDeLaVisite()">' + ICONE_PARTAGE +
      ' Partager le résumé de tous les services</button>';
  }
  remplacerContenu(zone, html);   // après une synchronisation : rien ne bouge si rien n'a changé
}

/**
 * État de la fiche du jour pour un service :
 *  statut 'faite' (validée, par moi ou un collègue), 'en-cours' (mon brouillon) ou 'a-faire',
 *  plus le texte, la pastille et le badge à afficher.
 */
function etatDuService(service, codeEtab, date) {
  var total = questionsDuService(service.fonction).length;   // « service » = un poste (voir postesDeLEtablissement)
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

/**
 * Juste après une validation : un bandeau « ✔ Urgences : fiche validée · 1 point à régler »
 * avec le bouton « Partager le résumé ». Il disparaît dès qu'on ouvre un autre service, ou avec ×.
 */
function htmlBandeauValidation() {
  var fiche = ficheJusteValidee ? lireFiche(ficheJusteValidee) : null;
  if (!fiche) return '';
  var nombre = pointsARegler(fiche).length;
  return '<div class="bandeau-validation"><div><strong>✔ ' + echapper(libelleService(fiche)) + ' : fiche validée</strong>' +
    '<span class="petit">' + (nombre ? nombre + ' point' + (nombre > 1 ? 's' : '') + ' à régler' : 'Tout est en ordre') + '</span></div>' +
    '<button class="bouton" onclick="partagerTexte(resumeDeLaFiche(lireFiche(ficheJusteValidee), true))">Partager le résumé</button>' +
    '<button class="bouton-fermer" onclick="ficheJusteValidee = null; afficherServices()" aria-label="Fermer">×</button></div>';
}

/** « 1 critique », « 2 importantes » ou « Conforme », à droite d'un service validé. */
function badgeAnomalies(anomalies) {
  var critiques = anomalies.filter(function (a) { return a.niveau === 'CRITIQUE'; }).length;
  var importantes = anomalies.filter(function (a) { return a.niveau === 'IMPORTANT'; }).length;
  if (critiques) return '<span class="badge critique">' + critiques + ' critique' + (critiques > 1 ? 's' : '') + '</span>';
  if (importantes) return '<span class="badge importante">' + importantes + ' importante' + (importantes > 1 ? 's' : '') + '</span>';
  return '<span class="badge conforme">Conforme</span>';
}

/** Service validé déplié sur l'accueil ('' = aucun). Un seul à la fois. */
var serviceDeplie = '';

/** Toucher un service validé : déplie son résumé, ou le replie s'il était déjà ouvert. */
function deplierService(codeService) {
  serviceDeplie = (serviceDeplie === codeService) ? '' : codeService;
  afficherServices();
}

/**
 * Le résumé rapide d'une fiche validée, sous sa tuile : les points à régler (et ce qui a été fait
 * sur place), puis « Modifier la fiche » si on en a le droit, et « Voir la fiche » (toutes les réponses).
 */
function htmlResumeService(fiche) {
  var points = pointsARegler(fiche);
  var html = '<div class="resume-service">';
  if (points.length === 0) {
    html += '<p class="conforme">✔ Tout est en ordre.</p>';
  } else {
    points.forEach(function (p) {
      var critique = (p.niveau === 'CRITIQUE');
      html += '<div class="point-service ' + (critique ? 'critique' : 'importante') + '">' +
        '<strong>' + (critique ? '✖ CRITIQUE' : '⚠ IMPORTANT') + ' · ' + echapper(p.message) + '</strong>' +
        (p.reponse.action ? '<span class="petit">Sur place : ' + echapper(p.reponse.action.toLowerCase()) + '</span>' : '') + '</div>';
    });
  }
  html += '<div class="boutons">';
  if (peutModifier(fiche)) html += '<button class="bouton" onclick="ouvrirFormulaire(\'' + echapper(fiche.id) + '\')">✎ Modifier la fiche</button>';
  html += '<button class="bouton" onclick="ouvrirDetail(\'' + echapper(fiche.id) + '\')">Voir la fiche</button></div>';
  return html + '</div>';
}

/** L'icône « partager » : trois points reliés (dessinée en SVG, elle prend la couleur du texte). */
var ICONE_PARTAGE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">' +
  '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/>' +
  '<path d="M8.3 10.8l7.4-4.4M8.3 13.2l7.4 4.4"/></svg>';

/**
 * « Partager le résumé de tous les services » : un seul message avec le résumé de CHAQUE fiche
 * validée de l'établissement pour cette date, quel que soit l'agent qui l'a remplie.
 * Les services sans fiche validée sont cités à la fin.
 */
function partagerResumeDeLaVisite() {
  var etab = trouver(configuration().etablissements, 'code', choixEtablissement);
  var texte = 'Résumé de la visite · ' + etab.nom + ' · ' + dateLisible(choixDate) + '\n';
  var sansFiche = [];
  postesDeLEtablissement(choixEtablissement).forEach(function (s) {
    var e = etatDuService(s, choixEtablissement, choixDate);
    if (e.statut === 'faite') texte += '\n' + resumeDeLaFiche(e.fiche, false);
    else sansFiche.push(s.nom);
  });
  if (sansFiche.length) texte += '\nPas encore de fiche : ' + sansFiche.join(', ') + '.\n';
  partagerTexte(texte);
}

/** L'agent a touché un service : ouvre la fiche existante du jour, ou une nouvelle fiche. */
function ouvrirService(codeService) {
  ficheJusteValidee = null;   // on passe à autre chose : le bandeau de validation disparaît
  var ficheExistante = chercherFicheDuJour(choixEtablissement, codeService, choixDate);
  if (ficheExistante) {
    ouvrirFormulaire(ficheExistante.id);
    return;
  }
  var config = configuration();
  var agent = agentConnecte();
  var etab = trouver(config.etablissements, 'code', choixEtablissement);
  var service = trouver(postesDeLEtablissement(choixEtablissement), 'code', codeService);   // un poste

  var nouvelleFiche = {
    id: nouvelIdentifiant(),
    dateVisite: choixDate,
    etabCode: etab.code, etabNom: etab.nom,
    serviceCode: service.fonction, serviceNom: service.fonctionNom,   // la grande fonction : ses questions
    sousServiceCode: service.sousCode, sousServiceNom: service.sousNom, // vide = la fonction elle-même
    agentCode: agent.code, agentNom: agent.nom,
    statut: 'BROUILLON', etatEnvoi: 'brouillon',
    creeLe: new Date().toISOString(),
    reponses: {}
  };
  //retenirFonctionParDefaut(service.fonction, service.sousCode);
  ouvrirFormulaire(null, nouvelleFiche);
}

/**
 * La fonction / le sous-service de la nouvelle fiche devient la valeur par défaut de l'agent
 * (le serveur l'enregistre aussi à la synchronisation, colonnes H et I de l'onglet Agents).
 * Les filtres par défaut de la liste et du tableau de bord seront recalculés.
 */
function retenirFonctionParDefaut(fonction, sousService) {
  var session = lireLocal('session', null);
  if (!session || (session.agent.fonction === fonction && (session.agent.sousService || '') === sousService)) return;
  session.agent.fonction = fonction;
  session.agent.sousService = sousService;
  ecrireLocal('session', session);
  filtresParDefautPour = '';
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

/**
 * Tuiles de « Ma visite » : chaque grande fonction de l'établissement (filtrée par choixFonction)
 * remplacée par ses sous-services (onglet SousServices), ou gardée telle quelle si elle n'en a pas.
 * Un poste = { code: 'URGENCES|URG_PED' (même forme que cleDuPoste), nom, fonction, fonctionNom, sousCode, sousNom }.
 */
function postesDeLEtablissement(codeEtab) {
  var sous = configuration().sousServices || [];   // ancienne configuration : pas de sous-services
  var postes = [];
  servicesDeLEtablissement(codeEtab).forEach(function (s) {
    if (choixFonction && s.code !== choixFonction) return;
    var liste = sous.filter(function (x) { return x.etab === codeEtab && x.fonction === s.code; });
    if (liste.length === 0) {
      postes.push({ code: s.code + '|' + s.code, nom: s.nom, fonction: s.code, fonctionNom: s.nom, sousCode: '', sousNom: '' });
    }
    liste.forEach(function (x) {
      postes.push({ code: s.code + '|' + x.code, nom: x.nom, fonction: s.code, fonctionNom: s.nom, sousCode: x.code, sousNom: x.nom });
    });
  });
  return postes;
}

/** Questions d'un service, dans l'ordre (déjà trié par le serveur). */
function questionsDuService(codeService) {
  return configuration().questions.filter(function (q) { return q.service === codeService; });
}

/** Fiche de l'agent connecté pour ce site, ce service et cette date (ou null). */
function chercherFicheDuJour(codeEtab, codeService, date) {
  var agent = agentConnecte();
  var fiches = toutesLesFiches().filter(function (f) {
    return f.etabCode === codeEtab && cleDuPoste(f) === codeService && f.dateVisite === date &&
      f.agentCode === agent.code && f.statut !== 'SUPPRIMEE';
  });
  return fiches.length > 0 ? fiches[0] : null;
}

/** Fiche VALIDÉE d'un autre agent pour ce site, ce service et cette date (ou null). */
function chercherFicheDuJourCollegue(codeEtab, codeService, date) {
  var agent = agentConnecte();
  var fiches = toutesLesFiches().filter(function (f) {
    return f.etabCode === codeEtab && cleDuPoste(f) === codeService && f.dateVisite === date &&
      f.agentCode !== agent.code && f.statut === 'VALIDEE';
  });
  return fiches.length > 0 ? fiches[0] : null;
}
