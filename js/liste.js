/*
  =====================================================================
  ÉCRANS « LISTE DES FICHES » ET « DÉTAIL D'UNE FICHE »
  =====================================================================
  - Un AGENT voit ses propres fiches.
  - Un SUPERVISEUR / ADMIN voit les fiches de tous les agents
    (celles des X derniers jours, reçues lors de la synchronisation).
  =====================================================================
*/

// Filtres choisis par l'utilisateur (gardés quand on change d'écran)
var filtreAuteur = 'moi';        // agent : 'moi' (mes fiches) ou 'perimetre' (tout mon établissement)
var filtreRecherche = '';
var filtreEtat = 'toutes';
var filtreService = '';
var filtreEtab = [];             // liste de codes d'établissements ; [] = tous
var filtresParDefautPour = '';   // code de l'agent pour qui les filtres par défaut ont été posés

/**
 * Filtres par défaut de la liste ET du tableau de bord, une fois par connexion :
 * le service de l'agent s'il est renseigné, sinon son type de service, sinon SES établissements
 * (liste : 0, 1 ou plusieurs selon le profil ; 0 = administrateur = tous).
 */
function appliquerFiltresParDefaut() {
  var agent = agentConnecte();
  if (!agent || filtresParDefautPour === agent.code) return;
  filtresParDefautPour = agent.code;
  var typeService = agent.typeService ? agent.typeService + (agent.service ? '|' + agent.service : '') : '';
  var config = configuration();
  var etabs = typeService ? [] : (agent.etablissements || []).filter(function (c) { return trouver(config.etablissements, 'code', c); });
  filtreService = tdbFiltres.typeService = typeService;
  filtreEtab = etabs;
  tdbFiltres.etab = etabs.slice();   // copie : changer un filtre ne change pas l'autre
  reinitialiserFiltresOnglets();     // chaque onglet du tableau de bord repart de ces filtres (tableau-de-bord.js)
}

/** Fiches visibles par l'utilisateur connecté (sans les fiches supprimées). */
function fichesVisibles() {
  var agent = agentConnecte();
  return toutesLesFiches().filter(function (f) {
    if (f.statut === 'SUPPRIMEE') return false;
    return estSuperviseur() || f.agentCode === agent.code;
  });
}

/** L'agent a-t-il un établissement dans la colonne Etablissements de l'onglet Agents ? */
function aUnPerimetre() {
  return (agentConnecte().etablissements || []).length > 0;
}

/**
 * PÉRIMÈTRE de l'agent : ses fiches + celles de son ÉTABLISSEMENT, tous types de service compris,
 * même saisies par un collègue. Même règle que ficheDansPerimetre() côté serveur (3_API.gs).
 * « strict » = true (tableau de bord) : seulement son établissement.
 */
function fichesDuPerimetre(strict) {
  return toutesLesFiches().filter(function (f) {
    if (f.statut === 'SUPPRIMEE') return false;
    return ficheDansMonPerimetre(f, strict);   // la règle elle-même, juste en dessous
  });
}

/** La règle elle-même, pour UNE fiche (utilisée aussi par le tableau de bord). */
function ficheDansMonPerimetre(f, strict) {
  var agent = agentConnecte();
  var etabs = agent.etablissements || [];
  var etabOk = etabs.length === 0 || etabs.indexOf(f.etabCode) >= 0;
  if (estSuperviseur()) return etabOk;
  if (strict && aUnPerimetre()) return etabOk;
  if (f.agentCode === agent.code) return true;
  return aUnPerimetre() && etabOk;
}

function afficherListe() {
  var config = configuration();
  appliquerFiltresParDefaut();

  // 1. On applique les filtres
  var recherche = filtreRecherche.toLowerCase();
  var source = (filtreAuteur === 'perimetre' && aUnPerimetre()) ? fichesDuPerimetre() : fichesVisibles();
  var fiches = source.filter(function (f) {
    if (filtreEtat !== 'toutes' && f.etatEnvoi !== filtreEtat) return false;
    if (!serviceCorrespond(f, filtreService)) return false;   // type de service ou service
    if (!etabCorrespond(f.etabCode, filtreEtab)) return false;
    if (recherche) {
      var texte = (f.etabNom + ' ' + libelleService(f) + ' ' + f.agentNom).toLowerCase();
      if (texte.indexOf(recherche) < 0) return false;
    }
    return true;
  });

  // 2. On trie : la visite la plus récente en premier
  fiches.sort(function (a, b) {
    if (a.dateVisite !== b.dateVisite) return a.dateVisite < b.dateVisite ? 1 : -1;
    return (a.modifieLe || '') < (b.modifieLe || '') ? 1 : -1;
  });

  // 3. Les filtres (en haut de l'écran)
  var optionsServices = '<option value="">Tous les types de service</option>';
  choixDuFiltreService(config).forEach(function (s) {   // fonctions puis leurs services
    optionsServices += '<option value="' + echapper(s.valeur) + '"' + (s.valeur === filtreService ? ' selected' : '') + '>' + echapper(s.nom) + '</option>';
  });
  var html =
    '<h2>Fiches (' + fiches.length + ')</h2>' +
    '<div class="filtres">' +
    (!estSuperviseur() && aUnPerimetre()
      ? '<select onchange="filtreAuteur = this.value; afficherListe()">' +
        '<option value="moi"' + (filtreAuteur === 'moi' ? ' selected' : '') + '>Mes fiches</option>' +
        '<option value="perimetre"' + (filtreAuteur === 'perimetre' ? ' selected' : '') + '>Tout mon établissement</option></select>'
      : '') +
    '  <input type="search" placeholder="Rechercher un établissement…" value="' + echapper(filtreRecherche) + '"' +
    '         oninput="filtreRecherche = this.value; afficherListe(); remettreLeCurseur(this)" id="champ-recherche">' +
    '  <select onchange="filtreService = this.value; afficherListe()">' + optionsServices + '</select>' +
    // Filtre établissement : seulement s'il y en a plusieurs
    (config.etablissements.length > 1
      ? '  <select onchange="filtreEtab = listeDEtabs(this.value); afficherListe()">' + htmlOptionsEtab(config, filtreEtab, (agentConnecte() || {}).etablissements) + '</select>'
      : '') +
    '  <select onchange="filtreEtat = this.value; afficherListe()">' +
         optionEtat('toutes', 'Toutes') + optionEtat('a_envoyer', 'À envoyer') +
         optionEtat('envoyee', 'Envoyées') + optionEtat('brouillon', 'Brouillons') +
    '  </select>' +
    '</div>';

  // 4. Une carte par fiche (au maximum 200 pour rester rapide)
  if (fiches.length === 0) {
    html += '<p class="petit">Aucune fiche.</p>';
  }
  fiches.slice(0, 200).forEach(function (f) {
    var conformite = conformiteDeLaFiche(f);
    var anomalies = (f.statut === 'VALIDEE') ? anomaliesDeLaFiche(f, config) : [];
    html +=
      '<div class="carte fiche-resume" onclick="ouvrirDetail(\'' + echapper(f.id) + '\')">' +
      '  <div class="infos">' +
      '    <strong>' + echapper(f.etabNom) + '</strong>' +
      '    <span class="petit">' + echapper(libelleService(f)) + ' · ' + dateLisible(f.dateVisite) +
             (f.agentCode !== agentConnecte().code ? ' · ' + echapper(f.agentNom) : '') +
             (conformite !== null ? ' · Conformité ' + conformite + '\u00a0%' : '') + '</span>' +
             pastilleAnomalies(anomalies) +
             etiquetteCoherence(f) +
      '  </div>' +
      etiquetteEtat(f) +
      '</div>';
  });
  if (fiches.length > 200) html += '<p class="petit">Seules les 200 premières fiches sont affichées : affinez la recherche.</p>';

  remplacerContenu(document.getElementById('ecran-liste'), html);   // rien ne bouge si rien n'a changé
  afficherEcran('ecran-liste');
}

function optionEtat(valeur, libelle) {
  return '<option value="' + valeur + '"' + (filtreEtat === valeur ? ' selected' : '') + '>' + libelle + '</option>';
}

/** Après avoir redessiné la liste, on remet le curseur dans le champ de recherche. */
function remettreLeCurseur(ancienChamp) {
  var champ = document.getElementById('champ-recherche');
  champ.focus();
  champ.setSelectionRange(champ.value.length, champ.value.length);
}

/** « ✖ 1 critique · 3 anomalies » sous une fiche (rien si aucune anomalie). */
function pastilleAnomalies(anomalies) {
  if (anomalies.length === 0) return '';
  var critiques = anomalies.filter(function (a) { return a.niveau === 'CRITIQUE'; }).length;
  return '<span class="pastille-anomalies' + (critiques ? ' critique' : '') + '">' +
    (critiques ? '✖ ' + critiques + ' critique' + (critiques > 1 ? 's' : '') + ' · ' : '⚠ ') +
    anomalies.length + ' anomalie' + (anomalies.length > 1 ? 's' : '') + '</span>';
}

/** Petite étiquette colorée indiquant l'état d'envoi (avec un symbole : pas seulement une couleur). */
/** Fiche validée qui ne respecte pas un contrôle : « Chiffres incohérents » (bloquant) ou « À vérifier » (avertissement). */
function etiquetteCoherence(f) {
  if (f.statut !== 'VALIDEE') return '';
  var incoherences = incoherencesDeLaFiche(f, configuration());
  if (incoherences.length === 0) return '';
  if (incoherences.some(function (x) { return x.niveau === 'BLOQUANT'; })) {
    return '<span class="etiquette erreur" title="Non comptée au tableau de bord">⚠ Chiffres incohérents</span>';
  }
  return '<span class="etiquette a_envoyer" title="Comptée, mais chiffres inhabituels">⚠ À vérifier</span>';
}

function etiquetteEtat(fiche) {
  if (fiche.messageEnvoi) return '<span class="etiquette erreur">✖ Erreur</span>';
  if (fiche.etatEnvoi === 'envoyee') return '<span class="etiquette envoyee">✔ Envoyée</span>';
  if (fiche.etatEnvoi === 'a_envoyer') return '<span class="etiquette a_envoyer">↑ À envoyer</span>';
  return '<span class="etiquette brouillon">✎ Brouillon</span>';
}

/** Taux de conformité d'une fiche (même calcul que sur le serveur, voir 4_Synchronisation.gs). */
function conformiteDeLaFiche(fiche) {
  var total = 0;
  var conformes = 0;
  configuration().questions.forEach(function (q) {
    var r = fiche.reponses[q.id];
    if (q.typeService === fiche.typeServiceCode && q.reponseAttendue && r && (r.valeur === 'OUI' || r.valeur === 'NON')) {
      total++;
      if (r.valeur === q.reponseAttendue) conformes++;
    }
  });
  return total ? Math.round(conformes * 100 / total) : null;
}


/* ---------------------------------------------------------------------
 *  DÉTAIL D'UNE FICHE (lecture seule)
 * --------------------------------------------------------------------- */

function ouvrirDetail(id) {
  var f = lireFiche(id);
  if (!f) { afficherListe(); return; }

  var html =
    '<div class="carte">' +
    '  <h2>' + echapper(f.etabNom) + '</h2>' +
    '  <div>' + echapper(libelleService(f)) + ' · ' + dateLisible(f.dateVisite) + '</div>' +
    '  <div class="petit">Saisie par ' + echapper(f.agentNom) +
         (f.modifieLe ? ' · modifiée le ' + dateHeureLisible(f.modifieLe) : '') + '</div>' +
    '  <div style="margin-top:8px">' + etiquetteEtat(f) + '</div>' +
    (f.messageEnvoi ? '<p class="message-erreur">' + echapper(f.messageEnvoi) + '</p>' : '') +
    '</div>' +
    '<div class="carte">';

  // Questions en anomalie dans cette fiche : { 'Q7': { niveau, message } }
  var anomalies = {};
  anomaliesDeLaFiche(f, configuration()).forEach(function (a) { anomalies[a.questionId] = a; });

  questionsDuTypeService(f.typeServiceCode).forEach(function (q) {
    var r = f.reponses[q.id];
    if (!r) return; // question non répondue ou cachée
    // Fond rouge (CRITIQUE) ou orange (IMPORTANT) si la réponse déclenche une règle de l'onglet Alertes
    var niveau = anomalies[q.id] ? anomalies[q.id].niveau : '';
    var classeAlerte = niveau === 'CRITIQUE' ? ' alerte-critique' : niveau === 'IMPORTANT' ? ' alerte-importante' : '';
    html +=
      '<div class="ligne-reponse' + classeAlerte + '">' +
      '  <div class="q">' + echapper(q.libelle) + '</div>' +
      '  <div class="r">' + echapper(texteReponse(q, r)) + ' ' + marqueConformite(q, r, anomalies[q.id]) + '</div>' +
      (r.action ? '<div class="c">Sur place : ' + echapper(r.action.toLowerCase()) + '</div>' : '') +
      (r.commentaire ? '<div class="c">« ' + echapper(r.commentaire) + ' »</div>' : '') +
      '</div>';
  });
  html += '</div><div class="boutons">' +
    '<button class="bouton" onclick="afficherListe()">← Retour</button>';
  // Le résumé à partager (points à régler), pour une fiche validée
  if (f.statut === 'VALIDEE') {
    html += '<button class="bouton" onclick="partagerTexte(resumeDeLaFiche(lireFiche(\'' + echapper(f.id) + '\'), true))">Partager le résumé</button>';
  }
  if (peutModifier(f)) {
    html += '<button class="bouton" onclick="ouvrirFormulaire(\'' + echapper(f.id) + '\')">✎ Modifier</button>' +
            '<button class="bouton bouton-danger" onclick="supprimerFiche(\'' + echapper(f.id) + '\')">Supprimer</button>';
  }
  html += '</div>';

  document.getElementById('ecran-detail').innerHTML = html;
  afficherEcran('ecran-detail');
}

/** Transforme une réponse en texte lisible. */
function texteReponse(q, r) {
  var texte = Array.isArray(r.valeur) ? r.valeur.join(', ') : String(r.valeur === undefined ? '' : r.valeur);
  if (q.type === 'DATE' && texte) texte = dateLisible(texte);
  if (q.type === 'OUI_NON_NOMBRE' && r.valeur === 'OUI') texte += ' (' + r.nombre + ')';
  if (r.autre) texte += ' — Autre : ' + r.autre;
  return texte;
}

/** « ✖ Anomalie… » pour une question en anomalie, « ✔ Conforme » pour une réponse attendue. */
function marqueConformite(q, r, anomalie) {
  if (anomalie) {
    // Même mot et même symbole que dans le formulaire et le tableau de bord
    var titre = anomalie.niveau === 'CRITIQUE' ? '✖ CRITIQUE' : anomalie.niveau === 'IMPORTANT' ? '⚠ IMPORTANT' : '✖ Anomalie';
    var classe = anomalie.niveau === 'IMPORTANT' ? 'non-conforme-important' : 'non-conforme';
    return '<span class="' + classe + ' petit">' + titre +
      (anomalie.message !== q.libelle ? ' : ' + echapper(anomalie.message) : '') + '</span>';
  }
  if (q.reponseAttendue && r.valeur === q.reponseAttendue) return '<span class="conforme petit">✔ Conforme</span>';
  return '';
}

/**
 * Règles de modification (les mêmes sont vérifiées sur le serveur) :
 *  - seul l'auteur de la fiche (ou un ADMIN) peut la modifier ;
 *  - un brouillon ou une fiche pas encore envoyée : toujours modifiable ;
 *  - une fiche envoyée : modifiable par un superviseur, ou par l'agent si
 *    MODIFICATION_APRES_ENVOI = OUI et dans le délai DELAI_MODIFICATION_JOURS.
 */
function peutModifier(fiche) {
  var agent = agentConnecte();
  var params = configuration().params;
  if (fiche.agentCode !== agent.code && agent.role !== 'ADMIN') return false;
  if (fiche.etatEnvoi !== 'envoyee') return true;
  if (estSuperviseur()) return true;
  return params.modificationApresEnvoi && joursDepuis(fiche.dateVisite) <= params.delaiModificationJours;
}

/**
 * Supprimer une fiche :
 *  - jamais envoyée -> effacée tout de suite du téléphone ;
 *  - déjà envoyée   -> marquée SUPPRIMEE et envoyée au serveur (elle reste
 *    visible dans le Sheet avec le statut SUPPRIMEE, pour la traçabilité).
 */
function supprimerFiche(id) {
  if (!confirm('Supprimer cette fiche ?')) return;
  var fiche = lireFiche(id);
  if (!fiche.synchroLe) {
    supprimerFicheLocale(id);
  } else {
    fiche.statut = 'SUPPRIMEE';
    fiche.etatEnvoi = 'a_envoyer';
    fiche.modifieLe = new Date().toISOString();
    enregistrerFicheLocale(fiche);
    synchroniser(false);
  }
  afficherMessage('Fiche supprimée.');
  afficherListe();
}
