/*
  =====================================================================
  ÉCRAN « MA VISITE » : l'établissement du jour et ses types de service
  =====================================================================
  1. L'établissement est celui de l'agent (colonne Etablissements de
     l'onglet Agents) ; le bouton « Changer » permet d'en choisir un
     autre, ou une autre date.
  2. L'application affiche les types de service de CET établissement
     (colonne « Types de service » de l'onglet Etablissements ; vide = tous),
     avec l'état de la fiche du jour : à faire, en cours, validée.
     Toucher un type de service validé déplie son résumé rapide (points à
     régler, « Modifier la fiche », « Voir la fiche »). Une fiche validée
     se partage d'un toucher (icône à droite) ; un bouton partage le
     résumé de tous les types de service d'un coup.
     Une fiche validée par un collègue compte aussi : chacun remplit
     pour son type de service.
  3. L'agent touche un type de service à faire ou en cours : sa fiche s'ouvre
     (ou une nouvelle).
  =====================================================================
*/

// On mémorise le dernier choix pour ne pas le redemander à chaque fiche
var choixEtablissement = '';
var choixDate = '';
var choixTypeService = null;   // type de service affiché ('' = tous) ; null = pas encore choisi
var rechercheService = '';     // texte du champ « Rechercher un service » ('' = tous les services)
var SEUIL_RECHERCHE = 6;       // le champ de recherche apparaît à partir de ce nombre de tuiles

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
  // Par défaut : le type de service de l'agent (colonne « Type de service » de l'onglet Agents) ; vide = toutes
  if (choixTypeService === null) choixTypeService = agent.typeService || '';
  var optionsTypesService = '<option value="">Tous les types de service</option>';
  typesServiceDeLEtablissement(choixEtablissement).forEach(function (s) {
    optionsTypesService += '<option value="' + echapper(s.code) + '"' + (s.code === choixTypeService ? ' selected' : '') + '>' + echapper(s.nom) + '</option>';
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
    '    <select id="choix-etablissement" onchange="choixEtablissement = this.value; viderRechercheService(); afficherServices()">' + options + '</select>' +
    '  </label>' +
    '  <label>Type de service' +
    '    <select id="choix-type-service" onchange="choixTypeService = this.value; afficherServices()">' + optionsTypesService + '</select>' +
    '  </label>' +
    '  <label>Date de la visite' +
    '    <input type="date" id="choix-date" value="' + choixDate + '" max="' + aujourdhui() + '"' +
    '           onchange="choixDate = this.value; afficherServices()">' +
    '  </label>' +
    '</div>' +
    // Hors de « zone-services » : la liste se redessine à chaque lettre tapée sans faire perdre le clavier
    '<div class="zone-recherche-service" id="zone-recherche-service" hidden>' +
    '  <input type="search" id="recherche-service" placeholder="Rechercher un service…" aria-label="Rechercher un service" autocomplete="off"' +
    '         value="' + echapper(rechercheService) + '" oninput="rechercheService = this.value; afficherServices()"' +
    '         onkeydown="if (event.key === \'Enter\') this.blur()">' +
    '</div>' +
    '<div id="zone-services"></div>';

  afficherEcran('ecran-choix');
  afficherServices();
}

/** Icône de la pastille du type de service (une croix de soins dans un cercle). */
var ICONE_TYPE_SERVICE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/>' +
  '<path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';

/** Bouton « Changer » : montre ou cache le choix de l'établissement et de la date. */
function basculerChangerVisite() {
  var zone = document.getElementById('zone-changer');
  zone.hidden = !zone.hidden;
}

/** Affiche la carte de la visite et la liste des types de service, avec l'état de la fiche du jour. */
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
  var postes = postesDeLEtablissement(choixEtablissement);   // une tuile par service (ou par type de service sans services)
  var etats = postes.map(function (s) { return etatDuService(s, choixEtablissement, choixDate); });
  var faits = etats.filter(function (e) { return e.statut === 'faite'; }).length;
  var pourcentage = postes.length ? Math.round(faits * 100 / postes.length) : 0;
  // Champ « Rechercher un service » : seulement quand la liste est longue (ou qu'une recherche est en cours)
  document.getElementById('zone-recherche-service').hidden = !(postes.length >= SEUIL_RECHERCHE || rechercheService);
  var affiches = etats.filter(function (e) { return correspondARecherche(e.poste, rechercheService); });
  var agent = agentConnecte() || {};   // son service par défaut est détaché en haut (voir estServiceParDefaut)

  // Le type de service de la visite, en pastille sous l'établissement : le compteur « N services sur M »
  // porte sur lui. Toucher la pastille ouvre « Changer » (même effet que le bouton).
  var typeChoisi = choixTypeService ? trouver(configuration().typesService, 'code', choixTypeService) : null;
  var pastilleType = '<button class="pastille-type-service' + (typeChoisi ? '' : ' tous') + '" onclick="basculerChangerVisite()" ' +
    'aria-label="Type de service : ' + echapper(typeChoisi ? typeChoisi.nom : 'tous') + '. Changer">' + ICONE_TYPE_SERVICE +
    '<span>' + echapper(typeChoisi ? typeChoisi.nom : 'Tous les types de service') + '</span></button>';

  remplacerContenu(carte,
    '<div class="ligne-visite">' +
    '  <div><span class="surtitre">' + (choixDate === aujourdhui() ? 'Visite en cours' : 'Visite du ' + dateLisible(choixDate)) + '</span>' +
    '  <strong>' + echapper(etab.nom) + '</strong>' + pastilleType + '</div>' +
    '  <button class="bouton bouton-clair" onclick="basculerChangerVisite()">Changer</button>' +
    '</div>' +
    '<div class="ligne-visite petit"><span>' + faits + ' service' + (faits > 1 ? 's' : '') + ' sur ' + postes.length + ' fait' + (faits > 1 ? 's' : '') + '</span>' +
    '<strong>' + pourcentage + ' %</strong></div>' +
    '<div class="progression"><div style="width:' + pourcentage + '%"></div></div>');

  if (postes.length === 0) {
    remplacerContenu(zone, '<p class="petit">Aucun type de service paramétré pour cet établissement.</p>');
    return;
  }

  var html = htmlBandeauValidation();
  // Une saisie commencée : un gros bouton pour la reprendre
  var enCours = etats.filter(function (e) { return e.statut === 'en-cours'; })[0];
  if (enCours) {
    html += '<button class="bouton bouton-principal bouton-reprendre" onclick="ouvrirService(\'' + echapper(enCours.poste.code) + '\')">' +
      'Reprendre : ' + echapper(enCours.poste.nom) + ' (' + enCours.repondues + ' / ' + enCours.total + ') ›</button>';
  }
  // Le service par défaut de l'agent, détaché en haut pour l'ouvrir d'un geste (caché pendant une recherche)
  var parDefaut = rechercheService ? null : etats.filter(function (e) { return estServiceParDefaut(e.poste, agent); })[0];
  if (parDefaut) {
    html += '<h3 class="surtitre">Votre service</h3><div class="liste-services service-par-defaut">' + htmlTuileService(parDefaut, true) + '</div>';
  }
  if (affiches.length === 0) {
    html += '<h3 class="surtitre">Services de l\'établissement</h3>' +
      '<p class="petit">Aucun service ne correspond à « ' + echapper(rechercheService) + ' ». ' +
      '<button class="bouton-lien" onclick="viderRechercheService(); afficherServices()">Tout afficher</button></p>';
  }
  var nbValidees = etats.filter(function (e) { return e.statut === 'faite'; }).length;   // toutes, même cachées par la recherche
  // UNE liste, sous un seul titre (comme avant la v1.33) : l'état de chaque service se lit sur sa ligne
  // (pastille, « À faire · 7 questions », badge). Ordre : 1. renseignés (du plus critique au moins critique),
  // 2. brouillons, 3. à faire ; dans chaque groupe, ordre alphabétique (à criticité égale pour le 1).
  var tuiles = [];
  ['faite', 'en-cours', 'a-faire'].forEach(function (statut) {
    // Le service détaché en haut (« Votre service ») n'est pas répété dans la liste
    var groupe = affiches.filter(function (e) { return e.statut === statut && e !== parDefaut; });
    groupe.sort(function (a, b) {
      if (statut === 'faite') {
        var ecart = comparerCriticite(a.criticite, b.criticite);
        if (ecart) return ecart;
      }
      return comparerNoms(a.poste.nom, b.poste.nom);
    });
    tuiles = tuiles.concat(groupe);
  });
  if (tuiles.length > 0) {
    // Regroupés par type de service (ordre de l'onglet Types de service), comme avant la v1.33 :
    // « Accueil · 4 services », puis ses services en retrait, dans l'ordre ci-dessus.
    // Un type de service sans services reste une tuile seule, sans titre de groupe.
    var ordreTypes = [];
    postes.forEach(function (p) { if (ordreTypes.indexOf(p.typeService) < 0) ordreTypes.push(p.typeService); });
    html += '<h3 class="surtitre">Services de l\'établissement</h3><div class="liste-services">';
    ordreTypes.forEach(function (type) {
      var duType = tuiles.filter(function (e) { return e.poste.typeService === type; });
      if (duType.length === 0) return;
      if (!duType[0].poste.serviceCode) { duType.forEach(function (e) { html += htmlTuileService(e, false); }); return; }
      var duGroupe = function (x) { return x.poste.serviceCode && x.poste.typeService === type; };
      var nb = etats.filter(duGroupe).length;
      var nbAffiches = affiches.filter(duGroupe).length;   // avec une recherche : « 2 services sur 26 »
      html += '<div class="groupe-services" role="group" aria-label="' + echapper(duType[0].poste.typeServiceNom) + '">' +
        '<div class="titre-groupe">' + echapper(duType[0].poste.typeServiceNom) + ' <span class="petit">· ' +
        (nbAffiches < nb ? nbAffiches + ' service' + (nbAffiches > 1 ? 's' : '') + ' sur ' + nb : nb + ' service' + (nb > 1 ? 's' : '')) + '</span></div>';
      duType.forEach(function (e) { html += htmlTuileService(e, false, true); });
      html += '</div>';
    });
    html += '</div>';
  }
  if (nbValidees > 0) {
    html += '<button class="bouton bouton-ligne" onclick="partagerResumeDeLaVisite()">' + ICONE_PARTAGE +
      ' Partager le résumé de tous les services</button>';
  }
  remplacerContenu(zone, html);   // après une synchronisation : rien ne bouge si rien n'a changé
}

/**
 * Recherche dans « Ma visite » : chaque mot tapé doit se trouver dans le nom du service ou de son type
 * de service, sans tenir compte des accents ni des majuscules (« pedia » trouve « Urgences pédiatriques »).
 */
function correspondARecherche(poste, texte) {
  var sansAccents = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var cible = sansAccents(poste.nom + ' ' + poste.typeServiceNom);
  return sansAccents(texte).split(/\s+/).every(function (mot) { return cible.indexOf(mot) >= 0; });
}

/**
 * Une tuile de « Ma visite » : un bloc bordé avec le bouton du service et, quand sa fiche est validée,
 * l'icône de partage à droite du badge. Toucher un service validé déplie son résumé (au lieu d'ouvrir la fiche).
 * enHaut : tuile détachée « Votre service » (bordure bleue).
 * dansGroupe : tuile placée sous le titre de son type de service ; sinon (« Votre service »), le type de service
 * est rappelé au-dessus du nom du service.
 * Un brouillon a un bouton « Abandonner » à droite.
 */
function htmlTuileService(e, enHaut, dansGroupe) {
  var code = echapper(e.poste.code);
  var deplie = (e.statut === 'faite' && serviceDeplie === e.poste.code);
  var action = (e.statut === 'faite') ? 'deplierService(\'' + code + '\')' : 'ouvrirService(\'' + code + '\')';
  var html = '<div class="bloc-service"><div class="ligne-service ' + e.statut + (deplie ? ' deplie' : '') + (enHaut ? ' par-defaut' : '') + '">' +
    '<button class="service" onclick="' + action + '"' + (e.statut === 'faite' ? ' aria-expanded="' + deplie + '"' : '') + '>' +
    '<span class="pastille-etat">' + e.pastille + '</span>' +
    '<span class="texte-service">' +
    (e.poste.serviceCode && !dansGroupe ? '<span class="petit">' + echapper(e.poste.typeServiceNom) + '</span>' : '') +
    '<strong>' + echapper(e.poste.nom) + '</strong>' +
    '<span class="petit">' + echapper(e.detail) + '</span></span>' +
    e.badge + '</button>';
  if (e.statut === 'faite') {
    html += '<button class="bouton-partage" onclick="partagerTexte(resumeDeLaFiche(lireFiche(\'' + echapper(e.fiche.id) + '\'), true))" ' +
      'aria-label="Partager le résumé : ' + echapper(e.poste.nom) + '" title="Partager le résumé">' + ICONE_PARTAGE + '</button>';
  }
  if (e.statut === 'en-cours' && e.mienne) {
    html += '<button class="bouton-partage bouton-abandon" onclick="abandonnerBrouillon(\'' + echapper(e.fiche.id) + '\')" ' +
      'aria-label="Abandonner le brouillon : ' + echapper(e.poste.nom) + '" title="Abandonner le brouillon">' + ICONE_ABANDON + '</button>';
  }
  return html + '</div>' + (deplie ? htmlResumeService(e.fiche) : '') + '</div>';
}

/** Criticité d'une fiche renseignée : [critiques, importantes, informations]. */
function criticiteDesAnomalies(anomalies) {
  return ['CRITIQUE', 'IMPORTANT', 'INFO'].map(function (niveau) {
    return anomalies.filter(function (a) { return a.niveau === niveau; }).length;
  });
}

/** Plus critique d'abord : plus de critiques, puis (à égalité) plus d'importantes, puis plus d'informations. */
function comparerCriticite(a, b) {
  for (var i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i] - a[i];
  return 0;
}

/** Ordre alphabétique français, sans tenir compte des accents ni des majuscules. */
function comparerNoms(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'fr', { sensitivity: 'base' });
}

/**
 * Abandonner un brouillon (croix de sa tuile) : la fiche et ses réponses sont effacées du téléphone.
 * Un brouillon n'est jamais envoyé : le serveur n'en sait rien.
 */
function abandonnerBrouillon(id) {
  var fiche = lireFiche(id);
  if (!fiche || fiche.statut !== 'BROUILLON') return;
  if (!confirm('Abandonner le brouillon « ' + libelleService(fiche) + ' » ? Ses réponses seront effacées.')) return;
  supprimerFicheLocale(id);
  var enCours = lireLocal('ficheEnCours', null);
  if (enCours && enCours.id === id) effacerLocal('ficheEnCours');
  afficherMessage('Brouillon abandonné.');
  afficherServices();
}

/**
 * Tuile du service par défaut de l'agent (colonnes « Type de service » et « Service » de l'onglet Agents,
 * mises à jour par sa dernière fiche validée). Sans service par défaut : la tuile de son type de service,
 * si ce type n'est pas découpé en services. Sans type de service par défaut : aucune tuile.
 */
function estServiceParDefaut(poste, agent) {
  if (!agent.typeService || poste.typeService !== agent.typeService) return false;
  return (poste.serviceCode || '') === (agent.service || '');
}

/** Efface la recherche (autre établissement, déconnexion, « Tout afficher »). */
function viderRechercheService() {
  rechercheService = '';
  var champ = document.getElementById('recherche-service');
  if (champ) champ.value = '';
}

/**
 * État de la fiche du jour pour un type de service :
 *  statut 'faite' (validée, par moi ou un collègue), 'en-cours' (mon brouillon) ou 'a-faire',
 *  plus le texte, la pastille et le badge à afficher.
 */
function etatDuService(poste, codeEtab, date) {
  var total = questionsDuTypeService(poste.typeService).length;   // poste : voir postesDeLEtablissement
  var mienne = chercherFicheDuJour(codeEtab, poste.code, date);
  var fiche = mienne || chercherFicheDuJourCollegue(codeEtab, poste.code, date);
  var e = { poste: poste, total: total, fiche: fiche, badge: '', mienne: !!mienne, criticite: [0, 0, 0] };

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
    var anomalies = anomaliesDeLaFiche(fiche, configuration());
    e.badge = badgeAnomalies(anomalies);
    e.criticite = criticiteDesAnomalies(anomalies);   // pour ranger les services renseignés
  }
  return e;
}

/**
 * Juste après une validation : un bandeau « ✔ Urgences : fiche validée · 1 point à régler »
 * avec le bouton « Partager le résumé ». Il disparaît dès qu'on ouvre un autre type de service, ou avec ×.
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

/** « 1 critique », « 2 importantes » ou « Conforme », à droite d'un type de service validé. */
function badgeAnomalies(anomalies) {
  var critiques = anomalies.filter(function (a) { return a.niveau === 'CRITIQUE'; }).length;
  var importantes = anomalies.filter(function (a) { return a.niveau === 'IMPORTANT'; }).length;
  if (critiques) return '<span class="badge critique">' + critiques + ' critique' + (critiques > 1 ? 's' : '') + '</span>';
  if (importantes) return '<span class="badge importante">' + importantes + ' importante' + (importantes > 1 ? 's' : '') + '</span>';
  return '<span class="badge conforme">Conforme</span>';
}

/** Type de service validé déplié sur l'accueil ('' = aucun). Un seul à la fois. */
var serviceDeplie = '';

/** Toucher un type de service validé : déplie son résumé, ou le replie s'il était déjà ouvert. */
function deplierService(codePoste) {
  serviceDeplie = (serviceDeplie === codePoste) ? '' : codePoste;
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
// Croix : abandonner un brouillon
var ICONE_ABANDON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">' +
  '<path d="M6 6l12 12M18 6L6 18" stroke-linecap="round"/></svg>';
var ICONE_PARTAGE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">' +
  '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/>' +
  '<path d="M8.3 10.8l7.4-4.4M8.3 13.2l7.4 4.4"/></svg>';

/**
 * « Partager le résumé de tous les types de service » : un seul message avec le résumé de CHAQUE fiche
 * validée de l'établissement pour cette date, quel que soit l'agent qui l'a remplie.
 * Les types de service sans fiche validée sont cités à la fin.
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

/** L'agent a touché un type de service : ouvre la fiche existante du jour, ou une nouvelle fiche. */
function ouvrirService(codePoste) {
  ficheJusteValidee = null;   // on passe à autre chose : le bandeau de validation disparaît
  var ficheExistante = chercherFicheDuJour(choixEtablissement, codePoste, choixDate);
  if (ficheExistante) {
    ouvrirFormulaire(ficheExistante.id);
    return;
  }
  var config = configuration();
  var agent = agentConnecte();
  var etab = trouver(config.etablissements, 'code', choixEtablissement);
  var poste = trouver(postesDeLEtablissement(choixEtablissement), 'code', codePoste);   // un poste

  var nouvelleFiche = {
    id: nouvelIdentifiant(),
    dateVisite: choixDate,
    etabCode: etab.code, etabNom: etab.nom,
    typeServiceCode: poste.typeService, typeServiceNom: poste.typeServiceNom,   // le type de service : ses questions
    serviceCode: poste.serviceCode, serviceNom: poste.serviceNom, // vide = le type de service lui-même
    agentCode: agent.code, agentNom: agent.nom,
    statut: 'BROUILLON', etatEnvoi: 'brouillon',
    creeLe: new Date().toISOString(),
    reponses: {}
  };
  //retenirTypeServiceParDefaut(poste.typeService, poste.serviceCode);
  ouvrirFormulaire(null, nouvelleFiche);
}

/**
 * Le type de service / le service de la nouvelle fiche devient la valeur par défaut de l'agent
 * (le serveur l'enregistre aussi à la synchronisation, colonnes H et I de l'onglet Agents).
 * Les filtres par défaut de la liste et du tableau de bord seront recalculés.
 */
function retenirTypeServiceParDefaut(typeService, service) {
  var session = lireLocal('session', null);
  if (!session || (session.agent.typeService === typeService && (session.agent.service || '') === service)) return;
  session.agent.typeService = typeService;
  session.agent.service = service;
  ecrireLocal('session', session);
  filtresParDefautPour = '';
}

/* ---------- Premier choix du type de service (écran bloquant) ---------- */

/**
 * Un AGENT sans type de service par défaut (colonne H de l'onglet Agents vide : nouvel agent qui
 * n'a encore validé aucune fiche) doit en choisir un avant de continuer : c'est lui qui est proposé
 * en premier (« Votre service ») et qui sert de filtre par défaut.
 * Appelée au démarrage de l'application et après chaque synchronisation.
 * Un seul type de service possible : il est choisi d'office, sans rien demander.
 */
function verifierTypeServiceParDefaut() {
  var agent = agentConnecte();
  var bloc = document.getElementById('choix-obligatoire');
  // PIN provisoire à changer d'abord : on attend la fermeture de l'écran du PIN (fermerChangementPin la rappelle)
  if (ecranVisible() === 'ecran-pin') { bloc.hidden = true; return; }
  var types = (agent && agent.role === 'AGENT' && !agent.typeService && !sansEtablissement()) ? typesServiceProposes() : [];
  if (types.length === 1) { choisirTypeServiceParDefaut(types[0].code); return; }
  bloc.hidden = types.length === 0;
  if (types.length === 0) return;
  document.getElementById('liste-choix-obligatoire').innerHTML = types.map(function (s) {
    return '<button class="bouton" onclick="choisirTypeServiceParDefaut(\'' + echapper(s.code) + '\')">' + echapper(s.nom) + '</button>';
  }).join('');
}

/** Types de service proposés dans au moins un des établissements de l'agent (ordre de l'onglet Types de service). */
function typesServiceProposes() {
  var config = configuration();
  var codes = {};
  config.etablissements.forEach(function (e) {
    typesServiceDeLEtablissement(e.code).forEach(function (s) { codes[s.code] = true; });
  });
  return config.typesService.filter(function (s) { return codes[s.code]; });
}

/**
 * L'agent a choisi : on l'enregistre sur le téléphone tout de suite (il peut continuer, même sans réseau)
 * et on le note « à envoyer » : la synchronisation le transmet au serveur (colonne H de l'onglet Agents),
 * pour qu'il ne soit pas redemandé sur un autre téléphone.
 */
function choisirTypeServiceParDefaut(code) {
  retenirTypeServiceParDefaut(code, '');
  ecrireLocal('typeServiceChoisi', code);
  document.getElementById('choix-obligatoire').hidden = true;
  choixTypeService = code;
  if (ecranVisible() === 'ecran-choix') afficherEcranChoix();
  setTimeout(function () { synchroniser(false); }, 0);   // après une synchronisation en cours, s'il y en a une
}

/** Types de service d'un établissement qui ont au moins une question, dans l'ordre de l'onglet Types de service. */
function typesServiceDeLEtablissement(codeEtab) {
  var config = configuration();
  var etab = trouver(config.etablissements, 'code', codeEtab);
  return config.typesService.filter(function (s) {
    var proposeDansLEtab = etab.typesService.length === 0 || etab.typesService.indexOf(s.code) >= 0;
    return proposeDansLEtab && questionsDuTypeService(s.code).length > 0;
  });
}

/**
 * Tuiles de « Ma visite » : chaque type de service de l'établissement (filtré par choixTypeService)
 * remplacé par ses services (onglet Services), ou gardé tel quel s'il n'en a pas.
 * Un poste = { code: 'URGENCES|URG_PED' (même forme que cleDuPoste), nom, typeService, typeServiceNom, serviceCode, serviceNom }.
 */
function postesDeLEtablissement(codeEtab) {
  var listeServices = configuration().services || [];   // ancienne configuration : pas de services
  var postes = [];
  typesServiceDeLEtablissement(codeEtab).forEach(function (s) {
    if (choixTypeService && s.code !== choixTypeService) return;
    var liste = listeServices.filter(function (x) { return x.etab === codeEtab && x.typeService === s.code; });
    if (liste.length === 0) {
      postes.push({ code: s.code + '|' + s.code, nom: s.nom, typeService: s.code, typeServiceNom: s.nom, serviceCode: '', serviceNom: '' });
    }
    liste.forEach(function (x) {
      postes.push({ code: s.code + '|' + x.code, nom: x.nom, typeService: s.code, typeServiceNom: s.nom, serviceCode: x.code, serviceNom: x.nom });
    });
  });
  return postes;
}

/** Questions d'un type de service, dans l'ordre (déjà trié par le serveur). */
function questionsDuTypeService(codeTypeService) {
  return configuration().questions.filter(function (q) { return q.typeService === codeTypeService; });
}

/** Fiche de l'agent connecté pour ce site, ce type de service et cette date (ou null). */
function chercherFicheDuJour(codeEtab, codeTypeService, date) {
  var agent = agentConnecte();
  var fiches = toutesLesFiches().filter(function (f) {
    return f.etabCode === codeEtab && cleDuPoste(f) === codeTypeService && f.dateVisite === date &&
      f.agentCode === agent.code && f.statut !== 'SUPPRIMEE';
  });
  return fiches.length > 0 ? fiches[0] : null;
}

/** Fiche VALIDÉE d'un autre agent pour ce site, ce type de service et cette date (ou null). */
function chercherFicheDuJourCollegue(codeEtab, codeTypeService, date) {
  var agent = agentConnecte();
  var fiches = toutesLesFiches().filter(function (f) {
    return f.etabCode === codeEtab && cleDuPoste(f) === codeTypeService && f.dateVisite === date &&
      f.agentCode !== agent.code && f.statut === 'VALIDEE';
  });
  return fiches.length > 0 ? fiches[0] : null;
}
