/*
  =====================================================================
  ÉCRAN « NOUVELLE FICHE » : choix de l'établissement, de la date
  et du service
  =====================================================================
  1. L'agent choisit l'établissement et la date de visite.
  2. L'application affiche les services de CET établissement
     (colonne « Services » de l'onglet Etablissements ; vide = tous).
     Un service sans question n'est pas affiché.
  3. L'agent touche un service : le formulaire de ce service s'ouvre.
     Si une fiche existe déjà pour ce site, ce service et cette date,
     elle est ouverte au lieu d'en créer une deuxième.
  =====================================================================
*/

// On mémorise le dernier choix pour ne pas le redemander à chaque fiche
var choixEtablissement = '';
var choixDate = '';

function afficherEcranChoix() {
  var config = configuration();
  if (!choixDate) choixDate = aujourdhui();

  // Liste déroulante des établissements, triés par nom
  var etablissements = config.etablissements.slice().sort(function (a, b) { return a.nom.localeCompare(b.nom); });
  var options = '<option value="">— Choisir —</option>';
  etablissements.forEach(function (e) {
    var selectionne = (e.code === choixEtablissement) ? ' selected' : '';
    options += '<option value="' + echapper(e.code) + '"' + selectionne + '>' +
      echapper(e.nom) /* + (e.district ? ' (' + echapper(e.district) + ')' : '') */ + '</option>';
  });

  document.getElementById('ecran-choix').innerHTML =
    '<div class="carte">' +
    '  <h2>' + echapper(config.params.nomFormulaire) + '</h2>' +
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

/** Affiche les tuiles des services disponibles pour l'établissement choisi. */
function afficherServices() {
  var zone = document.getElementById('zone-services');
  if (!choixEtablissement) {
    zone.innerHTML = '<p class="petit">Choisissez d\'abord un établissement.</p>';
    return;
  }
  var services = servicesDeLEtablissement(choixEtablissement);
  if (services.length === 0) {
    zone.innerHTML = '<p class="petit">Aucun service paramétré pour cet établissement.</p>';
    return;
  }

  var html = '<h3>Choisissez le service à superviser</h3><div class="tuiles">';
  services.forEach(function (s) {
    var ficheExistante = chercherFicheDuJour(choixEtablissement, s.code, choixDate);
    var nbQuestions = questionsDuService(s.code).length;
    html +=
      '<button class="tuile' + (ficheExistante ? ' deja-faite' : '') + '" onclick="ouvrirService(\'' + echapper(s.code) + '\')">' +
      '  <strong>' + echapper(s.nom) + '</strong>' +
      '  <span class="petit">' + (ficheExistante ? '✔ Déjà saisie — modifier' : nbQuestions + ' questions') + '</span>' +
      '</button>';
  });
  zone.innerHTML = html + '</div>';
}

/** L'agent a touché un service : ouvre la fiche existante du jour, ou une nouvelle fiche. */
function ouvrirService(codeService) {
  var ficheExistante = chercherFicheDuJour(choixEtablissement, codeService, choixDate);
  if (ficheExistante) {
    ouvrirFormulaire(ficheExistante.id);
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
