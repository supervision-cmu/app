/*
  =====================================================================
  CONSOLE D'ADMINISTRATION (menu ☰ > Administration, rôle ADMIN)
  =====================================================================
  - Liste des agents : qui est actif, qui doit changer son PIN, dernière connexion.
  - Ajouter, modifier, désactiver, supprimer un agent ; réinitialiser un PIN oublié.
  - Il faut Internet : tout se fait directement dans l'onglet Agents du Google Sheet.
  - Le serveur revérifie tout (session, rôle ADMIN, valeurs) : cet écran n'est qu'une interface.
  - Les PIN ne sont jamais affichés, sauf un PIN PROVISOIRE, une seule fois, juste après
    sa création, pour que l'administrateur le transmette à l'agent.
  =====================================================================
*/

var adminAgents = [];        // dernière liste reçue du serveur
var adminRecherche = '';     // texte du champ de recherche
var adminPinMontre = null;   // { code, nom, pin } : PIN provisoire à transmettre (affiché une fois)

var ROLES_ADMIN = [
  { code: 'AGENT', libelle: 'Agent', aide: 'remplit les fiches de son établissement' },
  { code: 'SUPERVISEUR', libelle: 'Superviseur', aide: 'consulte et contrôle, ne crée pas de fiche' },
  { code: 'ADMIN', libelle: 'Administrateur', aide: 'comme superviseur, et gère les agents' }
];

/** Menu « Administration ». */
function ouvrirAdministration() {
  adminPinMontre = null;
  adminRef = {};   // établissements, types de service, services : relus du Sheet à chaque ouverture (referentiels.js)
  afficherEcran('ecran-admin');
  document.getElementById('contenu-admin').innerHTML = '<p class="petit">Chargement des agents…</p>';
  chargerAgentsAdmin();
}

/** Envoie une action d'administration au serveur (ou à la démonstration). */
async function appelAdmin(action, donnees) {
  var session = lireLocal('session', null);
  if (MODE_DEMO) return adminDemo(action, donnees || {}, session.agent.code);
  if (!navigator.onLine) return { ok: false, erreur: 'Il faut Internet pour gérer les agents.' };
  var reponse = await appelerServeur(Object.assign({ action: action, code: session.agent.code, jeton: session.jeton }, donnees || {}));
  if (reponse.erreur === 'SESSION_EXPIREE') reponse.erreur = 'Votre session n\'est plus valable : déconnectez-vous puis reconnectez-vous.';
  return reponse;
}

/** Recharge la liste depuis le Sheet. */
async function chargerAgentsAdmin() {
  try {
    var reponse = await appelAdmin('adminListerAgents');
    if (!reponse.ok) { afficherErreurAdmin(reponse.erreur); return; }
    adminAgents = reponse.agents;
    dessinerAdmin();
  } catch (erreur) {
    afficherErreurAdmin('Impossible de joindre le serveur. Vérifiez la connexion Internet.');
  }
}

function afficherErreurAdmin(message) {
  document.getElementById('contenu-admin').innerHTML =
    '<div class="carte"><p class="message-erreur">' + echapper(message) + '</p>' +
    '<button class="bouton" onclick="ouvrirAdministration()">Réessayer</button></div>';
}

/** Nom lisible d'un établissement (le code s'il n'est pas dans la configuration). */
function nomEtablissementAdmin(code) {
  var etab = configuration().etablissements.filter(function (e) { return e.code === code; })[0];
  return etab ? etab.nom : code;
}

function libelleRole(code) {
  var role = ROLES_ADMIN.filter(function (r) { return r.code === code; })[0];
  return role ? role.libelle : code;
}

/** Écran principal : PIN provisoire à transmettre (s'il y en a un), résumé, recherche, liste. */
function dessinerAdmin() {
  if (adminOnglet === 'IMPORT') { dessinerImport(); return; }        // import en masse : import.js
  if (adminOnglet !== 'AGENTS') { dessinerReferentiel(); return; }   // autres onglets : referentiels.js
  var actifs = adminAgents.filter(function (a) { return a.actif; });
  var aChanger = actifs.filter(function (a) { return a.etatPin !== 'choisi'; }).length;
  document.getElementById('contenu-admin').innerHTML =
    htmlOngletsAdmin() +
    htmlPinProvisoire() +
    '<div class="carte">' +
    '  <div class="entete-admin"><h2>Agents</h2>' +
    '    <button class="bouton bouton-principal bouton-ajout" onclick="ouvrirFicheAgent(\'\')">＋ Ajouter un agent</button></div>' +
    '  <p class="petit">' + actifs.length + ' actif' + (actifs.length > 1 ? 's' : '') +
    ' · ' + (adminAgents.length - actifs.length) + ' inactif' + (adminAgents.length - actifs.length > 1 ? 's' : '') +
    (aChanger ? ' · ' + aChanger + ' PIN à changer' : '') + '</p>' +
    '  <input type="search" id="recherche-agents" placeholder="Chercher un nom, un code, un établissement…" value="' + echapper(adminRecherche) + '"' +
    '         oninput="adminRecherche = this.value; dessinerListeAgents()">' +
    '  <ul class="liste-agents" id="liste-agents"></ul>' +
    '</div>';
  dessinerListeAgents();
}

/** La liste seule (redessinée à chaque lettre tapée, sans perdre le curseur de la recherche). */
function dessinerListeAgents() {
  var recherche = adminRecherche.trim().toLowerCase();
  var liste = adminAgents.filter(function (a) {
    if (!recherche) return true;
    var texte = [a.code, a.nom, libelleRole(a.role), a.telephone].concat(a.etablissements.map(nomEtablissementAdmin), a.etablissements).join(' ').toLowerCase();
    return texte.indexOf(recherche) >= 0;
  }).sort(function (a, b) {
    if (a.actif !== b.actif) return a.actif ? -1 : 1;          // les actifs d'abord
    return a.nom.localeCompare(b.nom, 'fr');
  });
  document.getElementById('liste-agents').innerHTML = liste.length === 0
    ? '<li class="petit">Aucun agent ne correspond.</li>'
    : liste.map(function (a) {
      // Un ADMIN voit tout ; pour les autres, aucune case cochée = aucun établissement
      var etabs = a.role === 'ADMIN' ? 'tous les établissements'
        : a.etablissements.length ? a.etablissements.map(nomEtablissementAdmin).join(', ') : 'aucun établissement';
      return '<li><button class="ligne-agent' + (a.actif ? '' : ' inactif') + '" onclick="ouvrirFicheAgent(\'' + echapper(a.code) + '\')">' +
        '<strong>' + echapper(a.nom || '(sans nom)') + '</strong> ' +
        (a.actif ? '' : '<span class="badge-agent">Inactif</span> ') +
        (a.actif && a.etatPin === 'provisoire' ? '<span class="badge-agent badge-attente">PIN à changer</span> ' : '') +
        (a.etatPin === 'vide' ? '<span class="badge-agent badge-erreur">Sans PIN</span> ' : '') +
        (a.actif && a.role !== 'ADMIN' && a.etablissements.length === 0 ? '<span class="badge-agent badge-erreur">Sans établissement</span> ' : '') +
        '<span class="petit">' + echapper(a.code) + ' · ' + libelleRole(a.role) + ' · ' + echapper(etabs) +
        (a.dernierContact ? ' · vu le ' + dateLisible(a.dernierContact.substring(0, 10)) : '') + '</span>' +
        '</button></li>';
    }).join('');
}

/** Code proposé pour un nouvel agent : A + le plus grand numéro existant + 1 (A001, A002...). */
function codeSuivantAdmin() {
  var max = 0;
  adminAgents.forEach(function (a) {
    var m = /^A(\d+)$/.exec(a.code);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return 'A' + String(max + 1).padStart(3, '0');
}

/** Formulaire d'un agent : code '' = nouvel agent. */
function ouvrirFicheAgent(code) {
  adminPinMontre = null;
  var moi = agentConnecte().code;
  var a = code ? adminAgents.filter(function (x) { return x.code === code; })[0]
               : { ligne: 0, code: codeSuivantAdmin(), nom: '', role: 'AGENT', etablissements: [], telephone: '', actif: true, etatPin: '' };
  if (!a) return;
  var nouveau = !code;
  var estMoi = a.code === moi;

  // Établissements : ceux de la configuration, plus ceux de l'agent qu'on ne connaît pas (gardés)
  var codesEtabs = configuration().etablissements.map(function (e) { return e.code; });
  a.etablissements.forEach(function (c) { if (codesEtabs.indexOf(c) < 0) codesEtabs.push(c); });
  var cases = codesEtabs.map(function (c) {
    return '<label class="case-etab"><input type="checkbox" name="etab" value="' + echapper(c) + '"' +
      (a.etablissements.indexOf(c) >= 0 ? ' checked' : '') + '> ' + echapper(nomEtablissementAdmin(c)) + ' <span class="petit">' + echapper(c) + '</span></label>';
  }).join('');

  var roles = ROLES_ADMIN.map(function (r) {
    return '<option value="' + r.code + '"' + (a.role === r.code ? ' selected' : '') + '>' + r.libelle + '</option>';
  }).join('');
  var aideRoles = ROLES_ADMIN.map(function (r) { return r.libelle + ' : ' + r.aide; }).join(' · ');

  document.getElementById('contenu-admin').innerHTML =
    '<div class="carte">' +
    '  <button class="bouton bouton-clair" onclick="dessinerAdmin(); chargerAgentsAdmin()">← Agents</button>' +
    '  <h2>' + (nouveau ? 'Nouvel agent' : echapper(a.nom)) + '</h2>' +
    (estMoi ? '<p class="petit">C\'est votre compte : vous ne pouvez pas changer votre rôle ni le désactiver.</p>' : '') +
    '  <form onsubmit="enregistrerAgentAdmin(event)" data-ligne="' + a.ligne + '">' +
    '    <label>Code de connexion' +
    '      <input id="admin-code" value="' + echapper(a.code) + '" ' + (nouveau ? 'required maxlength="20" autocapitalize="characters"' : 'readonly') + '>' +
    '      <span class="petit">' + (nouveau ? 'Proposé automatiquement ; il ne pourra plus être changé.' : 'Ne change pas : les fiches y font référence.') + '</span></label>' +
    '    <label>Nom et prénoms<input id="admin-nom" value="' + echapper(a.nom) + '" required maxlength="80"></label>' +
    '    <label>Rôle<select id="admin-role"' + (estMoi ? ' disabled' : '') + '>' + roles + '</select>' +
    '      <span class="petit">' + aideRoles + '.</span></label>' +
    '    <fieldset class="etabs-admin" onchange="remplirServicesAdmin()"><legend>Établissements</legend>' +
    '      <p class="petit">Agent et superviseur : cochez au moins un établissement, sinon le compte n\'a accès à aucun. ' +
    'Un administrateur a accès à tous, quelle que soit cette liste.</p>' + cases + '</fieldset>' +
    '    <label>Téléphone <span class="petit">(facultatif)</span><input id="admin-telephone" type="tel" value="' + echapper(a.telephone) + '" maxlength="30"></label>' +
    // Type de service proposé par défaut dans « Ma visite » (l'agent peut en changer)
    '    <label>Type de service par défaut <span class="petit">(facultatif)</span><select id="admin-type-service" onchange="remplirServicesAdmin()"><option value="">Tous les types de service</option>' +
    configuration().typesService.map(function (s) {
      return '<option value="' + echapper(s.code) + '"' + (s.code === (a.typeService || '') ? ' selected' : '') + '>' + echapper(s.nom) + '</option>';
    }).join('') + '</select></label>' +
    // Service par défaut : sert de filtre par défaut (tableau de bord, liste des fiches).
    // Sa liste dépend du type de service et des établissements cochés : remplie par remplirServicesAdmin.
    '    <label>Service par défaut <span class="petit">(facultatif)</span>' +
    '      <select id="admin-service" data-initial="' + echapper(a.service || '') + '"></select></label>' +
    '    <label class="case-etab"><input type="checkbox" id="admin-actif"' + (a.actif ? ' checked' : '') + (estMoi ? ' disabled' : '') + '> ' +
    '      Actif <span class="petit">(décocher pour suspendre l\'accès sans rien effacer)</span></label>' +
    '    <p id="message-admin" class="message-erreur"></p>' +
    '    <button class="bouton bouton-principal" type="submit" id="bouton-admin">' + (nouveau ? 'Créer l\'agent' : 'Enregistrer') + '</button>' +
    '  </form>' +
    (nouveau || estMoi ? '' :
      '  <div class="actions-admin">' +
      '    <p class="petit">PIN : ' + (a.etatPin === 'choisi' ? 'choisi par l\'agent (chiffré).' : a.etatPin === 'vide' ? 'aucun : l\'agent ne peut pas se connecter.' : 'provisoire, pas encore changé par l\'agent.') + '</p>' +
      '    <button class="bouton" onclick="reinitialiserPinAdmin(\'' + echapper(a.code) + '\')">🔑 Donner un nouveau PIN provisoire</button>' +
      '    <button class="bouton bouton-danger" onclick="supprimerAgentAdmin(\'' + echapper(a.code) + '\')">🗑 Supprimer l\'agent</button>' +
      '  </div>') +
    '</div>';
  remplirServicesAdmin();
  window.scrollTo(0, 0);
}

/**
 * Liste « Service par défaut » liée au « Type de service par défaut » : seulement les services de ce type de service,
 * dans les établissements cochés (aucun coché = tous). Appelée à l'ouverture de la fiche de l'agent,
 * puis à chaque changement de type de service ou d'établissement. Le choix en cours est gardé s'il reste valable.
 */
function remplirServicesAdmin() {
  var liste = document.getElementById('admin-service');
  if (!liste) return;
  var typeService = document.getElementById('admin-type-service').value;
  var actuel = liste.options.length ? liste.value : liste.getAttribute('data-initial');   // premier remplissage : valeur enregistrée
  var coches = Array.prototype.map.call(document.querySelectorAll('#ecran-admin input[name=etab]:checked'), function (c) { return c.value; });
  var vus = {};
  var choix = (configuration().services || []).filter(function (x) {
    if (x.typeService !== typeService || vus[x.code]) return false;
    if (coches.length && coches.indexOf(x.etab) < 0 && x.code !== actuel) return false;   // la valeur enregistrée reste visible
    vus[x.code] = true;
    return true;
  });
  if (!typeService) {
    liste.innerHTML = '<option value="">— Choisissez d\'abord un type de service —</option>';
  } else if (choix.length === 0) {
    // Le type de service peut avoir des services… mais seulement dans des établissements non cochés :
    // on le dit, sinon l'administrateur croit que la liste est cassée.
    var ailleurs = (configuration().services || []).filter(function (x) { return x.typeService === typeService; });
    var etabsAilleurs = ailleurs.map(function (x) { return x.etab; })
      .filter(function (c, i, t) { return t.indexOf(c) === i; })
      .map(function (c) { return nomEtablissementAdmin(c); });
    liste.innerHTML = ailleurs.length
      ? '<option value="">Aucun service dans les établissements cochés (il y en a pour : ' + echapper(etabsAilleurs.join(', ')) + ')</option>'
      : '<option value="">Aucun service pour ce type de service</option>';
  } else {
    liste.innerHTML = '<option value="">Aucun (tout le type de service)</option>' + choix.map(function (x) {
      return '<option value="' + echapper(x.code) + '"' + (x.code === actuel ? ' selected' : '') + '>' + echapper(x.nom) + '</option>';
    }).join('');
  }
  liste.disabled = choix.length === 0;
}

/** Bouton « Créer l'agent » / « Enregistrer ». */
async function enregistrerAgentAdmin(evenement) {
  evenement.preventDefault();
  var formulaire = evenement.target;
  var zoneMessage = document.getElementById('message-admin');
  var bouton = document.getElementById('bouton-admin');
  var agent = {
    ligne: Number(formulaire.getAttribute('data-ligne')) || 0,
    code: document.getElementById('admin-code').value.trim().toUpperCase(),
    nom: document.getElementById('admin-nom').value.trim(),
    role: document.getElementById('admin-role').value,
    etablissements: Array.prototype.map.call(formulaire.querySelectorAll('input[name=etab]:checked'), function (c) { return c.value; }),
    telephone: document.getElementById('admin-telephone').value.trim(),
    // Les deux listes sont liées : le service appartient toujours au type de service choisi
    typeService: document.getElementById('admin-type-service').value,
    service: document.getElementById('admin-service').value,
    actif: document.getElementById('admin-actif').checked
  };
  var liberer = occuperAdmin(bouton, agent.ligne ? 'Enregistrement…' : 'Création en cours…');
  try {
    var reponse = await appelAdmin('adminEnregistrerAgent', { agent: agent });
    if (!reponse.ok) { zoneMessage.textContent = reponse.erreur; return; }
    adminAgents = reponse.agents;
    if (reponse.pinProvisoire) adminPinMontre = { code: reponse.code, nom: agent.nom, pin: reponse.pinProvisoire };
    dessinerAdmin();
    if (!reponse.pinProvisoire) afficherMessage('Agent enregistré ✔');
  } catch (erreur) {
    zoneMessage.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    liberer();
  }
}

/** PIN oublié : un nouveau PIN provisoire, affiché une fois. */
async function reinitialiserPinAdmin(code) {
  var a = adminAgents.filter(function (x) { return x.code === code; })[0];
  if (!a || !confirm('Donner un nouveau PIN provisoire à ' + a.nom + ' (' + a.code + ') ?\n\nSon PIN actuel ne marchera plus et ses téléphones devront se reconnecter.')) return;
  var liberer = occuperAdmin(document.querySelector('#contenu-admin button[onclick^="reinitialiserPinAdmin"]'), 'Nouveau PIN en cours…');
  try {
    var reponse = await appelAdmin('adminReinitialiserPin', { ligne: a.ligne, cible: a.code });
    if (!reponse.ok) { alert(reponse.erreur); return; }
    adminAgents = reponse.agents;
    adminPinMontre = { code: a.code, nom: a.nom, pin: reponse.pinProvisoire };
    dessinerAdmin();
  } catch (erreur) {
    alert('Impossible de joindre le serveur. Vérifiez la connexion Internet.');
  } finally {
    liberer();
  }
}

/** Suppression définitive (après confirmation). Les fiches de l'agent restent dans le Sheet. */
async function supprimerAgentAdmin(code) {
  var a = adminAgents.filter(function (x) { return x.code === code; })[0];
  if (!a || !confirm('Supprimer définitivement ' + a.nom + ' (' + a.code + ') ?\n\n' +
      'Ses fiches restent dans le Google Sheet. Pour suspendre seulement son accès, décochez plutôt « Actif ».')) return;
  var liberer = occuperAdmin(document.querySelector('#contenu-admin .bouton-danger'), 'Suppression…');
  try {
    var reponse = await appelAdmin('adminSupprimerAgent', { ligne: a.ligne, cible: a.code });
    if (!reponse.ok) { alert(reponse.erreur); return; }
    adminAgents = reponse.agents;
    dessinerAdmin();
    afficherMessage(a.nom + ' a été supprimé.');
  } catch (erreur) {
    alert('Impossible de joindre le serveur. Vérifiez la connexion Internet.');
  } finally {
    liberer();
  }
}

/** Encadré du PIN provisoire : affiché une seule fois, à transmettre à l'agent. */
function htmlPinProvisoire() {
  if (!adminPinMontre) return '';
  var p = adminPinMontre;
  return '<div class="carte encart-pin" role="status">' +
    '<strong>PIN provisoire de ' + echapper(p.nom) + ' (' + echapper(p.code) + ')</strong>' +
    '<div class="pin-provisoire">' + echapper(p.pin) + '</div>' +
    '<p class="petit">Transmettez-le à l\'agent : il ne sera plus affiché. À sa première connexion, ' +
    'l\'application lui proposera de choisir son propre PIN.</p>' +
    '<div class="boutons"><button class="bouton" onclick="partagerPinProvisoire()">Partager</button>' +
    '<button class="bouton" onclick="adminPinMontre = null; dessinerAdmin()">C\'est transmis</button></div></div>';
}

function partagerPinProvisoire() {
  var p = adminPinMontre;
  partagerTexte(configuration().params.nomApplication + '\n' +
    'Adresse : ' + location.origin + location.pathname + '\n' +
    'Votre code : ' + p.code + '\nVotre PIN provisoire : ' + p.pin + '\n' +
    'À la première connexion, choisissez votre propre PIN.');
}
