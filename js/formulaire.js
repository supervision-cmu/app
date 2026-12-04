/*
  =====================================================================
  ÉCRAN « FORMULAIRE » : dessine et lit le formulaire d'un service
  =====================================================================
  Le formulaire n'est écrit nulle part en HTML : il est FABRIQUÉ à partir
  de la liste des questions du service (onglet Questions du Google Sheet).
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
  =====================================================================
*/

var ficheCourante = null;        // la fiche en cours de saisie
var ficheModifiee = false;       // true dès que l'agent a changé quelque chose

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
  dessinerFormulaire();
}

/** Fabrique le HTML complet du formulaire et l'affiche. */
function dessinerFormulaire() {
  var f = ficheCourante;
  var questions = questionsDuService(f.serviceCode);
  var dejaValidee = (f.statut === 'VALIDEE');

  // On mémorise l'établissement et la date : au retour, l'écran de choix sera déjà rempli
  choixEtablissement = f.etabCode;
  choixDate = f.dateVisite;

  var html =
    '<div class="carte entete-fiche">' +
    '  <h2>' + echapper(f.serviceNom) + '</h2>' +
    '  <div class="petit">' + echapper(f.etabNom) + ' · ' + dateLisible(f.dateVisite) + '</div>' +
    '  <div class="petit" id="texte-progression"></div>' +
    '  <div class="progression"><div id="barre-progression"></div></div>' +
    '</div>' +
    '<form id="formulaire" class="carte" oninput="quandLeFormulaireChange()" onchange="quandLeFormulaireChange()" onsubmit="return false">';

  // Les questions, regroupées par « Sous-section » (titre affiché quand elle change)
  var sousSectionPrecedente = '';
  questions.forEach(function (q) {
    if (q.sousSection && q.sousSection !== sousSectionPrecedente) {
      html += '<h3 class="sous-section">' + echapper(q.sousSection) + '</h3>';
    }
    sousSectionPrecedente = q.sousSection;
    html += htmlQuestion(q, f.reponses[q.id] || {});
  });

  html += '</form>' +
    '<div class="pied-formulaire">' +
    '  <button class="bouton" onclick="annulerSaisie()">Annuler</button>' +
    /* (dejaValidee ? '' : '  <button class="bouton" onclick="enregistrerFiche(false)">Brouillon</button>') + */
    '  <button class="bouton bouton-principal" onclick="enregistrerFiche(true)">' + (dejaValidee ? 'Enregistrer' : 'Valider') + '</button>' +
    '</div>';

  document.getElementById('ecran-formulaire').innerHTML = html;
  afficherEcran('ecran-formulaire');
  mettreAJourAffichage(lireReponsesDuFormulaire());
}

/** Fabrique le HTML d'UNE question selon son type. « r » est la réponse déjà saisie (ou {}). */
function htmlQuestion(q, r) {
  var id = echapper(q.id);
  var html = '<div class="question" id="bloc-' + id + '">';
  html += '<div class="libelle">' + echapper(q.libelle) + (q.obligatoire ? ' <span class="obligatoire">*</span>' : '') + '</div>';
  if (q.aide) html += '<div class="aide">' + echapper(q.aide) + '</div>';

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
    html += '<textarea name="' + id + '">' + echapper(r.valeur) + '</textarea>';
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
    html += '<input name="' + id + '" value="' + echapper(r.valeur) + '">';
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
  return attributs;
}

function estChoixAutre(choix) {
  return /^autre/i.test(String(choix)); // commence par « Autre » (majuscule ou non)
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

  questionsDuService(ficheCourante.serviceCode).forEach(function (q) {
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
  var questions = questionsDuService(ficheCourante.serviceCode);
  var nbVisibles = 0;
  var nbRepondues = 0;
  // Règles de l'onglet Alertes, rangées par question : { 'Q7': règle, ... }
  var regles = tdbReglesParQuestion((configuration() || {}).alertes || []);

  questions.forEach(function (q) {
    afficherNonConformite(q, reponses, regles);
    var visible = questionVisible(q, reponses);
    document.getElementById('bloc-' + q.id).hidden = !visible;
    if (!visible) return;

    nbVisibles++;
    if (estRepondue(reponses[q.id])) {
      nbRepondues++;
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

  var pourcentage = nbVisibles ? Math.round(nbRepondues * 100 / nbVisibles) : 0;
  document.getElementById('texte-progression').textContent = nbRepondues + ' / ' + nbVisibles + ' questions répondues';
  document.getElementById('barre-progression').style.width = pourcentage + '%';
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
function verifierReponses(reponses) {
  var erreurs = [];
  questionsDuService(ficheCourante.serviceCode).forEach(function (q) {
    if (!questionVisible(q, reponses)) return; // une question cachée n'est jamais obligatoire
    var r = reponses[q.id] || {};

    if (q.obligatoire && !estRepondue(r)) {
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
  });
  return erreurs;
}

/**
 * Enregistre la fiche sur le téléphone.
 *  valider = false : BROUILLON (aucun contrôle, jamais envoyé au serveur)
 *  valider = true  : contrôle des réponses, puis la fiche part dans la file d'envoi
 */
async function enregistrerFiche(valider) {
  var reponses = lireReponsesDuFormulaire();

  // On ne garde pas les réponses des questions cachées
  questionsDuService(ficheCourante.serviceCode).forEach(function (q) {
    if (!questionVisible(q, reponses)) delete reponses[q.id];
  });

  // Efface les anciennes erreurs affichées
  document.querySelectorAll('.question.en-erreur').forEach(function (bloc) { bloc.classList.remove('en-erreur'); });
  document.querySelectorAll('.texte-erreur').forEach(function (zone) { zone.textContent = ''; });

  if (valider) {
    var erreurs = verifierReponses(reponses);
    if (erreurs.length > 0) {
      erreurs.forEach(function (e) {
        document.getElementById('bloc-' + e.id).classList.add('en-erreur');
        document.getElementById('erreur-' + e.id).textContent = e.message;
      });
      document.getElementById('bloc-' + erreurs[0].id).scrollIntoView({ behavior: 'smooth', block: 'center' });
      afficherMessage(erreurs.length + ' question(s) à compléter');
      return;
    }
  }

  var fiche = ficheCourante;
  fiche.reponses = reponses;
  fiche.modifieLe = new Date().toISOString();

  if (valider) {
    fiche.statut = 'VALIDEE';
    fiche.etatEnvoi = 'a_envoyer';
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
  afficherMessage(valider ? 'Fiche enregistrée ✔ Elle sera envoyée dès que possible.' : 'Brouillon enregistré.');

  if (valider) synchroniser(false);
  afficherEcranChoix(); // retour au choix des services : l'agent enchaîne avec le service suivant
}

/** Bouton « Annuler ». */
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
