/*
  =====================================================================
  ÉCRAN « FORMULAIRE » : dessine et lit le formulaire d'un type de service
  =====================================================================
  Le formulaire n'est écrit nulle part en HTML : il est FABRIQUÉ à partir
  de la liste des questions du type de service (onglet Questions du Google Sheet).
  Pour chaque question, la fonction htmlQuestion() choisit le bon champ
  selon le TYPE :

    OUI_NON         deux gros boutons OUI / NON
    OUI_NON_NOMBRE  OUI / NON + un nombre demandé si OUI   (ex. question 8)
    NOMBRE          un champ numérique                      (ex. questions 9 à 13)
    TEXTE           une ligne de texte
    TEXTE_LONG      une zone de texte sur plusieurs lignes
    CHOIX           une seule réponse parmi une liste
    CHOIX_MULTIPLE  plusieurs réponses possibles            (ex. question 4)
    DATE            un sélecteur de date

  Un choix qui commence par « Autre » fait apparaître un champ « Précisez ».

  Noms des champs HTML (attribut name) pour la question Q8 :
    Q8              la réponse principale
    Q8_nombre       le nombre (type OUI_NON_NOMBRE)
    Q8_autre        la précision du choix « Autre »
    Q8_commentaire  le commentaire

  Pendant la saisie, la fiche est sauvegardée automatiquement à chaque
  changement ('ficheEnCours'). Si l'application est fermée par erreur,
  la saisie est retrouvée au prochain démarrage.

  Le formulaire s'affiche SECTION PAR SECTION (colonne « Sous-section »
  de l'onglet Questions), avec une barre qui montre l'avancement de
  chaque section. Après la dernière section : le bouton « Valider la
  fiche ». Les points à régler sont déjà visibles pendant la saisie
  (fonds rouge et orange) ; le résumé à partager est proposé sur
  l'accueil juste après la validation, et dans le détail de la fiche.
  =====================================================================
*/

var ficheCourante = null;        // la fiche en cours de saisie
var ficheModifiee = false;       // true dès que l'agent a changé quelque chose
var sectionCourante = 0;         // numéro de la section affichée (0 = la première)
var fichePrecedente = null;      // dernière fiche validée de ce type de service : rappel de ses réponses
var ficheJusteValidee = null;    // id de la fiche qui vient d'être validée (bandeau sur l'accueil)

/**
 * Ouvre le formulaire.
 *  - ouvrirFormulaire('f-123')        : modifier une fiche existante
 *  - ouvrirFormulaire(null, fiche)    : saisir une nouvelle fiche (préparée par choix.js)
 */
function ouvrirFormulaire(idFiche, nouvelleFiche) {
  var fiche = idFiche ? lireFiche(idFiche) : nouvelleFiche;

  if (idFiche && !peutModifier(fiche)) {
    afficherMessage('Cette fiche ne peut plus être modifiée.');
    ouvrirDetail(idFiche);
    return;
  }

  // On travaille sur une COPIE : la fiche enregistrée ne change qu'au clic sur « Valider »
  ficheCourante = JSON.parse(JSON.stringify(fiche));
  ficheModifiee = false;
  dessinerFormulaire(0);
}

/**
 * Les sections du formulaire : les questions regroupées par « Sous-section », dans l'ordre.
 * [{ nom: 'Équipements', questions: [...] }, ...]. Sans sous-section : une seule section.
 */
function sectionsDuFormulaire() {
  var sections = [];
  questionsDuTypeService(ficheCourante.typeServiceCode).forEach(function (q) {
    var nom = q.sousSection || 'Questions';
    var derniere = sections[sections.length - 1];
    if (!derniere || derniere.nom !== nom) sections.push({ nom: nom, questions: [] });
    sections[sections.length - 1].questions.push(q);
  });
  return sections;
}

/** Numéro de la section qui contient une question (pour y revenir depuis le récapitulatif). */
function sectionDeLaQuestion(idQuestion) {
  var sections = sectionsDuFormulaire();
  for (var i = 0; i < sections.length; i++) {
    if (sections[i].questions.some(function (q) { return q.id === idQuestion; })) return i;
  }
  return 0;
}

/**
 * Fabrique le HTML complet du formulaire et l'affiche, ouvert sur la section « numeroSection ».
 * Toutes les questions sont dans le formulaire ; seules celles de la section choisie sont visibles.
 */
function dessinerFormulaire(numeroSection) {
  var f = ficheCourante;
  var sections = sectionsDuFormulaire();
  sectionCourante = Math.min(numeroSection || 0, sections.length - 1);
  fichePrecedente = chercherFichePrecedente(f);

  // On mémorise l'établissement et la date : au retour, l'écran « Ma visite » sera déjà rempli
  choixEtablissement = f.etabCode;
  choixDate = f.dateVisite;

  var html =
    '<div class="entete-fiche">' +
    '  <div class="ligne-entete">' +
    '    <button class="bouton-retour" onclick="quitterFormulaire()" aria-label="Retour">‹</button>' +
    '    <div class="titre-fiche"><strong>' + echapper(libelleService(f)) + '</strong>' +
    '      <span class="petit">' + echapper(f.etabNom) + ' · ' + questionsDuTypeService(f.typeServiceCode).length + ' questions</span></div>' +
    '    <span class="petit sauvegarde">✔ Sauvegardé</span>' +
    '  </div>' +
    '  <div class="etapes">';
  // Une barre par section, sans nom (la place manque) : toucher une barre ouvre sa section
  sections.forEach(function (s, i) {
    html += '<button class="etape' + (i === sectionCourante ? ' active' : '') + '" onclick="allerALaSection(' + i + ')" ' +
      'aria-label="' + echapper(s.nom) + '" title="' + echapper(s.nom) + '">' +
      '<span class="barre-etape"><span id="barre-etape-' + i + '"></span></span></button>';
  });
  // Seul le nom de la section en cours est écrit, en entier, dans l'en-tête qui reste en haut de l'écran.
  // Le toucher déroule la liste de toutes les sections pour en choisir une autre.
  html += '  </div>' +
    '  <h2 class="titre-section"><button class="section-active" id="bouton-sections" onclick="basculerListeSections()" aria-expanded="false">' +
    '<span>' + echapper(sections[sectionCourante].nom) + '</span> <span class="petit" data-compte="' + sectionCourante + '"></span>' +
    (sections.length > 1 ? ' <span aria-hidden="true">▾</span>' : '') + '</button></h2>' +
    '  <div class="liste-sections" id="liste-sections" hidden>' +
    sections.map(function (s, i) {
      return '<button class="' + (i === sectionCourante ? 'active' : '') + '" onclick="allerALaSection(' + i + ')">' +
        echapper(s.nom) + ' <span class="petit" data-compte="' + i + '"></span></button>';
    }).join('') +
    '  </div>' +
    '</div>' +
    '<form id="formulaire" oninput="quandLeFormulaireChange()" onchange="quandLeFormulaireChange()" onsubmit="return false">';

  sections.forEach(function (s, i) {
    html += '<div class="section-formulaire"' + (i === sectionCourante ? '' : ' hidden') + '>';
    s.questions.forEach(function (q) { html += htmlQuestion(q, f.reponses[q.id] || {}); });
    html += '</div>';
  });
  html += '</form>';

  // Le bouton du bas : section suivante, ou « Valider la fiche » après la dernière
  html += '<div class="pied-formulaire">' + (sectionCourante < sections.length - 1
    ? '<button class="bouton bouton-suivant" onclick="allerALaSection(' + (sectionCourante + 1) + ')">Section suivante : ' + echapper(sections[sectionCourante + 1].nom) + ' ›</button>'
    : '<button class="bouton bouton-principal" onclick="enregistrerFiche(true)">' + (f.statut === 'VALIDEE' ? 'Enregistrer la fiche' : 'Valider la fiche') + '</button>') +
    '</div>';

  document.getElementById('ecran-formulaire').innerHTML = html;
  afficherEcran('ecran-formulaire');
  mettreAJourAffichage(lireReponsesDuFormulaire());
}

/** Change de section : les réponses sont déjà dans ficheCourante, on redessine simplement. */
function allerALaSection(numero) {
  ficheCourante.reponses = lireReponsesDuFormulaire();
  dessinerFormulaire(numero);
  window.scrollTo(0, 0);   // on commence la nouvelle section par sa première question
}

/** Déroule / replie la liste des sections (sous le nom de la section en cours). */
function basculerListeSections() {
  var liste = document.getElementById('liste-sections');
  liste.hidden = !liste.hidden;
  document.getElementById('bouton-sections').setAttribute('aria-expanded', String(!liste.hidden));
}

/** La dernière fiche validée du même établissement et du même type de service, avant celle-ci (ou null). */
function chercherFichePrecedente(fiche) {
  var precedentes = toutesLesFiches().filter(function (f) {
    return f.id !== fiche.id && f.statut === 'VALIDEE' && f.etabCode === fiche.etabCode &&
      cleDuPoste(f) === cleDuPoste(fiche) && f.dateVisite <= fiche.dateVisite;   // même service
  }).sort(function (a, b) { return a.dateVisite < b.dateVisite ? 1 : -1; });
  return precedentes.length > 0 ? precedentes[0] : null;
}

/**
 * Rappel discret sous la question : la réponse de la fiche précédente (« Le 01/12 : OUI »).
 * Si elle déclenchait une alerte, le rappel le dit (« En panne le 01/12 »).
 * Rien n'est rempli à l'avance : l'agent répond pour aujourd'hui.
 */
function htmlRappelPrecedent(q) {
  if (!fichePrecedente || !fichePrecedente.reponses[q.id]) return '';
  var regles = tdbReglesParQuestion(configuration().alertes || []);
  var constat = tdbConstat(fichePrecedente, q, regles[q.id]);
  if (!constat) return '';
  var date = dateLisible(fichePrecedente.dateVisite).substring(0, 5);
  if (constat.anomalie && (constat.niveau === 'CRITIQUE' || constat.niveau === 'IMPORTANT')) {
    return '<div class="rappel-precedent alerte">' + echapper(constat.message) + ' le ' + date + '</div>';
  }
  return '<div class="rappel-precedent">Le ' + date + ' : ' + echapper(constat.texte) + '</div>';
}

/** Fabrique le HTML d'UNE question selon son type. « r » est la réponse déjà saisie (ou {}). */
function htmlQuestion(q, r) {
  var id = echapper(q.id);
  var html = '<div class="question" id="bloc-' + id + '">';
  html += '<div class="libelle">' + echapper(q.libelle) + (q.obligatoire ? ' <span class="obligatoire">*</span>' : '') + '</div>';
  if (q.aide) html += '<div class="aide">' + echapper(q.aide) + '</div>';
  html += htmlRappelPrecedent(q);

  if (q.type === 'OUI_NON' || q.type === 'OUI_NON_NOMBRE') {
    html += '<div class="choix-oui-non">' +
      boutonRadio(q.id, 'OUI', r.valeur === 'OUI') +
      boutonRadio(q.id, 'NON', r.valeur === 'NON') +
      '</div>';
    if (q.type === 'OUI_NON_NOMBRE') {
      // Ce champ n'est visible que si OUI est coché (voir mettreAJourAffichage)
      html += '<label id="zone-' + id + '_nombre" style="margin-top:10px">Nombre' +
        '<input type="number" inputmode="numeric" name="' + id + '_nombre" value="' + echapper(r.nombre) + '"' + attributsMinMax(q) + '></label>';
    }
  }
  else if (q.type === 'NOMBRE') {
    html += '<input type="number" inputmode="numeric" name="' + id + '" value="' + echapper(r.valeur) + '"' + attributsMinMax(q) + '>';
  }
  else if (q.type === 'TEXTE_LONG') {
    html += '<textarea name="' + id + '"' + attributsTexte(q) + '>' + echapper(r.valeur) + '</textarea>';
  }
  else if (q.type === 'DATE') {
    html += '<input type="date" name="' + id + '" value="' + echapper(r.valeur) + '">';
  }
  else if (q.type === 'CHOIX' || q.type === 'CHOIX_MULTIPLE') {
    var typeCase = (q.type === 'CHOIX') ? 'radio' : 'checkbox';
    var valeurs = Array.isArray(r.valeur) ? r.valeur : [r.valeur];
    html += '<div class="liste-choix">';
    q.choix.forEach(function (choix) {
      var coche = valeurs.indexOf(choix) >= 0 ? ' checked' : '';
      html += '<label><input type="' + typeCase + '" name="' + id + '" value="' + echapper(choix) + '"' + coche + '> ' + echapper(choix) + '</label>';
    });
    html += '</div>';
    if (q.choix.some(estChoixAutre)) {
      html += '<label id="zone-' + id + '_autre">Précisez' +
        '<input name="' + id + '_autre" value="' + echapper(r.autre) + '"></label>';
    }
  }
  else { // TEXTE (et tout type inconnu)
    html += '<input name="' + id + '" value="' + echapper(r.valeur) + '"' + attributsTexte(q) + '>';
  }

  // Commentaire : caché derrière un lien, sauf s'il est déjà rempli
  if (q.commentaire) {
    var aUnCommentaire = !!r.commentaire;
    html += '<button type="button" class="lien-commentaire" onclick="afficherCommentaire(\'' + id + '\')"' +
      (aUnCommentaire ? ' hidden' : '') + ' id="lien-' + id + '">+ Ajouter un commentaire</button>' +
      '<textarea name="' + id + '_commentaire" placeholder="Commentaire" id="commentaire-' + id + '"' +
      (aUnCommentaire ? '' : ' hidden') + '>' + echapper(r.commentaire) + '</textarea>';
  }

  html += '<div class="texte-alerte" id="alerte-' + id + '" hidden></div>';
  html += htmlActionsSurPlace(q, r);
  html += '<div class="texte-erreur" id="erreur-' + id + '"></div></div>';
  return html;
}

/** Un bouton radio OUI ou NON, mis en forme comme un gros bouton (voir style.css). */
function boutonRadio(nom, valeur, coche) {
  return '<label><input type="radio" name="' + echapper(nom) + '" value="' + valeur + '"' + (coche ? ' checked' : '') + '>' +
    '<span>' + valeur + '</span></label>';
}

function attributsMinMax(q) {
  var attributs = '';
  if (q.min !== null && q.min !== undefined) attributs += ' min="' + q.min + '"';
  if (q.max !== null && q.max !== undefined) attributs += ' max="' + q.max + '"';
  if (String(q.format || '').toUpperCase() === 'ENTIER') attributs += ' step="1"';   // clavier sans virgule
  return attributs;
}

/** Champ texte : longueur maximale et clavier chiffré selon la colonne Format. */
function attributsTexte(q) {
  var format = String(q.format || '').toUpperCase();
  var longueur = format.match(/^LONGUEUR\s*<=\s*(\d+)$/);
  if (longueur) return ' maxlength="' + longueur[1] + '"';
  if (format === 'CHIFFRES') return ' inputmode="numeric"';
  return '';
}

function estChoixAutre(choix) {
  return /^autre/i.test(String(choix)); // commence par « Autre » (majuscule ou non)
}

/** Ce qui a été fait sur place, quand la réponse est CRITIQUE : un seul toucher, rien à écrire. */
var ACTIONS_SUR_PLACE = ['Réparation demandée', 'Signalé au responsable', 'Rien de possible'];

function htmlActionsSurPlace(q, r) {
  var id = echapper(q.id);
  var html = '<div class="actions-sur-place" id="actions-' + id + '" hidden><span class="petit">Sur place :</span>' +
    '<input type="hidden" name="' + id + '_action" value="' + echapper(r.action) + '">';
  ACTIONS_SUR_PLACE.forEach(function (action) {
    html += '<button type="button" class="puce' + (r.action === action ? ' active' : '') + '" ' +
      'onclick="choisirAction(\'' + id + '\', this)">' + echapper(action) + '</button>';
  });
  return html + '</div>';
}

/** Touche d'une puce : la choisit (ou la retire si elle était déjà choisie). */
function choisirAction(idQuestion, bouton) {
  var champ = document.getElementById('formulaire').elements[idQuestion + '_action'];
  var dejaChoisie = bouton.classList.contains('active');
  champ.value = dejaChoisie ? '' : bouton.textContent;
  document.querySelectorAll('#actions-' + idQuestion + ' .puce').forEach(function (b) { b.classList.remove('active'); });
  if (!dejaChoisie) bouton.classList.add('active');
  quandLeFormulaireChange();
}

function afficherCommentaire(idQuestion) {
  document.getElementById('lien-' + idQuestion).hidden = true;
  var zone = document.getElementById('commentaire-' + idQuestion);
  zone.hidden = false;
  zone.focus();
}


/* ---------------------------------------------------------------------
 *  LECTURE DES RÉPONSES ET MISE À JOUR DE L'ÉCRAN
 * --------------------------------------------------------------------- */

/** Appelée à chaque frappe ou clic dans le formulaire. */
function quandLeFormulaireChange() {
  var reponses = lireReponsesDuFormulaire();
  ficheCourante.reponses = reponses;
  ficheModifiee = true;
  mettreAJourAffichage(reponses);
  ecrireLocal('ficheEnCours', ficheCourante); // sauvegarde automatique
}

/** Lit tous les champs du formulaire et renvoie { Q1: {valeur: 'OUI'}, Q9: {valeur: 120}, ... }. */
function lireReponsesDuFormulaire() {
  var formulaire = document.getElementById('formulaire');
  var reponses = {};

  questionsDuTypeService(ficheCourante.typeServiceCode).forEach(function (q) {
    var r = {};

    if (q.type === 'OUI_NON' || q.type === 'OUI_NON_NOMBRE' || q.type === 'CHOIX') {
      var caseCochee = formulaire.querySelector('input[name="' + q.id + '"]:checked');
      r.valeur = caseCochee ? caseCochee.value : '';
    }
    else if (q.type === 'CHOIX_MULTIPLE') {
      r.valeur = [];
      formulaire.querySelectorAll('input[name="' + q.id + '"]:checked').forEach(function (c) {
        r.valeur.push(c.value);
      });
    }
    else if (q.type === 'NOMBRE') {
      var texteNombre = formulaire.elements[q.id].value;
      r.valeur = (texteNombre === '') ? '' : Number(texteNombre);
    }
    else {
      r.valeur = formulaire.elements[q.id].value.trim();
    }

    // Nombre demandé seulement si OUI
    if (q.type === 'OUI_NON_NOMBRE' && r.valeur === 'OUI') {
      var texte = formulaire.elements[q.id + '_nombre'].value;
      r.nombre = (texte === '') ? '' : Number(texte);
    }

    // Précision du choix « Autre » (seulement si « Autre » est coché)
    var champAutre = formulaire.elements[q.id + '_autre'];
    if (champAutre && contientChoixAutre(r.valeur)) {
      r.autre = champAutre.value.trim();
    }

    var champAction = formulaire.elements[q.id + '_action'];
    if (champAction && champAction.value) r.action = champAction.value;

    var champCommentaire = formulaire.elements[q.id + '_commentaire'];
    if (champCommentaire && champCommentaire.value.trim() !== '') {
      r.commentaire = champCommentaire.value.trim();
    }

    if (estRepondue(r) || r.commentaire) {
      reponses[q.id] = r;
    }
  });
  return reponses;
}

function contientChoixAutre(valeur) {
  if (Array.isArray(valeur)) return valeur.some(estChoixAutre);
  return estChoixAutre(valeur);
}

/**
 * Montre ou cache les questions selon leur condition « Afficher si »,
 * montre ou cache les champs « Nombre » et « Précisez »,
 * et met à jour la barre de progression.
 */
function mettreAJourAffichage(reponses) {
  var questions = questionsDuTypeService(ficheCourante.typeServiceCode);
  // Règles de l'onglet Alertes, rangées par question : { 'Q7': règle, ... }
  var regles = tdbReglesParQuestion((configuration() || {}).alertes || []);

  questions.forEach(function (q) {
    afficherNonConformite(q, reponses, regles);
    var visible = questionVisible(q, reponses);
    document.getElementById('bloc-' + q.id).hidden = !visible;
    if (!visible) return;

    if (estRepondue(reponses[q.id])) {
      // La question vient d'être répondue : on efface son éventuel message d'erreur
      document.getElementById('bloc-' + q.id).classList.remove('en-erreur');
      document.getElementById('erreur-' + q.id).textContent = '';
    }

    var r = reponses[q.id] || {};
    var zoneNombre = document.getElementById('zone-' + q.id + '_nombre');
    if (zoneNombre) zoneNombre.hidden = (r.valeur !== 'OUI');
    var zoneAutre = document.getElementById('zone-' + q.id + '_autre');
    if (zoneAutre) zoneAutre.hidden = !contientChoixAutre(r.valeur);
  });

  // Avancement de chaque section : « 2/4 » et sa petite barre
  sectionsDuFormulaire().forEach(function (s, i) {
    var visibles = s.questions.filter(function (q) { return questionVisible(q, reponses); });
    var repondues = visibles.filter(function (q) { return estRepondue(reponses[q.id]); }).length;
    document.querySelectorAll('[data-compte="' + i + '"]').forEach(function (zone) {   // en-tête et liste des sections
      zone.textContent = repondues + '/' + visibles.length;
    });
    var barre = document.getElementById('barre-etape-' + i);
    barre.style.width = (visibles.length ? Math.round(repondues * 100 / visibles.length) : 100) + '%';
    barre.classList.toggle('complete', repondues === visibles.length);
  });
}

/**
 * Colore la question quand sa réponse déclenche une règle de l'onglet « Alertes » :
 * fond rouge pour CRITIQUE, fond orange pour IMPORTANT, avec un symbole et le message de la règle.
 * On réutilise tdbConstat (calcul-tableau-de-bord.js) : la question est jugée exactement
 * comme dans le tableau de bord.
 */
function afficherNonConformite(q, reponses, regles) {
  var bloc = document.getElementById('bloc-' + q.id);
  var zone = document.getElementById('alerte-' + q.id);
  var constat = regles[q.id] ? tdbConstat({ reponses: reponses }, q, regles[q.id]) : null;
  var niveau = (constat && constat.anomalie) ? constat.niveau : '';

  bloc.classList.toggle('alerte-critique', niveau === 'CRITIQUE');
  bloc.classList.toggle('alerte-importante', niveau === 'IMPORTANT');
  zone.hidden = (niveau !== 'CRITIQUE' && niveau !== 'IMPORTANT');
  zone.textContent = zone.hidden ? '' : (niveau === 'CRITIQUE' ? '✖ CRITIQUE : ' : '⚠ IMPORTANT : ') + constat.message;

  // Puces « Sur place » : seulement pour une réponse CRITIQUE. Sinon, on oublie le choix.
  var actions = document.getElementById('actions-' + q.id);
  actions.hidden = (niveau !== 'CRITIQUE');
  if (actions.hidden && reponses[q.id] && reponses[q.id].action) {
    delete reponses[q.id].action;
    document.getElementById('formulaire').elements[q.id + '_action'].value = '';
    actions.querySelectorAll('.puce').forEach(function (b) { b.classList.remove('active'); });
  }
}

/** Une question est visible si elle n'a pas de condition, ou si sa condition est remplie. */
function questionVisible(q, reponses) {
  if (!q.afficherSi) return true;
  return conditionRemplie(q.afficherSi, reponses);
}

/**
 * Évalue une condition de la colonne « Afficher si ». Exemples acceptés :
 *   Q3=OUI      Q3!=NON      Q9>0      Q9>=10      Q4=Connexion internet défaillante
 * Pour une question à choix multiple, « = » signifie « ce choix est coché ».
 */
function conditionRemplie(condition, reponses) {
  // Découpe « Q3=OUI » en 3 morceaux : Q3 / = / OUI
  var morceaux = condition.match(/^\s*([A-Za-z0-9_]+)\s*(!=|>=|<=|=|>|<)\s*(.+?)\s*$/);
  if (!morceaux) return true; // condition mal écrite : on affiche la question par prudence

  var idQuestion = morceaux[1].toUpperCase();
  var operateur = morceaux[2];
  var valeurAttendue = morceaux[3].toUpperCase();
  var reponse = reponses[idQuestion];
  var valeur = reponse ? reponse.valeur : '';

  if (Array.isArray(valeur)) {
    var estCoche = valeur.some(function (v) { return String(v).toUpperCase() === valeurAttendue; });
    return (operateur === '!=') ? !estCoche : estCoche;
  }

  var texte = String(valeur).toUpperCase();
  if (operateur === '=') return texte === valeurAttendue;
  if (operateur === '!=') return texte !== valeurAttendue;
  if (valeur === '' || valeur === undefined) return false; // comparaison de nombres sans réponse
  if (operateur === '>') return Number(valeur) > Number(valeurAttendue);
  if (operateur === '<') return Number(valeur) < Number(valeurAttendue);
  if (operateur === '>=') return Number(valeur) >= Number(valeurAttendue);
  if (operateur === '<=') return Number(valeur) <= Number(valeurAttendue);
  return true;
}


/* ---------------------------------------------------------------------
 *  CONTRÔLES ET ENREGISTREMENT
 * --------------------------------------------------------------------- */

/** Renvoie la liste des erreurs : [{ id: 'Q9', message: 'Réponse obligatoire' }, ...]. */
/**
 * Contrôles de cohérence non respectés, au même format que verifierReponses : [ { id, message } ],
 * une entrée par question concernée, dans l'ordre des questions (la première ouvre sa section).
 */
function erreursDeCoherence(reponses) {
  var ordre = questionsDuTypeService(ficheCourante.typeServiceCode).map(function (q) { return q.id; });
  var erreurs = [];
  incoherencesDeLaFiche({ typeServiceCode: ficheCourante.typeServiceCode, reponses: reponses }, configuration()).forEach(function (x) {
    x.ids.forEach(function (id) {
      if (!erreurs.some(function (e) { return e.id === id && e.message === x.message; })) erreurs.push({ id: id, message: x.message, niveau: x.niveau });
    });
  });
  return erreurs.sort(function (a, b) { return ordre.indexOf(a.id) - ordre.indexOf(b.id); });
}

function verifierReponses(reponses) {
  var erreurs = [];
  questionsDuTypeService(ficheCourante.typeServiceCode).forEach(function (q) {
    if (!questionVisible(q, reponses)) return; // une question cachée n'est jamais obligatoire
    var r = reponses[q.id] || {};

    // Obligatoire, ou obligatoire seulement selon une autre réponse (colonne « Obligatoire si »)
    var obligatoire = q.obligatoire || (q.obligatoireSi ? conditionRemplie(q.obligatoireSi, reponses) : false);
    if (obligatoire && !estRepondue(r)) {
      erreurs.push({ id: q.id, message: 'Réponse obligatoire' });
      return;
    }
    if (q.type === 'OUI_NON_NOMBRE' && r.valeur === 'OUI' && (r.nombre === '' || r.nombre === undefined)) {
      erreurs.push({ id: q.id, message: 'Indiquez le nombre' });
      return;
    }
    var nombre = (q.type === 'NOMBRE') ? r.valeur : r.nombre;
    if (nombre !== '' && nombre !== undefined && (q.type === 'NOMBRE' || q.type === 'OUI_NON_NOMBRE')) {
      if (q.min !== null && nombre < q.min) erreurs.push({ id: q.id, message: 'Minimum : ' + q.min });
      if (q.max !== null && nombre > q.max) erreurs.push({ id: q.id, message: 'Maximum : ' + q.max });
    }
    if (contientChoixAutre(r.valeur) && !r.autre) {
      erreurs.push({ id: q.id, message: 'Précisez la réponse « Autre »' });
    }
    var formatNonRespecte = problemeDeFormatReponse(q, r);
    if (formatNonRespecte) erreurs.push({ id: q.id, message: formatNonRespecte });
  });
  // Colonne « Message d'erreur » : remplace les messages automatiques de la question (une seule fois)
  var parId = {};
  questionsDuTypeService(ficheCourante.typeServiceCode).forEach(function (q) { parId[q.id] = q; });
  return erreurs.filter(function (e, i) {
    if (!parId[e.id].messageErreur) return true;
    e.message = parId[e.id].messageErreur;
    return erreurs.findIndex(function (x) { return x.id === e.id; }) === i;
  });
}

/**
 * Colonne Format d'une question : ENTIER (nombre), CHIFFRES, LONGUEUR<=n, MOTIF:expression (texte).
 * Renvoie le message si la réponse ne le respecte pas, '' sinon (ou si rien n'est saisi).
 */
function problemeDeFormatReponse(q, r) {
  var format = String(q.format || '').trim();
  if (!format) return '';
  var haut = format.toUpperCase();
  var nombre = q.type === 'NOMBRE' ? r.valeur : (q.type === 'OUI_NON_NOMBRE' ? r.nombre : undefined);
  if (haut === 'ENTIER') {
    return (nombre !== '' && nombre !== undefined && nombre !== null && !Number.isInteger(Number(nombre))) ? 'Nombre entier attendu' : '';
  }
  var texte = (q.type === 'TEXTE' || q.type === 'TEXTE_LONG') ? String(r.valeur || '') : '';
  if (texte === '') return '';
  if (haut === 'CHIFFRES' && !/^\d+$/.test(texte)) return 'Chiffres uniquement';
  var longueur = haut.match(/^LONGUEUR\s*<=\s*(\d+)$/);
  if (longueur && texte.length > Number(longueur[1])) return longueur[1] + ' caractères au plus';
  if (/^MOTIF:/i.test(format)) {
    try {
      if (!new RegExp('^(?:' + format.substring(6) + ')$').test(texte)) return 'Format attendu non respecté';
    } catch (e) { return ''; }   // motif illisible : refusé par « Vérifier les questions », on ne bloque pas l'agent
  }
  return '';
}

/**
 * Enregistre la fiche sur le téléphone.
 *  valider = false : BROUILLON (aucun contrôle, jamais envoyé au serveur)
 *  valider = true  : contrôle des réponses, puis la fiche part dans la file d'envoi
 */
async function enregistrerFiche(valider) {
  var reponses = lireReponsesDuFormulaire();

  // On ne garde pas les réponses des questions cachées
  questionsDuTypeService(ficheCourante.typeServiceCode).forEach(function (q) {
    if (!questionVisible(q, reponses)) delete reponses[q.id];
  });

  // Efface les anciennes erreurs affichées
  document.querySelectorAll('.question.en-erreur').forEach(function (bloc) { bloc.classList.remove('en-erreur'); });
  document.querySelectorAll('.texte-erreur').forEach(function (zone) { zone.textContent = ''; });

  if (valider) {
    var erreurs = verifierReponses(reponses);
    // Réponses complètes : on vérifie alors qu'elles sont cohérentes entre elles (onglet Controles).
    // BLOQUANT : impossible de valider. AVERTISSEMENT : l'agent confirme que les chiffres sont justes.
    var incoherent = false;
    if (erreurs.length === 0) {
      var coherence = erreursDeCoherence(reponses);
      var bloquantes = coherence.filter(function (e) { return e.niveau !== 'AVERTISSEMENT'; });
      var messages = coherence.map(function (e) { return e.message; }).filter(function (m, i, t) { return t.indexOf(m) === i; });
      if (bloquantes.length > 0) {
        erreurs = bloquantes;
        incoherent = true;
      } else if (coherence.length > 0 &&
                 !confirm('Chiffres inhabituels :\n\n• ' + messages.join('\n• ') + '\n\nLes chiffres sont-ils justes ? Valider quand même ?')) {
        erreurs = coherence;   // l'agent préfère vérifier : on lui montre les questions concernées
        incoherent = true;
      }
    }
    if (erreurs.length > 0) {
      // On ouvre la section de la première question à compléter
      ficheCourante.reponses = reponses;
      dessinerFormulaire(sectionDeLaQuestion(erreurs[0].id));
      erreurs.forEach(function (e) {
        document.getElementById('bloc-' + e.id).classList.add('en-erreur');
        var zone = document.getElementById('erreur-' + e.id);
        zone.textContent = zone.textContent ? zone.textContent + ' ' + e.message : e.message;   // plusieurs contrôles possibles
      });
      document.getElementById('bloc-' + erreurs[0].id).scrollIntoView({ behavior: 'smooth', block: 'center' });
      afficherMessage(incoherent ? 'Chiffres incohérents : corrigez les réponses signalées' : erreurs.length + ' question(s) à compléter');
      return;
    }
  }

  var fiche = ficheCourante;
  fiche.reponses = reponses;
  fiche.modifieLe = new Date().toISOString();

  if (valider) {
    fiche.statut = 'VALIDEE';
    fiche.etatEnvoi = 'a_envoyer';
    retenirTypeServiceParDefaut(fiche.typeServiceCode, fiche.serviceCode);
    if (configuration().params.captureGps && !fiche.lat) {
      var position = await obtenirPosition();
      if (position) {
        fiche.lat = position.lat;
        fiche.lng = position.lng;
      }
    }
  } else {
    fiche.statut = 'BROUILLON';
    fiche.etatEnvoi = 'brouillon';
  }

  enregistrerFicheLocale(fiche);
  effacerLocal('ficheEnCours');
  ficheCourante = null;
  // Validée : l'accueil affiche un bandeau avec le résumé à partager. Brouillon : un simple message.
  if (valider) ficheJusteValidee = fiche.id;
  else afficherMessage('Brouillon enregistré.');

  if (valider) synchroniser(false);
  afficherEcranChoix(); // retour au choix des types de service : l'agent enchaîne avec le type de service suivant
}

/**
 * Flèche « Retour ».
 *  - Brouillon déjà enregistré : il est mis à jour (rien n'est perdu).
 *  - Nouvelle fiche avec des réponses : l'agent choisit EXPLICITEMENT (fenêtre à 3 boutons) :
 *    enregistrer un brouillon, abandonner la saisie, ou continuer à remplir.
 *  - Fiche déjà validée : jamais repassée en brouillon ; ses modifications non enregistrées
 *    sont abandonnées (après confirmation).
 */
function quitterFormulaire() {
  var reponses = lireReponsesDuFormulaire();
  var aDesReponses = Object.keys(reponses).length > 0;
  if (ficheCourante.statut === 'VALIDEE' || !aDesReponses) { annulerSaisie(); return; }
  if (lireFiche(ficheCourante.id)) { enregistrerFiche(false); return; }   // brouillon existant
  ouvrirChoixBrouillon();
}

/** Fenêtre « Enregistrer en brouillon / Abandonner la saisie / Continuer la saisie ». */
function ouvrirChoixBrouillon() {
  var fenetre = document.createElement('div');
  fenetre.className = 'fond-fenetre';
  fenetre.id = 'choix-brouillon';
  fenetre.innerHTML =
    '<div class="fenetre" role="dialog" aria-modal="true" aria-labelledby="titre-choix-brouillon">' +
    '  <h2 id="titre-choix-brouillon">Quitter la fiche ?</h2>' +
    '  <p class="petit">La fiche n\'est pas validée. Voulez-vous garder vos réponses dans un brouillon ?</p>' +
    '  <button class="bouton bouton-principal" onclick="fermerChoixBrouillon(); enregistrerFiche(false)">Enregistrer en brouillon</button>' +
    '  <button class="bouton bouton-danger" onclick="fermerChoixBrouillon(); ficheModifiee = false; annulerSaisie()">Abandonner la saisie</button>' +
    '  <button class="bouton bouton-clair" onclick="fermerChoixBrouillon()">Continuer la saisie</button>' +
    '</div>';
  document.body.appendChild(fenetre);
  fenetre.querySelector('.bouton-principal').focus();
}

function fermerChoixBrouillon() {
  var fenetre = document.getElementById('choix-brouillon');
  if (fenetre) fenetre.remove();
}

/** Abandon de la saisie (après confirmation s'il y a des changements). */
function annulerSaisie() {
  if (ficheModifiee && !confirm('Abandonner les modifications non enregistrées ?')) return;
  effacerLocal('ficheEnCours');
  ficheCourante = null;
  afficherEcranChoix();
}

/**
 * Position GPS. Fonctionne sans Internet (le GPS est capté par le téléphone).
 * Renvoie null si l'agent refuse ou si le GPS ne répond pas en 10 secondes.
 */
function obtenirPosition() {
  return new Promise(function (resoudre) {
    if (!navigator.geolocation) return resoudre(null);
    navigator.geolocation.getCurrentPosition(
      function (pos) { resoudre({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
      function () { resoudre(null); },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}


/* ---------------------------------------------------------------------
 *  RÉSUMÉ D'UNE FICHE (à partager : WhatsApp, SMS, e-mail...)
 * --------------------------------------------------------------------- */

/**
 * Les points à régler d'une fiche : les réponses qui déclenchent une règle CRITIQUE ou IMPORTANT
 * de l'onglet Alertes, les critiques d'abord. [{ question, niveau, message, reponse }, ...]
 */
function pointsARegler(fiche) {
  var regles = tdbReglesParQuestion(configuration().alertes || []);
  var points = [];
  questionsDuTypeService(fiche.typeServiceCode).forEach(function (q) {
    if (!regles[q.id] || !fiche.reponses[q.id]) return;
    var constat = tdbConstat(fiche, q, regles[q.id]);
    if (constat && constat.anomalie && (constat.niveau === 'CRITIQUE' || constat.niveau === 'IMPORTANT')) {
      points.push({ question: q, niveau: constat.niveau, message: constat.message, reponse: fiche.reponses[q.id], texte: constat.texte });
    }
  });
  return points.sort(function (a, b) { return a.niveau === b.niveau ? 0 : (a.niveau === 'CRITIQUE' ? -1 : 1); });
}

/**
 * Le résumé d'une fiche en quelques lignes, à partager (WhatsApp, SMS...).
 * avecEntete = true : commence par l'établissement et la date (résumé d'UNE fiche).
 */
function resumeDeLaFiche(fiche, avecEntete) {
  var texte = avecEntete ? fiche.etabNom + ' · ' + dateLisible(fiche.dateVisite) + '\n' : '';
  texte += libelleService(fiche) + ' : ';
  var points = pointsARegler(fiche);
  if (points.length === 0) return texte + 'tout est en ordre.\n';
  texte += points.length + ' point(s) à régler\n';
  points.forEach(function (p) {
    texte += '- ' + p.niveau + ' : ' + p.message + (p.reponse.action ? ' (sur place : ' + p.reponse.action.toLowerCase() + ')' : '') + '\n';
  });
  return texte;
}
