/*
  =====================================================================
  CONSOLE D'ADMINISTRATION : ÉTABLISSEMENTS, SERVICES, SOUS-SERVICES
  =====================================================================
  - Onglets en haut de la console : Agents | Établissements | Services | Sous-services.
  - Ajouter, modifier, désactiver, supprimer une ligne des onglets du même nom du Google Sheet.
  - Le CODE ne change plus après la création (fiches, questions et agents y font référence).
  - Le serveur refuse de supprimer ce qui est utilisé : on DÉSACTIVE alors (case « Actif »).
  - Après chaque modification, le serveur renvoie la nouvelle configuration : l'écran « Ma visite »
    de l'administrateur est à jour tout de suite ; les autres téléphones à leur prochaine synchronisation.
  - Les questions d'un service restent dans l'onglet Questions du Sheet.
  =====================================================================
*/

var adminOnglet = 'AGENTS';   // onglet affiché dans la console
var adminRef = {};            // adminRef.SERVICES = lignes reçues du serveur (actives ou non)

var REF_ADMIN = {
  ETABLISSEMENTS: { titre: 'Établissements', un: 'un établissement', nouveau: 'Nouvel établissement' },
  SERVICES: { titre: 'Services', un: 'un service', nouveau: 'Nouveau service' },
  SOUS_SERVICES: { titre: 'Sous-services', un: 'un sous-service', nouveau: 'Nouveau sous-service' }
};

/** Barre d'onglets de la console. */
function htmlOngletsAdmin() {
  var onglets = [['AGENTS', 'Agents'], ['ETABLISSEMENTS', 'Établissements'], ['SERVICES', 'Services'], ['SOUS_SERVICES', 'Sous-services']];
  return '<div class="onglets-admin" role="tablist">' + onglets.map(function (o) {
    var actif = o[0] === adminOnglet;
    return '<button role="tab" aria-selected="' + actif + '" class="onglet-admin' + (actif ? ' actif' : '') + '" ' +
      'onclick="changerOngletAdmin(\'' + o[0] + '\')">' + o[1] + '</button>';
  }).join('') + '</div>';
}

function changerOngletAdmin(onglet) {
  adminOnglet = onglet;
  adminPinMontre = null;
  if (onglet === 'AGENTS') chargerAgentsAdmin(); else dessinerReferentiel();
}

/** Charge les trois onglets en une fois (les formulaires ont besoin des trois). */
async function chargerReferentiels() {
  document.getElementById('contenu-admin').innerHTML = htmlOngletsAdmin() + '<p class="petit">Chargement…</p>';
  try {
    var types = Object.keys(REF_ADMIN);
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
function nomServiceRef(code) { var s = refParCode('SERVICES', code); return s ? s.nom : code; }
function nomEtabRef(code) { var e = refParCode('ETABLISSEMENTS', code); return e ? e.nom : code; }
function listeDeNoms(codes, nommer, siVide) { return codes.length ? codes.map(nommer).join(', ') : siVide; }

/** Ordre d'affichage : services par Ordre ; sous-services par service puis Ordre ; établissements par nom. */
function lignesTrieesRef(type) {
  var ordreService = function (code) { var s = refParCode('SERVICES', code); return s ? Number(s.ordre) || 0 : 999; };
  return (adminRef[type] || []).slice().sort(function (a, b) {
    if (a.actif !== b.actif) return a.actif ? -1 : 1;   // les actifs d'abord
    if (type === 'ETABLISSEMENTS') return a.nom.localeCompare(b.nom, 'fr');
    if (type === 'SOUS_SERVICES' && a.fonction !== b.fonction) return ordreService(a.fonction) - ordreService(b.fonction);
    return (Number(a.ordre) || 0) - (Number(b.ordre) || 0);
  });
}

/** Détail affiché sous le nom, dans la liste. */
function detailRef(type, x) {
  var config = configuration();
  if (type === 'ETABLISSEMENTS') {
    return [x.code, x.district, x.region, x.type].filter(Boolean).join(' · ') + ' · ' +
      listeDeNoms(x.services, nomServiceRef, 'tous les services');
  }
  if (type === 'SERVICES') {
    var nbQuestions = config.questions.filter(function (q) { return q.service === x.code; }).length;
    var nbSous = (adminRef.SOUS_SERVICES || []).filter(function (s) { return s.fonction === x.code && s.actif; }).length;
    return x.code + ' · ordre ' + (x.ordre === '' ? '-' : x.ordre) + ' · ' + nbQuestions + ' question' + (nbQuestions > 1 ? 's' : '') +
      (nbSous ? ' · ' + nbSous + ' sous-service' + (nbSous > 1 ? 's' : '') : '');
  }
  return nomServiceRef(x.fonction) + ' · ' + x.code + ' · ' + listeDeNoms(x.etablissements, nomEtabRef, 'tous les établissements');
}

/** Liste d'un onglet. */
async function dessinerReferentiel() {
  if (!adminRef.SERVICES && !(await chargerReferentiels())) return;
  var type = adminOnglet;
  var lignes = lignesTrieesRef(type);
  var actifs = lignes.filter(function (x) { return x.actif; }).length;
  var aide = {
    ETABLISSEMENTS: 'Les agents et les sous-services s\'y rattachent par le code.',
    SERVICES: 'Les questions d\'un service se règlent dans l\'onglet Questions du Google Sheet (colonne Service = code du service).',
    SOUS_SERVICES: 'Un service sans sous-service reste une seule tuile dans « Ma visite ». Un sous-service reprend les questions de son service.'
  }[type];
  document.getElementById('contenu-admin').innerHTML =
    htmlOngletsAdmin() +
    '<div class="carte">' +
    '  <div class="entete-admin"><h2>' + REF_ADMIN[type].titre + '</h2>' +
    '    <button class="bouton bouton-principal bouton-ajout" onclick="ouvrirFicheReferentiel(0)">＋ Ajouter</button></div>' +
    '  <p class="petit">' + actifs + ' actif' + (actifs > 1 ? 's' : '') + ' · ' + (lignes.length - actifs) + ' inactif' + (lignes.length - actifs > 1 ? 's' : '') + '</p>' +
    '  <p class="petit">' + aide + '</p>' +
    '  <ul class="liste-agents">' + (lignes.length === 0 ? '<li class="petit">Aucune ligne pour l\'instant.</li>' : lignes.map(function (x) {
      return '<li><button class="ligne-agent' + (x.actif ? '' : ' inactif') + '" onclick="ouvrirFicheReferentiel(' + x.ligne + ')">' +
        '<strong>' + echapper(x.nom || '(sans nom)') + '</strong> ' + (x.actif ? '' : '<span class="badge-agent">Inactif</span> ') +
        '<span class="petit">' + echapper(detailRef(type, x)) + '</span></button></li>';
    }).join('')) + '</ul>' +
    '</div>';
}

/** Cases à cocher d'une liste de codes (services d'un établissement, établissements d'un sous-service). */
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
  var nouveau = !ligne;
  var x = nouveau
    ? { ligne: 0, code: '', nom: '', district: '', region: '', type: '', services: [], ordre: '', description: '', fonction: '', etablissements: [], actif: true }
    : (adminRef[type] || []).filter(function (y) { return y.ligne === ligne; })[0];
  if (!x) return;
  var champ = function (id, libelle, valeur, attributs) {
    return '<label>' + libelle + '<input id="ref-' + id + '" value="' + echapper(valeur === undefined ? '' : valeur) + '" ' + (attributs || '') + '></label>';
  };
  var html = '';
  if (type === 'SOUS_SERVICES') {
    // Le service du sous-service ne change pas après la création (fait partie de sa clé)
    html += '<label>Service<select id="ref-fonction"' + (nouveau ? ' required' : ' disabled') + '><option value="">— Choisir —</option>' +
      lignesTrieesRef('SERVICES').map(function (s) {
        return '<option value="' + echapper(s.code) + '"' + (s.code === x.fonction ? ' selected' : '') + '>' + echapper(s.nom) + (s.actif ? '' : ' (inactif)') + '</option>';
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
      htmlCasesRef('ref-service', 'Services proposés', 'Aucune case cochée = tous les services.', 'SERVICES', x.services);
  }
  if (type === 'SERVICES') {
    html += champ('description', 'Description <span class="petit">(facultatif)</span>', x.description, 'maxlength="200"');
  }
  html += champ('ordre', 'Ordre d\'affichage <span class="petit">(facultatif)</span>', x.ordre, 'type="number" step="1"');
  if (type === 'SOUS_SERVICES') {
    html += htmlCasesRef('ref-etab', 'Établissements', 'Aucune case cochée = tous les établissements.', 'ETABLISSEMENTS', x.etablissements);
  }
  html += '<label class="case-etab"><input type="checkbox" id="ref-actif"' + (x.actif ? ' checked' : '') + '> ' +
    'Actif <span class="petit">(décocher pour le retirer des téléphones sans rien effacer)</span></label>';

  document.getElementById('contenu-admin').innerHTML =
    htmlOngletsAdmin() +
    '<div class="carte">' +
    '  <button class="bouton bouton-clair" onclick="dessinerReferentiel()">← ' + REF_ADMIN[type].titre + '</button>' +
    '  <h2>' + (nouveau ? REF_ADMIN[type].nouveau : echapper(x.nom)) + '</h2>' +
    (type === 'SERVICES' && nouveau ? '<p class="petit">Ajoutez ensuite ses questions dans l\'onglet Questions du Google Sheet : sans question, le service apparaît vide.</p>' : '') +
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
  if (type === 'ETABLISSEMENTS') Object.assign(valeurs, { district: lire('district'), region: lire('region'), type: lire('type'), services: cochees('ref-service') });
  if (type === 'SERVICES') valeurs.description = lire('description');
  if (type === 'SOUS_SERVICES') Object.assign(valeurs, { fonction: lire('fonction'), etablissements: cochees('ref-etab') });

  bouton.disabled = true;
  try {
    var reponse = await appelAdmin('adminEnregistrerReferentiel', { type: type, ligne: Number(formulaire.getAttribute('data-ligne')) || 0, valeurs: valeurs });
    if (!reponse.ok) { zoneMessage.textContent = reponse.erreur; return; }
    appliquerReponseReferentiel(type, reponse);
    afficherMessage('Enregistré ✔');
  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    bouton.disabled = false;
  }
}

/** Bouton « Supprimer » : le serveur refuse si la ligne est utilisée. */
async function supprimerReferentielAdmin(ligne) {
  var type = adminOnglet;
  var x = (adminRef[type] || []).filter(function (y) { return y.ligne === ligne; })[0];
  if (!x || !confirm('Supprimer définitivement « ' + x.nom + ' » (' + x.code + ') ?')) return;
  var zoneMessage = document.getElementById('message-admin');
  try {
    // « cible » et non « code » : « code » porte déjà le code de l'administrateur (sa session), voir appelAdmin
    var reponse = await appelAdmin('adminSupprimerReferentiel', { type: type, ligne: ligne, cible: x.code, fonction: x.fonction || '' });
    if (!reponse.ok) { zoneMessage.textContent = reponse.erreur; return; }
    appliquerReponseReferentiel(type, reponse);
    afficherMessage('Supprimé ✔');
  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  }
}

/** Après un enregistrement ou une suppression : liste à jour, configuration du téléphone à jour. */
function appliquerReponseReferentiel(type, reponse) {
  adminRef[type] = reponse.lignes;
  if (reponse.config) ecrireLocal('config', reponse.config);
  dessinerReferentiel();
}
