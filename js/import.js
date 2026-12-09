/*
  =====================================================================
  CONSOLE D'ADMINISTRATION : IMPORT EN MASSE (rubrique « Import Excel »)
  =====================================================================
  Deux façons de donner le tableau, avec sa ligne de titres :
   - copier les cellules dans Excel et les coller dans la zone de texte ;
   - choisir un fichier .xlsx (ou .csv) : la bibliothèque de lecture d'Excel (SheetJS) n'est
     téléchargée qu'à ce moment-là, il faut donc Internet (comme pour tout import).
  Les titres sont reconnus sans tenir compte des accents ni des majuscules (« Région » = « region »).
  « Vérifier » : le serveur contrôle chaque ligne et annonce ce qu'il fera, sans rien écrire.
  « Importer » : tout ou rien (une ligne refusée = rien n'est écrit). Voir 10_Import.gs.
  =====================================================================
*/

var importType = 'QUESTIONS';    // ce qu'on importe
var importModele = null;         // { titres, champs, aide } envoyé par le serveur
var importLignes = null;         // lignes lues (objets { champ: valeur }) en attente d'import
var importColonnesIgnorees = [];

var TYPES_IMPORT = [['AGENTS', 'Agents'], ['ETABLISSEMENTS', 'Établissements'], ['TYPES_SERVICE', 'Types de service'],
  ['SERVICES', 'Services'], ['QUESTIONS', 'Questions'], ['CONTROLES', 'Contrôles'], ['ALERTES', 'Alertes'],
  ['INDICATEURS', 'Indicateurs'], ['FICHES', 'Fiches remplies sur papier']];

var ADRESSE_SHEETJS = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';

/** Écran de la rubrique Import. */
async function dessinerImport() {
  var zone = document.getElementById('contenu-admin');
  zone.innerHTML = htmlOngletsAdmin() + '<p class="petit">Chargement…</p>';
  importLignes = null;
  try {
    importModele = await appelAdmin('adminModeleImport', { type: importType });
  } catch (erreur) {
    importModele = { ok: false, erreur: 'Impossible de joindre le serveur. Vérifiez la connexion Internet.' };
  }
  if (!importModele.ok) { afficherErreurAdmin(importModele.erreur); return; }
  zone.innerHTML =
    htmlOngletsAdmin() +
    '<div class="carte">' +
    '  <h2>Import depuis Excel</h2>' +
    '  <label>Que voulez-vous importer ?<select id="import-type" onchange="importType = this.value; dessinerImport()">' +
    TYPES_IMPORT.map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === importType ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') +
    '  </select></label>' +
    '  <p class="petit">Colonnes reconnues (la première ligne du tableau doit porter ces titres ; les autres colonnes sont ignorées) :</p>' +
    '  <p class="colonnes-import">' + importModele.titres.map(function (t) { return '<span>' + echapper(t) + '</span>'; }).join(' ') + '</p>' +
    (importModele.aide ? '  <p class="petit">' + echapper(importModele.aide) + '</p>' : '') +
    (importType === 'FICHES' ? '' : '  <p class="petit">Une ligne dont le code existe déjà modifie cette ligne (seules les cases remplies changent ; une case vide garde la valeur actuelle) ; sinon elle est ajoutée.</p>') +
    '  <div class="actions-import">' +
    '    <button class="bouton bouton-clair" onclick="copierTitresImport()">Copier les titres</button>' +
    '    <button class="bouton bouton-clair" onclick="telechargerModeleImport()">Modèle Excel</button>' +
    '  </div>' +
    '  <label>Collez ici les cellules copiées dans Excel (avec la ligne de titres)' +
    '    <textarea id="import-colle" rows="6" placeholder="Code&#9;Nom&#9;…"></textarea></label>' +
    '  <label>ou choisissez un fichier Excel (.xlsx) ou CSV' +
    '    <input type="file" id="import-fichier" accept=".xlsx,.xls,.csv"></label>' +
    '  <p id="message-admin" class="message-erreur"></p>' +
    '  <button class="bouton bouton-principal" id="bouton-verifier-import" onclick="verifierImport()">Vérifier</button>' +
    '  <div id="resultat-import"></div>' +
    '</div>';
}

/** Copie la ligne de titres (séparés par des tabulations) : à coller dans la première ligne d'Excel. */
async function copierTitresImport() {
  try {
    await navigator.clipboard.writeText(importModele.titres.join('\t'));
    afficherMessage('Titres copiés : collez-les dans la ligne 1 d\'Excel');
  } catch (e) {
    document.getElementById('import-colle').value = importModele.titres.join('\t');
    afficherMessage('Copie impossible : les titres sont dans la zone de texte');
  }
}

/** Télécharge un classeur Excel vide avec la ligne de titres. */
async function telechargerModeleImport() {
  if (!(await chargerSheetJS())) return;
  var classeur = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(classeur, XLSX.utils.aoa_to_sheet([importModele.titres]), 'Import');
  XLSX.writeFile(classeur, 'modele_import_' + importType.toLowerCase() + '.xlsx');
}

/** Charge SheetJS une seule fois. Renvoie false (avec un message) si c'est impossible. */
function chargerSheetJS() {
  if (window.XLSX) return Promise.resolve(true);
  return new Promise(function (resoudre) {
    var script = document.createElement('script');
    script.src = ADRESSE_SHEETJS;
    script.onload = function () { resoudre(true); };
    script.onerror = function () {
      var zone = document.getElementById('message-admin');
      if (zone) zone.textContent = 'Lecture des fichiers Excel impossible (Internet ?). Utilisez le copier-coller.';
      resoudre(false);
    };
    document.head.appendChild(script);
  });
}

/**
 * Découpe un texte copié dans Excel : lignes séparées par des retours, cellules par des tabulations.
 * Excel met entre guillemets une cellule qui contient une tabulation, un retour ou un guillemet ("" = ").
 */
function lireTexteTabule(texte) {
  var lignes = [], ligne = [], cellule = '', guillemets = false;
  for (var i = 0; i < texte.length; i++) {
    var c = texte[i];
    if (guillemets) {
      if (c === '"' && texte[i + 1] === '"') { cellule += '"'; i++; }
      else if (c === '"') guillemets = false;
      else cellule += c;
    } else if (c === '"' && cellule === '') {
      guillemets = true;
    } else if (c === '\t') {
      ligne.push(cellule); cellule = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texte[i + 1] === '\n') i++;
      ligne.push(cellule); lignes.push(ligne); ligne = []; cellule = '';
    } else {
      cellule += c;
    }
  }
  if (cellule !== '' || ligne.length) { ligne.push(cellule); lignes.push(ligne); }
  return lignes;
}

/** Première feuille d'un fichier Excel ou CSV -> tableau de lignes (les dates deviennent « 2026-12-01 »). */
async function lireFichierExcel(fichier) {
  if (!(await chargerSheetJS())) return null;
  var donnees = await fichier.arrayBuffer();
  var classeur = XLSX.read(donnees, { type: 'array', cellDates: true });
  var feuille = classeur.Sheets[classeur.SheetNames[0]];
  return XLSX.utils.sheet_to_json(feuille, { header: 1, raw: true, defval: '' }).map(function (ligne) {
    return ligne.map(function (x) {
      if (x instanceof Date) return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2);
      return x;
    });
  });
}

/** Titre sans accents, majuscules, espaces ni ponctuation : « Sous-section » -> « soussection ». */
function titreNormalise(t) {
  return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Tableau (ligne de titres + lignes) -> objets { champ: valeur }, d'après le modèle du serveur.
 * Un titre est reconnu par le titre du Sheet ou par le nom du champ ; les lignes vides sont sautées.
 */
function lignesDepuisTableau(tableau) {
  var correspondance = {};
  importModele.titres.forEach(function (t, i) { correspondance[titreNormalise(t)] = importModele.champs[i]; });
  importModele.champs.forEach(function (c) { correspondance[titreNormalise(c)] = c; });
  var entetes = (tableau[0] || []).map(function (t) { return correspondance[titreNormalise(t)] || null; });
  importColonnesIgnorees = (tableau[0] || []).filter(function (t, i) { return String(t).trim() !== '' && !entetes[i]; });
  return tableau.slice(1).map(function (ligne) {
    var objet = {};
    entetes.forEach(function (champ, i) {
      if (champ) objet[champ] = typeof ligne[i] === 'string' ? ligne[i].trim() : (ligne[i] === undefined ? '' : ligne[i]);
    });
    return objet;
  }).filter(function (objet) {
    return Object.keys(objet).some(function (k) { return String(objet[k]).trim() !== ''; });
  });
}

/** Bouton « Vérifier » : lit le tableau, le serveur contrôle chaque ligne sans rien écrire. */
async function verifierImport() {
  var message = document.getElementById('message-admin');
  var bouton = document.getElementById('bouton-verifier-import');
  message.textContent = '';
  var fichier = document.getElementById('import-fichier').files[0];
  var colle = document.getElementById('import-colle').value;
  var tableau = fichier ? await lireFichierExcel(fichier) : lireTexteTabule(colle);
  if (!tableau) return;
  if (tableau.length < 2) { message.textContent = 'Il faut la ligne de titres et au moins une ligne.'; return; }
  var lignes = lignesDepuisTableau(tableau);
  if (Object.keys(lignes[0] || {}).length === 0) {
    message.textContent = 'Aucun titre reconnu dans la première ligne. Titres attendus : ' + importModele.titres.slice(0, 6).join(', ') + '…';
    return;
  }
  if (lignes.length === 0) { message.textContent = 'Aucune ligne remplie.'; return; }
  var liberer = occuperAdmin(bouton, 'Vérification…');
  try {
    var bilan = await appelAdmin('adminImporter', { type: importType, lignes: lignes, simulation: true });
    if (!bilan.ok) { message.textContent = bilan.erreur; return; }
    importLignes = lignes;
    document.getElementById('resultat-import').innerHTML = htmlBilanImport(bilan);
  } catch (erreur) {
    message.textContent = 'Impossible de joindre le serveur. Vérifiez la connexion Internet.';
  } finally {
    liberer();
  }
}

/** Bouton « Importer » : même envoi, pour de vrai. */
async function lancerImport() {
  var bouton = document.getElementById('bouton-importer');
  var liberer = occuperAdmin(bouton, 'Import en cours…');
  try {
    var bilan = await appelAdmin('adminImporter', { type: importType, lignes: importLignes, simulation: false });
    if (!bilan.ok) { document.getElementById('message-admin').textContent = bilan.erreur; return; }
    if (bilan.config) ecrireLocal('config', bilan.config);
    adminRef = {};   // les listes de la console seront relues
    importLignes = null;
    document.getElementById('resultat-import').innerHTML = htmlBilanImport(bilan);
    afficherMessage('Import terminé ✔');
  } catch (erreur) {
    document.getElementById('message-admin').textContent = 'Impossible de joindre le serveur. Le Journal du Sheet dira si l\'import a eu lieu.';
  } finally {
    liberer();   // après un import réussi, le bouton « Importer » a déjà disparu (bilan affiché à sa place)
  }
}

/** Bilan : une ligne par ligne du fichier, puis le bouton « Importer » s'il n'y a aucun refus. */
function htmlBilanImport(b) {
  var html = '<h3>' + (b.ecrit ? 'Import réalisé' : 'Vérification') + '</h3>' +
    '<p>' + b.ajouts + ' ajout' + (b.ajouts > 1 ? 's' : '') + ' · ' + b.modifications + ' modification' + (b.modifications > 1 ? 's' : '') +
    (b.refusees ? ' · <strong class="texte-erreur">' + b.refusees + ' ligne' + (b.refusees > 1 ? 's' : '') + ' refusée' + (b.refusees > 1 ? 's' : '') + '</strong>' : '') + '</p>';
  if (importColonnesIgnorees.length && !b.ecrit) html += '<p class="petit">Colonnes ignorées : ' + importColonnesIgnorees.map(echapper).join(', ') + '</p>';
  if (b.pins && b.pins.length) {
    html += '<div class="encart-pin"><strong>PIN provisoires des nouveaux agents</strong>' +
      '<p class="petit">À transmettre à chacun, en main propre. Ils ne seront plus affichés : notez-les maintenant.</p><ul>' +
      b.pins.map(function (p) { return '<li>' + echapper(p.code) + ' · ' + echapper(p.nom) + ' : <strong>' + echapper(p.pin) + '</strong></li>'; }).join('') + '</ul></div>';
  }
  html += '<ul class="bilan-import">' + b.resultats.map(function (r) {
    return '<li class="' + (r.erreur ? 'refusee' : '') + '"><span class="petit">Ligne ' + r.numero + '</span> ' +
      (r.erreur ? '✖ ' + echapper(r.erreur) : '✔ ' + echapper(r.action) + (r.code ? ' (' + echapper(r.code) + ')' : '')) +
      (r.avertissement ? '<br><span class="petit">⚠ ' + echapper(r.avertissement) + '</span>' : '') + '</li>';
  }).join('') + '</ul>';
  if (!b.ecrit && b.ajouts + b.modifications === 0 && !b.refusees) {
    html += '<p class="petit">Rien à importer : tout est déjà à jour.</p>';
  } else if (!b.ecrit) {
    html += b.refusees
      ? '<p class="petit">Rien ne sera importé tant qu\'une ligne est refusée : corrigez le tableau, puis « Vérifier » à nouveau.</p>'
      : '<button class="bouton bouton-principal" id="bouton-importer" onclick="lancerImport()">Importer (' + b.ajouts + ' ajout' + (b.ajouts > 1 ? 's' : '') +
        ', ' + b.modifications + ' modification' + (b.modifications > 1 ? 's' : '') + ')</button>';
  }
  return html;
}
