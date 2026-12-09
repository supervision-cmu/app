/*
  =====================================================================
  CONSOLE D'ADMINISTRATION : ÉTABLISSEMENTS, TYPES DE SERVICE, SERVICES,
  QUESTIONS, CONTRÔLES, ALERTES, INDICATEURS, PARAMÈTRES
  =====================================================================
  - Onglets en haut de la console : Agents | Établissements | Types de service | Services.
  - Ajouter, modifier, désactiver, supprimer une ligne des onglets du même nom du Google Sheet.
  - Le CODE ne change plus après la création (fiches, questions et agents y font référence).
  - Le serveur refuse de supprimer ce qui est utilisé : on DÉSACTIVE alors (case « Actif »).
  - Après chaque modification, le serveur renvoie la nouvelle configuration : l'écran « Ma visite »
    de l'administrateur est à jour tout de suite ; les autres téléphones à leur prochaine synchronisation.
  - Les cinq derniers onglets sont décrits par REF_ADMIN[type].champs : un seul formulaire les dessine tous
    (ouvrirFicheGenerique). Les trois premiers gardent leur formulaire propre (cases à cocher).
  =====================================================================
*/

var adminOnglet = 'AGENTS';   // onglet affiché dans la console
var adminRef = {};            // adminRef.TYPES_SERVICE = lignes reçues du serveur (actives ou non)

var adminFiltreTypeService = '';   // onglet Questions : type de service affiché ('' = tous)

var TYPES_QUESTION_ADMIN = [['OUI_NON', 'Oui / Non'], ['OUI_NON_NOMBRE', 'Oui / Non + nombre'], ['NOMBRE', 'Nombre'],
  ['TEXTE', 'Texte court'], ['TEXTE_LONG', 'Texte long'], ['CHOIX', 'Choix unique'], ['CHOIX_MULTIPLE', 'Choix multiple'], ['DATE', 'Date']];

/**
 * Chaque onglet de la console. besoin : onglets à charger pour l'afficher (listes de choix, noms).
 * Pour les onglets à formulaire générique : champs = [{ nom, libelle, genre, options, aide, fige, obligatoire }]
 *   genre : texte, texteLong, nombre, case, choix, typeService, question ; fige = non modifiable après la création.
 */
var REF_ADMIN = {
  ETABLISSEMENTS: { titre: 'Établissements', nouveau: 'Nouvel établissement', besoin: ['ETABLISSEMENTS', 'TYPES_SERVICE', 'SERVICES'] },
  TYPES_SERVICE: { titre: 'Types de service', nouveau: 'Nouveau type de service', besoin: ['ETABLISSEMENTS', 'TYPES_SERVICE', 'SERVICES'] },
  SERVICES: { titre: 'Services', nouveau: 'Nouveau service', besoin: ['ETABLISSEMENTS', 'TYPES_SERVICE', 'SERVICES'] },
  QUESTIONS: {
    titre: 'Questions', nouveau: 'Nouvelle question', besoin: ['TYPES_SERVICE', 'QUESTIONS'],
    aide: 'La grille de chaque type de service, dans l\'ordre où l\'agent la remplit. Les questions qui se suivent avec la même sous-section forment une section de la fiche.',
    titreLigne: function (x) { return x.libelle; },
    detail: function (x) {
      return [x.code, nomTypeServiceRef(x.typeService), x.sousSection, libelleDe(TYPES_QUESTION_ADMIN, x.type), x.obligatoire ? 'obligatoire' : '']
        .filter(Boolean).join(' · ');
    },
    champs: [
      { nom: 'typeService', libelle: 'Type de service', genre: 'typeService', fige: true, obligatoire: true },
      { nom: 'libelle', libelle: 'Question', genre: 'texteLong', obligatoire: true },
      { nom: 'code', libelle: 'Identifiant', genre: 'code', fige: true, aide: 'Proposé d\'après le type de service (ex. U14) ; il ne pourra plus être changé.' },
      { nom: 'sousSection', libelle: 'Sous-section', genre: 'texte', aide: 'Les questions qui se suivent avec la même sous-section forment une section.', suggestions: 'sousSections' },
      { nom: 'ordre', libelle: 'Ordre', genre: 'nombre' },
      { nom: 'type', libelle: 'Type de réponse', genre: 'choix', options: TYPES_QUESTION_ADMIN },
      { nom: 'choix', libelle: 'Choix proposés', genre: 'texte', aide: 'Pour un choix unique ou multiple : séparés par ; (ex. Agents insuffisants;Internet défaillant;Autre).' },
      { nom: 'obligatoire', libelle: 'Réponse obligatoire', genre: 'case' },
      { nom: 'commentaire', libelle: 'Commentaire autorisé', genre: 'case' },
      { nom: 'afficherSi', libelle: 'Afficher si', genre: 'texte', aide: 'Vide = toujours. Exemple : Q3=OUI (la question n\'apparaît que si Q3 vaut OUI).' },
      { nom: 'reponseAttendue', libelle: 'Réponse attendue', genre: 'choix', options: [['', '—'], ['OUI', 'OUI'], ['NON', 'NON']], aide: 'Sert au taux de conformité.' },
      { nom: 'aide', libelle: 'Aide affichée sous la question', genre: 'texte' },
      { nom: 'min', libelle: 'Minimum', genre: 'nombre' },
      { nom: 'max', libelle: 'Maximum', genre: 'nombre' },
      { nom: 'obligatoireSi', libelle: 'Obligatoire si', genre: 'texte', aide: 'Vide = selon « Réponse obligatoire ». Ex. Q3=OUI : obligatoire seulement si Q3 vaut OUI.' },
      { nom: 'format', libelle: 'Format', genre: 'texte', suggestions: 'formats',
        aide: 'Nombre : ENTIER. Texte : CHIFFRES, LONGUEUR<=20, ou MOTIF:… (expression). Vide = libre.' },
      { nom: 'messageErreur', libelle: 'Message d\'erreur', genre: 'texte', aide: 'Vide = messages automatiques. Sinon, remplace tous les messages de cette question.' }
    ]
  },
  CONTROLES: {
    titre: 'Contrôles', nouveau: 'Nouveau contrôle', besoin: ['TYPES_SERVICE', 'QUESTIONS', 'CONTROLES'],
    aide: 'Cohérence entre les réponses d\'une même fiche. Une fiche qui ne respecte pas un contrôle ne peut pas être validée.',
    titreLigne: function (x) { return x.regle; },
    detail: function (x) { return (x.niveau === 'AVERTISSEMENT' ? 'avertissement' : 'bloquant') + ' · ' + (x.message || 'message automatique'); },
    champs: [
      { nom: 'regle', libelle: 'Règle', genre: 'texte', obligatoire: true,
        aide: 'Ex. U5 <= U4 ou U12 + U13 <= U5. Comparaisons : <= < >= > =. Questions chiffrées d\'un même type de service.' },
      { nom: 'message', libelle: 'Message', genre: 'texte', aide: 'Vide = message automatique avec les valeurs saisies.' },
      { nom: 'niveau', libelle: 'Niveau', genre: 'choix', options: [['', 'Bloquant : la fiche ne peut pas être validée'],
        ['AVERTISSEMENT', 'Avertissement : l\'agent peut valider après avoir confirmé ses chiffres']] }
    ]
  },
  ALERTES: {
    titre: 'Alertes', nouveau: 'Nouvelle alerte', besoin: ['TYPES_SERVICE', 'QUESTIONS', 'ALERTES'],
    aide: 'Ce qui doit attirer l\'attention au tableau de bord.',
    titreLigne: function (x) { return x.message; },
    detail: function (x) { return [x.question + ' ' + x.condition, x.niveau, x.suivi === 'EVENEMENT' ? 'événement' : 'état'].join(' · '); },
    champs: [
      { nom: 'question', libelle: 'Question', genre: 'question', obligatoire: true, extra: [['VISITE', 'VISITE (jours sans visite)'], ['SYNCHRO', 'SYNCHRO (jours sans synchronisation)']] },
      { nom: 'condition', libelle: 'Condition', genre: 'texte', obligatoire: true, aide: 'Ex. =NON, !=OUI, >0, >30.' },
      { nom: 'niveau', libelle: 'Niveau', genre: 'choix', options: [['CRITIQUE', 'Critique'], ['IMPORTANT', 'Important'], ['INFO', 'À suivre']] },
      { nom: 'message', libelle: 'Message', genre: 'texte', obligatoire: true },
      { nom: 'suivi', libelle: 'Suivi', genre: 'choix', options: [['ETAT', 'État (résolu quand une visite suivante le voit corrigé)'], ['EVENEMENT', 'Événement (chaque constat compte)']] }
    ]
  },
  INDICATEURS: {
    titre: 'Indicateurs', nouveau: 'Nouvel indicateur', besoin: ['TYPES_SERVICE', 'QUESTIONS', 'INDICATEURS'],
    aide: 'Les chiffres du tableau de bord. Numérateur et dénominateur : identifiants de questions, additionnés avec +.',
    titreLigne: function (x) { return x.libelle; },
    detail: function (x) { return [x.code, x.famille, x.type, x.numerateur + (x.denominateur ? ' / ' + x.denominateur : '')].filter(Boolean).join(' · '); },
    champs: [
      { nom: 'libelle', libelle: 'Libellé', genre: 'texte', obligatoire: true },
      { nom: 'code', libelle: 'Identifiant', genre: 'code', fige: true },
      { nom: 'famille', libelle: 'Famille (titre du groupe)', genre: 'texte', suggestions: 'familles' },
      { nom: 'type', libelle: 'Type', genre: 'choix', options: [['RATIO', 'Ratio (numérateur / dénominateur)'], ['TOTAL', 'Total'], ['ETAT', 'État (part de OUI)']] },
      { nom: 'numerateur', libelle: 'Numérateur', genre: 'texte', obligatoire: true, aide: 'Ex. U12+U13' },
      { nom: 'denominateur', libelle: 'Dénominateur', genre: 'texte', aide: 'Obligatoire pour un ratio.' },
      { nom: 'ordre', libelle: 'Ordre', genre: 'nombre' }
    ]
  },
  PARAMETRES: {
    titre: 'Paramètres', besoin: ['PARAMETRES'], sansAjout: true, sansSuppression: true, sansActif: true,
    aide: 'Réglages généraux de l\'application. Seule la valeur se modifie.',
    titreLigne: function (x) { return x.code + ' = ' + x.valeur; },
    detail: function (x) { return x.description; },
    champs: [
      { nom: 'code', libelle: 'Paramètre', genre: 'code', fige: true },
      { nom: 'valeur', libelle: 'Valeur', genre: 'texte' },
      { nom: 'description', libelle: 'Description', genre: 'texte' }
    ]
  }
};

/** Libellé d'une valeur dans une liste [[valeur, libellé]]. */
function libelleDe(options, valeur) {
  var o = options.filter(function (x) { return x[0] === valeur; })[0];
  return o ? o[1] : valeur;
}

/** Choix de la rubrique : une liste déroulante (9 rubriques ne tiennent pas en onglets sur un téléphone). */
function htmlOngletsAdmin() {
  var groupes = [
    ['Organisation', [['AGENTS', 'Agents'], ['ETABLISSEMENTS', 'Établissements'], ['TYPES_SERVICE', 'Types de service'], ['SERVICES', 'Services']]],
    ['Formulaire et tableau de bord', [['QUESTIONS', 'Questions'], ['CONTROLES', 'Contrôles'], ['ALERTES', 'Alertes'], ['INDICATEURS', 'Indicateurs'], ['PARAMETRES', 'Paramètres']]],
    ['Outils', [['IMPORT', 'Import Excel']]]   // import.js
  ];
  return '<label class="rubrique-admin">Rubrique <select id="rubrique-admin" onchange="changerOngletAdmin(this.value)">' +
    groupes.map(function (g) {
      return '<optgroup label="' + g[0] + '">' + g[1].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === adminOnglet ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</optgroup>';
    }).join('') + '</select></label>';
}

function changerOngletAdmin(onglet) {
  adminOnglet = onglet;
  adminPinMontre = null;
  if (onglet === 'AGENTS') chargerAgentsAdmin();
  else if (onglet === 'IMPORT') dessinerImport();
  else dessinerReferentiel();
}

/** Charge les onglets dont la rubrique a besoin et qui ne sont pas encore chargés (en parallèle). */
async function chargerReferentiels() {
  var types = REF_ADMIN[adminOnglet].besoin.filter(function (t) { return !adminRef[t]; });
  if (types.length === 0) return true;
  document.getElementById('contenu-admin').innerHTML = htmlOngletsAdmin() + '<p class="petit">Chargement…</p>';
  try {
    var reponses = await Promise.all(types.map(function (t) { return appelAdmin('adminListerReferentiel', { type: t }); }));
    for (var i = 0; i < types.length; i++) {
      if (!reponses[i].ok) { afficherErreurAdmin(reponses[i].erreur); return false; }
      adminRef[types[i]] = reponses[i].lignes;
    }
    return true;
  } catch (erreur) {
    afficherErreurAdmin('Impossible de joindre le serveur. Vérifiez la connexion Internet.');
    return false;
  }
}

/** Petits outils de lecture */
function refParCode(type, code) {
  return (adminRef[type] || []).filter(function (x) { return x.code === code; })[0];
}
function nomTypeServiceRef(code) { var s = refParCode('TYPES_SERVICE', code); return s ? s.nom : code; }
function nomEtabRef(code) { var e = refParCode('ETABLISSEMENTS', code); return e ? e.nom : code; }
function listeDeNoms(codes, nommer, siVide) { return codes.length ? codes.map(nommer).join(', ') : siVide; }

/**
 * Ordre d'affichage : types de service, questions, indicateurs par Ordre ; services et questions par type de service puis Ordre ;
 * établissements par nom ; contrôles, alertes et paramètres dans l'ordre du Sheet.
 */
function lignesTrieesRef(type) {
  var ordreTypeService = function (code) { var s = refParCode('TYPES_SERVICE', code); return s ? Number(s.ordre) || 0 : 999; };
  return (adminRef[type] || []).slice().sort(function (a, b) {
    if (a.actif !== b.actif) return a.actif === false ? 1 : -1;   // les actifs d'abord
    if (type === 'ETABLISSEMENTS') return a.nom.localeCompare(b.nom, 'fr');
    if (type === 'CONTROLES' || type === 'ALERTES' || type === 'PARAMETRES') return a.ligne - b.ligne;
    if (type === 'SERVICES' && a.typeService !== b.typeService) return ordreTypeService(a.typeService) - ordreTypeService(b.typeService);
    if (type === 'QUESTIONS' && a.typeService !== b.typeService) return ordreTypeService(a.typeService) - ordreTypeService(b.typeService);
    return (Number(a.ordre) || 0) - (Number(b.ordre) || 0);
  });
}

/** Détail affiché sous le nom, dans la liste. */
function detailRef(type, x) {
  if (REF_ADMIN[type].detail) return REF_ADMIN[type].detail(x);
  var config = configuration();
  if (type === 'ETABLISSEMENTS') {
    return [x.code, x.district, x.region, x.type].filter(Boolean).join(' · ') + ' · ' +
      listeDeNoms(x.typesService, nomTypeServiceRef, 'tous les types de service');
  }
  if (type === 'TYPES_SERVICE') {
    var nbQuestions = config.questions.filter(function (q) { return q.typeService === x.code; }).length;
    var nbServices = (adminRef.SERVICES || []).filter(function (s) { return s.typeService === x.code && s.actif; }).length;
    return x.code + ' · ordre ' + (x.ordre === '' ? '-' : x.ordre) + ' · ' + nbQuestions + ' question' + (nbQuestions > 1 ? 's' : '') +
      (nbServices ? ' · ' + nbServices + ' service' + (nbServices > 1 ? 's' : '') : '');
  }
  return nomTypeServiceRef(x.typeService) + ' · ' + x.code + ' · ' + listeDeNoms(x.etablissements, nomEtabRef, 'tous les établissements');
}

/** Liste d'un onglet. */
async function dessinerReferentiel() {
  if (!(await chargerReferentiels())) return;   // ne charge que ce qui manque à cette rubrique
  var type = adminOnglet;
  var def = REF_ADMIN[type];
  var lignes = lignesTrieesRef(type);
  // Questions : un type de service à la fois (une grille peut compter des dizaines de questions)
  var filtreQuestions = '';
  if (type === 'QUESTIONS') {
    filtreQuestions = '<label>Type de service <select id="filtre-questions-type-service" onchange="adminFiltreTypeService = this.value; dessinerReferentiel()">' +
      '<option value="">Tous les types de service</option>' + lignesTrieesRef('TYPES_SERVICE').map(function (s) {
        return '<option value="' + echapper(s.code) + '"' + (s.code === adminFiltreTypeService ? ' selected' : '') + '>' + echapper(s.nom) + '</option>';
      }).join('') + '</select></label>';
    if (adminFiltreTypeService) lignes = lignes.filter(function (x) { return x.typeService === adminFiltreTypeService; });
  }
  var actifs = lignes.filter(function (x) { return x.actif !== false; }).length;
  var aide = def.aide || {
    ETABLISSEMENTS: 'Les agents et les services s\'y rattachent par le code.',
    TYPES_SERVICE: 'Les questions d\'un type de service se règlent dans l\'onglet Questions du Google Sheet (colonne Type de service = code du type de service).',
    SERVICES: 'Un type de service sans service reste une seule tuile dans « Ma visite ». Un service reprend les questions de son type de service.'
  }[type];
  document.getElementById('contenu-admin').innerHTML =
    htmlOngletsAdmin() +
    '<div class="carte">' +
    '  <div class="entete-admin"><h2>' + def.titre + '</h2>' +
    (def.sansAjout ? '' : '    <button class="bouton bouton-principal bouton-ajout" onclick="ouvrirFicheReferentiel(0)">＋ Ajouter</button>') + '</div>' +
    filtreQuestions +
    (def.sansActif ? '' : '  <p class="petit">' + actifs + ' actif' + (actifs > 1 ? 's' : '') + ' · ' + (lignes.length - actifs) + ' inactif' + (lignes.length - actifs > 1 ? 's' : '') + '</p>') +
    '  <p class="petit">' + aide + '</p>' +
    '  <ul class="liste-agents">' + (lignes.length === 0 ? '<li class="petit">Aucune ligne pour l\'instant.</li>' : lignes.map(function (x) {
      var inactif = x.actif === false;
      var titre = def.titreLigne ? def.titreLigne(x) : x.nom;
      return '<li><button class="ligne-agent' + (inactif ? ' inactif' : '') + '" onclick="ouvrirFicheReferentiel(' + x.ligne + ')">' +
        '<strong>' + echapper(titre || '(sans nom)') + '</strong> ' + (inactif ? '<span class="badge-agent">Inactif</span> ' : '') +
        '<span class="petit">' + echapper(detailRef(type, x)) + '</span></button></li>';
    }).join('')) + '</ul>' +
    '</div>';
}

/** Cases à cocher d'une liste de codes (types de service d'un établissement, établissements d'un service). */
function htmlCasesRef(nom, legende, aide, typeSource, choisis) {
  var codes = (adminRef[typeSource] || []).map(function (x) { return x.code; });
  choisis.forEach(function (c) { if (codes.indexOf(c) < 0) codes.push(c); });   // codes inconnus : gardés, pour ne rien perdre
  return '<fieldset class="etabs-admin"><legend>' + legende + '</legend><p class="petit">' + aide + '</p>' +
    codes.map(function (c) {
      var x = refParCode(typeSource, c);
      return '<label class="case-etab"><input type="checkbox" name="' + nom + '" value="' + echapper(c) + '"' + (choisis.indexOf(c) >= 0 ? ' checked' : '') + '> ' +
        echapper(x ? x.nom : c) + ' <span class="petit">' + echapper(c) + (x && !x.actif ? ' · inactif' : '') + '</span></label>';
    }).join('') + '</fieldset>';
}

/** Code proposé à partir du nom : « Urgence de pédiatrie » -> URGENCE_DE_PEDIATRIE (20 caractères au plus). */
function codeDepuisNom(nom) {
  return nom.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').substring(0, 20).replace(/_+$/, '');
}

/** Formulaire : ligne 0 = nouvelle ligne. */
function ouvrirFicheReferentiel(ligne) {
  var type = adminOnglet;
  if (REF_ADMIN[type].champs) { ouvrirFicheGenerique(ligne); return; }
  var nouveau = !ligne;
  var x = nouveau
    ? { ligne: 0, code: '', nom: '', district: '', region: '', type: '', typesService: [], ordre: '', description: '', typeService: '', etablissements: [], actif: true }
    : (adminRef[type] || []).filter(function (y) { return y.ligne === ligne; })[0];
  if (!x) return;
  var champ = function (id, libelle, valeur, attributs) {
    return '<label>' + libelle + '<input id="ref-' + id + '" value="' + echapper(valeur === undefined ? '' : valeur) + '" ' + (attributs || '') + '></label>';
  };
  var html = '';
  if (type === 'SERVICES') {
    // Le type de service du service ne change pas après la création (fait partie de sa clé)
    html += '<label>Type de service<select id="ref-typeService"' + (nouveau ? ' required' : ' disabled') + '><option value="">— Choisir —</option>' +
      lignesTrieesRef('TYPES_SERVICE').map(function (s) {
        return '<option value="' + echapper(s.code) + '"' + (s.code === x.typeService ? ' selected' : '') + '>' + echapper(s.nom) + (s.actif ? '' : ' (inactif)') + '</option>';
      }).join('') + '</select></label>';
  }
  html += champ('nom', 'Nom', x.nom, 'required maxlength="200"' + (nouveau ? ' oninput="proposerCodeRef(this.value)"' : ''));
  html += '<label>Code' +
    '<input id="ref-code" value="' + echapper(x.code) + '" ' + (nouveau ? 'required maxlength="20" autocapitalize="characters" oninput="this.dataset.touche = 1"' : 'readonly') + '>' +
    '<span class="petit">' + (nouveau ? 'Proposé à partir du nom ; il ne pourra plus être changé.' : 'Ne change pas : les fiches y font référence.') + '</span></label>';
  if (type === 'ETABLISSEMENTS') {
    html += champ('district', 'District <span class="petit">(facultatif)</span>', x.district, 'maxlength="200"') +
      champ('region', 'Région <span class="petit">(facultatif)</span>', x.region, 'maxlength="200"') +
      champ('type', 'Type <span class="petit">(facultatif)</span>', x.type, 'maxlength="200"') +
      htmlCasesRef('ref-types-service', 'Types de service proposés', 'Aucune case cochée = tous les types de service.', 'TYPES_SERVICE', x.typesService);
  }
  if (type === 'TYPES_SERVICE') {
    html += champ('description', 'Description <span class="petit">(facultatif)</span>', x.description, 'maxlength="200"');
  }
  html += champ('ordre', 'Ordre d\'affichage <span class="petit">(facultatif)</span>', x.ordre, 'type="number" step="1"');
  if (type === 'SERVICES') {
    html += htmlCasesRef('ref-etab', 'Établissements', 'Aucune case cochée = tous les établissements.', 'ETABLISSEMENTS', x.etablissements);
  }
  html += '<label class="case-etab"><input type="checkbox" id="ref-actif"' + (x.actif ? ' checked' : '') + '> ' +
    'Actif <span class="petit">(décocher pour le retirer des téléphones sans rien effacer)</span></label>';

  document.getElementById('contenu-admin').innerHTML =
    htmlOngletsAdmin() +
    '<div class="carte">' +
    '  <button class="bouton bouton-clair" onclick="dessinerReferentiel()">← ' + REF_ADMIN[type].titre + '</button>' +
    '  <h2>' + (nouveau ? REF_ADMIN[type].nouveau : echapper(x.nom)) + '</h2>' +
    (type === 'TYPES_SERVICE' && nouveau ? '<p class="petit">Ajoutez ensuite ses questions dans l\'onglet Questions du Google Sheet : sans question, le type de service apparaît vide.</p>' : '') +
    '  <form onsubmit="enregistrerReferentielAdmin(event)" data-ligne="' + x.ligne + '">' + html +
    '    <p id="message-admin" class="message-erreur"></p>' +
    '    <button class="bouton bouton-principal" type="submit" id="bouton-admin">' + (nouveau ? 'Ajouter' : 'Enregistrer') + '</button>' +
    '  </form>' +
    (nouveau ? '' :
      '  <div class="actions-admin">' +
      '    <button class="bouton bouton-danger" onclick="supprimerReferentielAdmin(' + x.ligne + ')">🗑 Supprimer</button>' +
      '    <p class="petit">Refusé s\'il est déjà utilisé (fiches, questions, agents…) : décochez alors « Actif ».</p>' +
      '  </div>') +
    '</div>';
  window.scrollTo(0, 0);
}

/** Nouveau : le code suit le nom tant qu'on ne l'a pas tapé soi-même. */
function proposerCodeRef(nom) {
  var code = document.getElementById('ref-code');
  if (!code.dataset.touche) code.value = codeDepuisNom(nom);
}

/** Bouton « Ajouter » / « Enregistrer ». */
async function enregistrerReferentielAdmin(evenement) {
  evenement.preventDefault();
  var type = adminOnglet;
  if (REF_ADMIN[type].champs) { enregistrerFicheGenerique(evenement); return; }
  var formulaire = evenement.target;
  var zoneMessage = document.getElementById('message-admin');
  var bouton = document.getElementById('bouton-admin');
  var lire = function (id) { var e = document.getElementById('ref-' + id); return e ? e.value.trim() : ''; };
  var cochees = function (nom) {
    return Array.prototype.map.call(formulaire.querySelectorAll('input[name=' + nom + ']:checked'), function (c) { return c.value; });
  };
  var valeurs = {
    code: lire('code').toUpperCase(), nom: lire('nom'), ordre: lire('ordre'),
    actif: document.getElementById('ref-actif').checked
  };
  if (type === 'ETABLISSEMENTS') Object.assign(valeurs, { district: lire('district'), region: lire('region'), type: lire('type'), typesService: cochees('ref-types-service') });
  if (type === 'TYPES_SERVICE') valeurs.description = lire('description');
  if (type === 'SERVICES') Object.assign(valeurs, { typeService: lire('typeService'), etablissements: cochees('ref-etab') });

  var liberer = occuperAdmin(bouton);
  try {
    var reponse = await appelAdmin('adminEnregistrerReferentiel', { type: type, ligne: Number(formulaire.getAttribute('data-ligne')) || 0, valeurs: valeurs });
    if (!reponse.ok) { zoneMessage.textContent = reponse.erreur; return; }
    appliquerReponseReferentiel(type, reponse);
    afficherMessage('Enregistré ✔');
  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    liberer();
  }
}

/** Bouton « Supprimer » : le serveur refuse si la ligne est utilisée. */
async function supprimerReferentielAdmin(ligne) {
  var type = adminOnglet;
  var x = (adminRef[type] || []).filter(function (y) { return y.ligne === ligne; })[0];
  if (!x) return;
  var titre = REF_ADMIN[type].titreLigne ? REF_ADMIN[type].titreLigne(x) : x.nom + ' » (' + x.code + ')';
  if (!confirm('Supprimer définitivement « ' + titre + (REF_ADMIN[type].titreLigne ? ' »' : '') + ' ?')) return;
  var zoneMessage = document.getElementById('message-admin');
  var liberer = occuperAdmin(document.querySelector('#contenu-admin .bouton-danger'));
  try {
    // « cible » et non « code » : « code » porte déjà le code de l'administrateur (sa session), voir appelAdmin
    var reponse = await appelAdmin('adminSupprimerReferentiel', { type: type, ligne: ligne, cible: x.code || '', typeService: x.typeService || '', avant: x });
    if (!reponse.ok) { zoneMessage.textContent = reponse.erreur; return; }
    appliquerReponseReferentiel(type, reponse);
    afficherMessage('Supprimé ✔');
  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    liberer();
  }
}

/**
 * Pendant un appel au serveur (ajout, enregistrement, suppression) : on montre que l'application travaille.
 *   - le bouton touché affiche « Ajout en cours… », « Enregistrement… » ou « Suppression… » (ou le texte
 *     « enCours » donné) avec un rond qui tourne ;
 *   - tous les boutons, champs et listes de la console sont désactivés : pas de double envoi,
 *     pas de modification ni de changement de rubrique pendant l'envoi.
 * Renvoie la fonction qui remet tout comme avant (appelée dans « finally », même en cas d'erreur).
 */
function occuperAdmin(bouton, enCours) {
  var zone = document.getElementById('contenu-admin');
  var actifs = Array.prototype.filter.call(zone.querySelectorAll('button, input, select, textarea'), function (e) { return !e.disabled; });
  actifs.forEach(function (e) { e.disabled = true; });
  var texte = bouton ? bouton.textContent : '';
  if (bouton) {
    bouton.textContent = enCours || (bouton.classList.contains('bouton-danger') ? 'Suppression…' : (texte === 'Ajouter' ? 'Ajout en cours…' : 'Enregistrement…'));
    bouton.classList.add('occupe');
    bouton.setAttribute('aria-busy', 'true');
  }
  return function () {
    actifs.forEach(function (e) { e.disabled = false; });
    if (bouton) { bouton.textContent = texte; bouton.classList.remove('occupe'); bouton.removeAttribute('aria-busy'); }
  };
}

/** Après un enregistrement ou une suppression : liste à jour, configuration du téléphone à jour. */
function appliquerReponseReferentiel(type, reponse) {
  adminRef[type] = reponse.lignes;
  if (reponse.config) ecrireLocal('config', reponse.config);
  dessinerReferentiel();
}

/* ---------------------------------------------------------------------
 *  FORMULAIRE GÉNÉRIQUE (Questions, Contrôles, Alertes, Indicateurs, Paramètres)
 * --------------------------------------------------------------------- */

/** Suggestions d'un champ texte (liste proposée pendant la saisie). */
function suggestionsRef(sorte, x) {
  if (sorte === 'sousSections') {
    return (adminRef.QUESTIONS || []).filter(function (q) { return q.typeService === x.typeService && q.sousSection; })
      .map(function (q) { return q.sousSection; });
  }
  if (sorte === 'familles') return (adminRef.INDICATEURS || []).map(function (i) { return i.famille; });
  if (sorte === 'formats') return ['ENTIER', 'DECIMAL', 'CHIFFRES', 'LONGUEUR<=20', 'MOTIF:'];
  return [];
}

/** Un champ du formulaire générique. */
function htmlChampGenerique(c, x, nouveau) {
  var id = 'ref-' + c.nom;
  var valeur = x[c.nom] === undefined || x[c.nom] === null ? '' : x[c.nom];
  var fige = c.fige && !nouveau;
  var aide = c.aide ? '<span class="petit">' + echapper(c.aide) + '</span>' : '';
  var options = function (liste) {
    return liste.map(function (o) {
      return '<option value="' + echapper(o[0]) + '"' + (o[0] === valeur ? ' selected' : '') + '>' + echapper(o[1]) + '</option>';
    }).join('');
  };
  switch (c.genre) {
    case 'case':
      return '<label class="case-etab"><input type="checkbox" id="' + id + '"' + (valeur === true ? ' checked' : '') + '> ' + c.libelle + '</label>';
    case 'texteLong':
      return '<label>' + c.libelle + '<textarea id="' + id + '" rows="3" maxlength="500"' + (c.obligatoire ? ' required' : '') + '>' +
        echapper(valeur) + '</textarea>' + aide + '</label>';
    case 'choix':
      return '<label>' + c.libelle + '<select id="' + id + '">' + options(c.options) + '</select>' + aide + '</label>';
    case 'typeService':
      return '<label>' + c.libelle + '<select id="' + id + '"' + (fige ? ' disabled' : ' required') +
        (nouveau && c.nom === 'typeService' ? ' onchange="proposerCodeQuestion()"' : '') + '><option value="">— Choisir —</option>' +
        options(lignesTrieesRef('TYPES_SERVICE').map(function (s) { return [s.code, s.nom + (s.actif ? '' : ' (inactif)')]; })) + '</select>' + aide + '</label>';
    case 'question':
      return '<label>' + c.libelle + '<select id="' + id + '" required><option value="">— Choisir —</option>' +
        options((c.extra || []).concat(lignesTrieesRef('QUESTIONS').map(function (q) {
          return [q.code, q.code + ' · ' + (q.libelle.length > 60 ? q.libelle.substring(0, 57) + '…' : q.libelle)];
        }))) + '</select>' + aide + '</label>';
    case 'code':
      return '<label>' + c.libelle + '<input id="' + id + '" value="' + echapper(valeur) + '" ' +
        (fige ? 'readonly' : 'required maxlength="40" autocapitalize="characters" oninput="this.dataset.touche = 1"') + '>' + aide + '</label>';
    default:
      var liste = c.suggestions ? suggestionsRef(c.suggestions, x).filter(function (s, i, t) { return t.indexOf(s) === i; }) : [];
      return '<label>' + c.libelle + '<input id="' + id + '" value="' + echapper(valeur) + '"' +
        (c.genre === 'nombre' ? ' type="number" step="any"' : ' maxlength="500"') + (c.obligatoire ? ' required' : '') +
        (liste.length ? ' list="liste-' + id + '"' : '') + '>' +
        (liste.length ? '<datalist id="liste-' + id + '">' + liste.map(function (s) { return '<option value="' + echapper(s) + '">'; }).join('') + '</datalist>' : '') +
        aide + '</label>';
  }
}

/** Formulaire d'une ligne (ligne 0 = nouvelle). */
function ouvrirFicheGenerique(ligne) {
  var type = adminOnglet;
  var def = REF_ADMIN[type];
  var nouveau = !ligne;
  var x = nouveau ? { actif: true, type: type === 'QUESTIONS' ? 'OUI_NON' : (type === 'INDICATEURS' ? 'RATIO' : ''),
                      niveau: 'IMPORTANT', suivi: 'ETAT', typeService: adminFiltreTypeService }
                  : (adminRef[type] || []).filter(function (y) { return y.ligne === ligne; })[0];
  if (!x) return;
  // Les choix d'une question sont une liste : on les montre séparés par ;
  var affiche = Object.assign({}, x, { choix: Array.isArray(x.choix) ? x.choix.join(';') : (x.choix || '') });
  var titre = nouveau ? def.nouveau : (def.titreLigne ? def.titreLigne(x) : x.code);
  document.getElementById('contenu-admin').innerHTML =
    htmlOngletsAdmin() +
    '<div class="carte">' +
    '  <button class="bouton bouton-clair" onclick="dessinerReferentiel()">← ' + def.titre + '</button>' +
    '  <h2>' + echapper(titre) + '</h2>' +
    '  <form onsubmit="enregistrerReferentielAdmin(event)" data-ligne="' + (x.ligne || 0) + '">' +
    def.champs.map(function (c) { return htmlChampGenerique(c, affiche, nouveau); }).join('') +
    (def.sansActif ? '' : '<label class="case-etab"><input type="checkbox" id="ref-actif"' + (x.actif !== false ? ' checked' : '') + '> ' +
      'Actif <span class="petit">(décocher pour le retirer des téléphones sans rien effacer)</span></label>') +
    '    <p id="message-admin" class="message-erreur"></p>' +
    '    <button class="bouton bouton-principal" type="submit" id="bouton-admin">' + (nouveau ? 'Ajouter' : 'Enregistrer') + '</button>' +
    '  </form>' +
    (nouveau || def.sansSuppression ? '' :
      '  <div class="actions-admin">' +
      '    <button class="bouton bouton-danger" onclick="supprimerReferentielAdmin(' + x.ligne + ')">🗑 Supprimer</button>' +
      '    <p class="petit">Refusé s\'il est utilisé ailleurs (fiches, contrôles, alertes…) : décochez alors « Actif ».</p>' +
      '  </div>') +
    '</div>';
  if (nouveau && type === 'QUESTIONS') proposerCodeQuestion();
  if (nouveau && type === 'INDICATEURS') {
    document.getElementById('ref-libelle').addEventListener('input', function () {
      var code = document.getElementById('ref-code');
      if (!code.dataset.touche) code.value = codeDepuisNom(this.value);
    });
  }
  window.scrollTo(0, 0);
}

/**
 * Nouvelle question : identifiant proposé d'après les questions du type de service choisi
 * (même lettre, numéro suivant : U13 -> U14). Pas de proposition si l'identifiant a été tapé à la main.
 */
function proposerCodeQuestion() {
  var code = document.getElementById('ref-code');
  var typeService = document.getElementById('ref-typeService').value;
  if (!code || code.dataset.touche || !typeService) return;
  var prefixe = '', plusGrand = 0;
  (adminRef.QUESTIONS || []).filter(function (q) { return q.typeService === typeService; }).forEach(function (q) {
    var m = q.code.match(/^([A-Z_]+)(\d+)$/);
    if (!m) return;
    prefixe = prefixe || m[1];
    if (m[1] === prefixe) plusGrand = Math.max(plusGrand, Number(m[2]));
  });
  if (!prefixe) prefixe = typeService.charAt(0);
  var propose = prefixe + (plusGrand + 1);
  while ((adminRef.QUESTIONS || []).some(function (q) { return q.code === propose; })) propose = prefixe + (++plusGrand + 1);
  code.value = propose;
  var ordre = document.getElementById('ref-ordre');
  if (ordre && ordre.value === '') {
    var ordres = (adminRef.QUESTIONS || []).filter(function (q) { return q.typeService === typeService; }).map(function (q) { return Number(q.ordre) || 0; });
    ordre.value = ordres.length ? Math.max.apply(null, ordres) + 1 : 1;
  }
}

/** Enregistrement du formulaire générique. */
async function enregistrerFicheGenerique(evenement) {
  var type = adminOnglet;
  var def = REF_ADMIN[type];
  var formulaire = evenement.target;
  var zoneMessage = document.getElementById('message-admin');
  var bouton = document.getElementById('bouton-admin');
  var ligne = Number(formulaire.getAttribute('data-ligne')) || 0;
  var avant = ligne ? (adminRef[type] || []).filter(function (y) { return y.ligne === ligne; })[0] : null;
  var valeurs = {};
  def.champs.forEach(function (c) {
    var e = document.getElementById('ref-' + c.nom);
    valeurs[c.nom] = c.genre === 'case' ? e.checked : e.value.trim();
  });
  if (!def.sansActif) valeurs.actif = document.getElementById('ref-actif').checked;
  else if (avant) valeurs.actif = avant.actif;
  var liberer = occuperAdmin(bouton);
  try {
    // « avant » : la ligne telle qu'affichée. Le serveur refuse d'écrire si elle a changé entre-temps.
    var reponse = await appelAdmin('adminEnregistrerReferentiel', { type: type, ligne: ligne, valeurs: valeurs, avant: avant });
    if (!reponse.ok) { zoneMessage.textContent = reponse.erreur; return; }
    appliquerReponseReferentiel(type, reponse);
    afficherMessage('Enregistré ✔');
  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    liberer();
  }
}
