/*
  =====================================================================
  CALCUL DU TABLEAU DE BORD
  =====================================================================
  Tous les calculs se font sur le téléphone : le serveur envoie les
  fiches brutes (action « donneesTableau »), ce fichier les transforme
  en chiffres. Il n'a plus de copie côté serveur.

  Il ne fait QUE des calculs : il ne lit pas le Google Sheet et
  n'affiche rien. Il reçoit des fiches et renvoie des chiffres.

  ENTRÉE : calculerTableauDeBord({
    fiches:  [ fiche, ... ]            (format habituel : id, dateVisite, etabCode, reponses...)
    config:  { questions, types de service, etablissements, indicateurs, alertes }
    filtres: { jours: 30, type de service: '', etab: [] }   ('' ou [] = tous ; etab = liste de codes)
    aujourdhui: '2026-12-03',
    agents:  [ { code, nom, role, etablissements, typeService, service }, ... ]   agents (activité, alertes)
    contacts: { 'A001': '2026-12-03T08:00:00.000Z', ... } ou null
              (dernière synchronisation de chaque agent ; connue du serveur seulement)
  })

  SORTIE : un objet avec les rubriques du tableau de bord
    anomalies (le SUIVI DES DYSFONCTIONNEMENTS, rubrique principale),
    chiffresCles, alertes (visites / synchronisations), indicateurs,
    parEtablissement, equipements, agents

  QU'EST-CE QU'UNE ANOMALIE ?
    - une réponse différente de la « Réponse attendue » d'une question OUI/NON
      (ex. lecteur FAMOCO = NON) ;
    - ou une règle de l'onglet « Alertes » vérifiée (ex. H7 > 0).
    Si une règle existe pour la question, c'est ELLE qui décide (condition,
    niveau de gravité, message). Sinon la gravité est INFO (« à suivre »).

  DEUX SORTES DE SUIVI (colonne « Suivi » de l'onglet Alertes) :

  ETAT (par défaut) : problème DURABLE (ex. lecteur FAMOCO en panne).
    Pour chaque établissement et chaque question, on parcourt les visites
    de la plus ancienne à la plus récente :
    - première visite avec anomalie            -> l'anomalie s'OUVRE ;
    - visites suivantes avec la même anomalie  -> elle reste ouverte ;
    - première visite où tout est rentré dans l'ordre -> elle est RÉSOLUE.
    La correction du jour J efface donc le problème des jours précédents.

  EVENEMENT : fait du JOUR (ex. hospitalisations CMU sans entente préalable).
    Chaque visite qui le constate compte comme un INCIDENT daté. Un bon jour
    n'efface pas les mauvais jours précédents : on compte les incidents de
    la période.
    Un incident qui se répète devient un ÉTAT : « incident récurrent »,
    affiché en rouge avec les anomalies ouvertes (il garde sa gravité). Règle : au moins
    3 incidents sur les 5 DERNIÈRES fiches (voir tdbIncidentsRecurrents).

  Les INDICATEURS et les ALERTES sont décrits dans les onglets
  « Indicateurs » et « Alertes » du Google Sheet (voir le GUIDE).
  =====================================================================
*/

/* ---------------------------------------------------------------------
 *  SERVICES (onglet Services) : un type de service (URGENCES) peut être découpé,
 *  par établissement, en services (Urgence de médecine, Urgence de pédiatrie...).
 *  La fiche garde typeServiceCode = le type de service (ses questions) et ajoute serviceCode / Nom.
 *  Une fiche sans service = le type de service lui-même, comme avant.
 * --------------------------------------------------------------------- */

/** Clé du « poste » d'une fiche : 'URGENCES|URG_PED', ou 'ACCUEIL|ACCUEIL' sans service. */
function cleDuPoste(f) {
  return f.typeServiceCode + '|' + (f.serviceCode || f.typeServiceCode);
}

/** Nom affiché : « Urgences · Urgence de pédiatrie », ou « Accueil ». */
function libelleService(f) {
  return f.serviceNom ? f.typeServiceNom + ' · ' + f.serviceNom : f.typeServiceNom;
}

/** Filtre « type de service » des écrans : '' = tout ; 'URGENCES' = tout le type de service ; 'URGENCES|URG_PED' = ce service. */
function serviceCorrespond(f, filtre) {
  if (!filtre) return true;
  return filtre.indexOf('|') < 0 ? f.typeServiceCode === filtre : cleDuPoste(f) === filtre;
}

/**
 * Filtre « établissement » : une LISTE de codes, comme agent.etablissements.
 * [] = tous ; ['E001'] = un établissement ; ['E001', 'E002'] = les établissements de l'agent.
 */
function etabCorrespond(codeEtab, liste) {
  return !liste || liste.length === 0 || liste.indexOf(codeEtab) >= 0;
}

/**
 * Choix du filtre « établissement » (liste des fiches et tableau de bord).
 * La valeur d'une option est la liste écrite « E001;E002 » ('' = tous) : relue par listeDEtabs.
 */
function htmlOptionsEtab(config, liste, miens) {
  var choisie = (liste || []).join(';');
  var option = function (valeur, nom) {
    return '<option value="' + echapper(valeur) + '"' + (valeur === choisie ? ' selected' : '') + '>' + echapper(nom) + '</option>';
  };
  var html = option('', 'Tous les établissements');
  // « Mes établissements » : ceux de l'utilisateur (miens), proposés même quand un autre choix est affiché
  // (la liste est redessinée à chaque changement : sans cela, l'option disparaîtrait après « Tous »)
  var mes = (miens || []).filter(function (c) { return trouver(config.etablissements, 'code', c); });
  if (mes.length > 1) html += option(mes.join(';'), 'Mes établissements (' + mes.length + ')');
  else if (liste && liste.length > 1) html += option(choisie, 'Mes établissements (' + liste.length + ')');
  config.etablissements.slice().sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); })
    .forEach(function (e) { html += option(e.code, e.nom); });
  return html;
}

/** Valeur d'une option du filtre établissement -> liste de codes ('' -> []). */
function listeDEtabs(valeur) {
  return valeur ? valeur.split(';') : [];
}

/**
 * L'agent fait-il partie des filtres ? (activité des agents, alerte « non synchronisé »)
 * - Établissement : au moins un de ses établissements dans la liste filtrée.
 * - Type de service : son type de service par défaut ; avec un service filtré, son service aussi.
 * Un ancien serveur n'envoie pas ces informations (undefined) : l'agent est alors gardé.
 */
function agentCorrespond(a, filtres) {
  if (filtres.etab && filtres.etab.length && a.etablissements &&
      !a.etablissements.some(function (c) { return filtres.etab.indexOf(c) >= 0; })) return false;
  if (filtres.typeService && a.typeService !== undefined) {
    var cle = filtres.typeService.indexOf('|') < 0 ? a.typeService : a.typeService + '|' + (a.service || '');
    if (cle !== filtres.typeService) return false;
  }
  return true;
}

/**
 * Avec un filtre type de service : seulement les établissements qui proposent ce type de service
 * (colonne Types de service de l'onglet Etablissements, vide = tous) et, pour un service, qui l'ont.
 */
function etablissementsDuService(config, etablissements, filtre) {
  if (!filtre) return etablissements;
  var morceaux = filtre.split('|');
  return etablissements.filter(function (e) {
    if (e.typesService && e.typesService.length && e.typesService.indexOf(morceaux[0]) < 0) return false;
    if (morceaux[1]) {
      return (config.services || []).some(function (s) { return s.etab === e.code && s.typeService === morceaux[0] && s.code === morceaux[1]; });
    }
    return true;
  });
}

/** Nom affiché du filtre type de service : « Urgences », « Urgences · Urgence de pédiatrie » ; '' sans filtre. */
function nomDuFiltreService(config, filtre) {
  if (!filtre) return '';
  var morceaux = filtre.split('|');
  var s = (config.typesService || []).filter(function (x) { return x.code === morceaux[0]; })[0];
  var nom = s ? s.nom : morceaux[0];
  if (!morceaux[1]) return nom;
  var service = (config.services || []).filter(function (x) { return x.typeService === morceaux[0] && x.code === morceaux[1]; })[0];
  return nom + ' · ' + (service ? service.nom : morceaux[1]);
}

/* ---------------------------------------------------------------------
 *  CONTRÔLES DE COHÉRENCE (onglet Controles du Sheet, lu par le serveur)
 *  Ex. « U5 <= U4 » : les assurés CMU reçus ne peuvent pas dépasser les patients reçus.
 *  Utilisés à la validation d'une fiche (formulaire.js), dans la liste des fiches et au tableau de bord
 *  (une fiche incohérente n'est pas comptée).
 * --------------------------------------------------------------------- */

/** Valeur chiffrée d'une réponse : NOMBRE, ou OUI_NON_NOMBRE (NON = 0). null = pas (encore) de nombre. */
function valeurNumerique(q, r) {
  if (!q || !r) return null;
  var vide = function (x) { return x === '' || x === undefined || x === null; };
  if (q.type === 'NOMBRE') return vide(r.valeur) ? null : Number(r.valeur);
  if (q.type === 'OUI_NON_NOMBRE') {
    if (r.valeur === 'NON') return 0;
    if (r.valeur === 'OUI' && !vide(r.nombre)) return Number(r.nombre);
  }
  return null;
}

var OPERATEURS_CONTROLE = { '<=': 'inférieur ou égal à', '<': 'inférieur à', '>=': 'supérieur ou égal à', '>': 'supérieur à', '=': 'égal à' };

/**
 * Contrôles non respectés par une fiche : [ { ids: ['U5', 'U4'], message, niveau } ]
 * (niveau BLOQUANT : la fiche ne peut pas être validée ; AVERTISSEMENT : elle peut l'être, après confirmation).
 * Un contrôle dont une réponse manque (pas encore saisie, question cachée) n'est pas vérifié.
 */
function incoherencesDeLaFiche(fiche, config) {
  var parId = {};
  config.questions.forEach(function (q) { parId[q.id] = q; });
  var resultat = [];
  (config.controles || []).forEach(function (c) {
    var ids = c.gauche.concat(c.droite);
    if (!ids.every(function (id) { return parId[id] && parId[id].typeService === fiche.typeServiceCode; })) return;
    var somme = function (liste) {
      var total = 0;
      for (var i = 0; i < liste.length; i++) {
        var v = valeurNumerique(parId[liste[i]], (fiche.reponses || {})[liste[i]]);
        if (v === null || isNaN(v)) return null;
        total += v;
      }
      return total;
    };
    var gauche = somme(c.gauche);
    var droite = c.nombre !== null ? c.nombre : somme(c.droite);
    if (gauche === null || droite === null) return;
    var respecte = { '<=': gauche <= droite, '<': gauche < droite, '>=': gauche >= droite, '>': gauche > droite, '=': gauche === droite }[c.operateur];
    if (respecte) return;
    resultat.push({ ids: ids, message: c.message || messageDuControle(c, parId, gauche, droite),
                    niveau: c.niveau === 'AVERTISSEMENT' ? 'AVERTISSEMENT' : 'BLOQUANT' });
  });
  return resultat;
}

/** Fiches signalées ({ fiche, messages }) de la période, les plus récentes d'abord. */
function dansLaPeriode(liste, debut, fin) {
  return liste.filter(function (x) { return x.fiche.dateVisite >= debut && x.fiche.dateVisite <= fin; })
    .sort(function (a, b) { return a.fiche.dateVisite < b.fiche.dateVisite ? 1 : -1; });
}

/** Message automatique : « « Assurés CMU reçus » (25) doit être inférieur ou égal à « Patients reçus » (20). » */
function messageDuControle(c, parId, gauche, droite) {
  var noms = function (ids) {
    return ids.map(function (id) {
      var libelle = parId[id].libelle;
      return '« ' + (libelle.length > 60 ? libelle.substring(0, 57) + '…' : libelle) + ' »';
    }).join(' + ');
  };
  return noms(c.gauche) + ' (' + gauche + ') doit être ' + OPERATEURS_CONTROLE[c.operateur] + ' ' +
    (c.nombre !== null ? c.nombre : noms(c.droite) + ' (' + droite + ')') + '.';
}

/** Choix du filtre « type de service » : chaque type de service, puis ses services (« — Urgence de pédiatrie »). */
function choixDuFiltreService(config) {
  var choix = [];
  config.typesService.forEach(function (s) {
    choix.push({ valeur: s.code, nom: s.nom });
    var vus = {};
    (config.services || []).forEach(function (x) {
      if (x.typeService !== s.code || vus[x.code]) return;
      vus[x.code] = true;
      choix.push({ valeur: s.code + '|' + x.code, nom: '— ' + x.nom });
    });
  });
  return choix;
}

function calculerTableauDeBord(donnees) {
  var config = donnees.config;
  var filtres = donnees.filtres || {};
  var aujourdhui = donnees.aujourdhui;
  var jours = Number(filtres.jours) || 30;
  var debut = tdbDateMoinsJours(aujourdhui, jours - 1);

  // Accès rapide aux questions par leur ID
  var questionsParId = {};
  config.questions.forEach(function (q) { questionsParId[q.id] = q; });

  // Établissements concernés par le filtre
  // (avec un filtre type de service : seulement ceux qui proposent ce type de service ; voir etablissementsDuService)
  var etablissements = etablissementsDuService(config, config.etablissements.filter(function (e) {
    return etabCorrespond(e.code, filtres.etab);
  }), filtres.typeService);

  // Fiches validées du bon lieu / type de service (ou service), toutes dates : sert à l'ÉTAT ACTUEL
  // (anomalies, équipements, alerte « non visité » : avec un filtre type de service, c'est CE type de service qui doit être visité)
  var fichesLieu = donnees.fiches.filter(function (f) {
    return f.statut === 'VALIDEE' && etabCorrespond(f.etabCode, filtres.etab) && serviceCorrespond(f, filtres.typeService);
  });

  // Fiches aux chiffres incohérents (contrôle BLOQUANT non respecté) : écartées de TOUS les calculs, listées à part.
  // Fiches « à vérifier » (contrôle AVERTISSEMENT) : comptées, mais listées pour être vérifiées.
  var fichesIncoherentes = [], fichesAVerifier = [];
  fichesLieu = fichesLieu.filter(function (f) {
    var incoherences = incoherencesDeLaFiche(f, config);
    if (incoherences.length === 0) return true;
    var bloquant = incoherences.some(function (x) { return x.niveau === 'BLOQUANT'; });
    (bloquant ? fichesIncoherentes : fichesAVerifier).push({ fiche: f, messages: incoherences.map(function (x) { return x.message; }) });
    return !bloquant;
  });

  // Agents concernés par les filtres (activité, alerte « non synchronisé ») : voir agentCorrespond
  var agentsFiltres = (donnees.agents || []).filter(function (a) { return agentCorrespond(a, filtres); });

  // ... et en plus dans la période : sert aux STATISTIQUES
  var fichesPeriode = fichesLieu.filter(function (f) {
    return f.dateVisite >= debut && f.dateVisite <= aujourdhui;
  });

  // Dernière fiche de chaque établissement pour chaque type de service : derniere['E001|ACCUEIL'] = fiche
  var derniere = {};
  fichesLieu.slice().sort(tdbPlusRecenteDabord).forEach(function (f) {
    var cle = f.etabCode + '|' + f.typeServiceCode;   // par type de service : l'équipement est celui du type de service
    if (!derniere[cle]) derniere[cle] = f;
  });

  var indicateurs = (config.indicateurs || []);
  var reglesParQuestion = tdbReglesParQuestion(config.alertes || []);
  var resultat = {
    periode: { debut: debut, fin: aujourdhui, jours: jours },
    nbFichesAnalysees: fichesPeriode.length,
    // Fiches incohérentes de la période (les plus récentes d'abord)
    incoherentes: dansLaPeriode(fichesIncoherentes, debut, aujourdhui),
    aVerifier: dansLaPeriode(fichesAVerifier, debut, aujourdhui)
  };

  resultat.anomalies = tdbAnomalies(fichesLieu, config.questions, reglesParQuestion, aujourdhui, debut);
  resultat.anomalies.incidents = tdbIncidents(fichesLieu, config.questions, reglesParQuestion, aujourdhui, debut);
  // Incidents récurrents : des états, affichés en rouge avec les anomalies ouvertes
  resultat.anomalies.recurrents = tdbIncidentsRecurrents(fichesLieu, config.questions, reglesParQuestion, aujourdhui, config.params);
  var estRecurrent = {};
  // Clé par service (poste) : une récurrence en médecine ne marque pas l'incident de pédiatrie
  resultat.anomalies.recurrents.forEach(function (r) { estRecurrent[r.etabCode + '|' + r.poste + '|' + r.questionId] = true; });
  resultat.anomalies.resume.incidents = 0;
  resultat.anomalies.resume.recurrents = resultat.anomalies.recurrents.length;
  resultat.anomalies.incidents.forEach(function (g) {
    resultat.anomalies.resume.incidents += g.nbIncidents;
    g.recurrent = !!estRecurrent[g.etabCode + '|' + g.poste + '|' + g.questionId];
  });
  resultat.chiffresCles = tdbChiffresCles(fichesPeriode, etablissements, questionsParId);
  resultat.alertes = tdbAlertes(config.alertes || [], etablissements, fichesLieu,
                                aujourdhui, agentsFiltres, donnees.contacts, filtres, nomDuFiltreService(config, filtres.typeService));
  var codePec = String((config.params || {}).indicateurPec || 'PEC').toUpperCase();
  resultat.indicateurs = tdbIndicateurs(indicateurs, fichesPeriode, questionsParId, codePec);
  resultat.parEtablissement = tdbParEtablissement(indicateurs.filter(function (i) { return i.id !== codePec; }), fichesPeriode, etablissements, questionsParId);
  resultat.parEtablissement.forEach(function (e) {
    // Comme l'onglet du suivi : anomalies ouvertes + incidents récurrents
    e.anomaliesOuvertes = resultat.anomalies.ouvertes.concat(resultat.anomalies.recurrents)
      .filter(function (a) { return a.etabCode === e.code; }).length;
  });
  resultat.equipements = tdbEquipements(indicateurs, etablissements, derniere, questionsParId);
  resultat.agents = tdbActiviteAgents(fichesPeriode, fichesLieu, agentsFiltres, donnees.contacts, aujourdhui);
  resultat.pec = tdbPriseEnCharge(donnees, config, filtres, fichesPeriode, etablissements, questionsParId, debut, aujourdhui,
    fichesLieu, resultat.anomalies.ouvertes.concat(resultat.anomalies.recurrents,
      // incidents de la période (règles EVENEMENT, ex. sorties sans entente préalable)
      resultat.anomalies.incidents.filter(function (g) { return g.nbIncidents > 0 && !g.recurrent; })));
  return resultat;
}


/* ---------------------------------------------------------------------
 *  6. PRISE EN CHARGE EFFECTIVE DES ASSURÉS CMU (finalité de l'application)
 *     taux = bénéficiaires d'une prestation CMU / assurés CMU reçus, en %
 *     (indicateur de l'onglet Indicateurs dont le code est le paramètre INDICATEUR_PEC)
 *     Situation : ≥ cible = atteinte ; ≥ cible − tolérance = zone de tolérance ; sinon zone rouge.
 *     Rang (1 = meilleur) : établissements comparés dans TOUT le réseau (fiches hors du périmètre
 *     résumées par le serveur : donnees.reseau) ; services comparés entre ceux affichés.
 * --------------------------------------------------------------------- */
function situationPec(valeur, cible, tolerance) {
  if (valeur === null || valeur === undefined) return null;
  if (valeur >= cible) return 'ATTEINTE';
  return valeur >= cible - tolerance ? 'TOLERANCE' : 'ROUGE';
}

/** Rang de chaque valeur (1 = la plus haute ; ex aequo = même rang). */
function tdbRangs(lignes) {
  lignes.forEach(function (l) {
    l.rang = 1 + lignes.filter(function (x) { return x.valeur > l.valeur; }).length;
    l.total = lignes.length;
  });
  return lignes.sort(function (a, b) { return a.rang - b.rang || comparerTextes(a.nom, b.nom); });
}

function comparerTextes(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'fr', { sensitivity: 'base' });
}

function tdbPriseEnCharge(donnees, config, filtres, fichesPeriode, etablissements, questionsParId, debut, aujourdhui, fichesLieu, anomaliesOuvertes) {
  var params = config.params || {};
  var code = String(params.indicateurPec || 'PEC').toUpperCase();
  var ind = (config.indicateurs || []).filter(function (i) { return i.id === code && i.type === 'RATIO'; })[0];
  if (!ind) return null;
  var cible = params.ciblePec === undefined ? 80 : Number(params.ciblePec);
  var tolerance = params.tolerancePec === undefined ? 10 : Number(params.tolerancePec);
  var taux = function (num, den) { return den > 0 ? Math.round(1000 * num / den) / 10 : null; };
  var completer = function (l) {
    l.valeur = taux(l.num, l.den);
    l.ecart = l.valeur === null ? null : Math.round(10 * (l.valeur - cible)) / 10;
    l.situation = situationPec(l.valeur, cible, tolerance);
    return l;
  };
  var sommes = function (f) {   // [bénéficiaires, assurés] d'une fiche, ou null
    var n = tdbSomme([f], ind.numerateur, questionsParId), d = tdbSomme([f], ind.denominateur, questionsParId);
    return (n.nb && d.nb && d.somme > 0) ? [n.somme, d.somme] : null;
  };

  // Global (filtres appliqués)
  var global = { num: 0, den: 0, nbFiches: 0 };
  // Par service affiché : établissement + poste
  var services = {};
  var matrice = {};   // matrice['URGENCES|URG_PED'] = { nom, cases: { E001: { num, den } }, num, den }
  fichesPeriode.forEach(function (f) {
    var s = sommes(f);
    if (!s) return;
    global.num += s[0]; global.den += s[1]; global.nbFiches++;
    var cle = f.etabCode + '|' + cleDuPoste(f);
    if (!services[cle]) services[cle] = { cle: cle, etabCode: f.etabCode, etabNom: f.etabNom, nom: libelleService(f), num: 0, den: 0 };
    services[cle].num += s[0]; services[cle].den += s[1];
    // Vue services : une ligne par service (même code dans tous les établissements), une colonne par établissement
    var poste = cleDuPoste(f);
    if (!matrice[poste]) matrice[poste] = { cle: poste, typeServiceNom: f.typeServiceNom, nom: f.serviceNom || f.typeServiceNom, cases: {}, num: 0, den: 0 };
    var m = matrice[poste];
    if (!m.cases[f.etabCode]) m.cases[f.etabCode] = { num: 0, den: 0 };
    m.cases[f.etabCode].num += s[0]; m.cases[f.etabCode].den += s[1];
    m.num += s[0]; m.den += s[1];
  });

  // Réseau : toutes les fiches reçues (tous établissements) + les résumés des fiches hors périmètre,
  // même période et même type de service / service, sans le filtre établissement
  var parEtab = {};
  var ajouter = function (etab, num, den) {
    if (!parEtab[etab]) parEtab[etab] = { code: etab, num: 0, den: 0 };
    parEtab[etab].num += num; parEtab[etab].den += den;
  };
  donnees.fiches.forEach(function (f) {
    if (f.statut !== 'VALIDEE' || f.dateVisite < debut || f.dateVisite > aujourdhui || !serviceCorrespond(f, filtres.typeService)) return;
    if (incoherencesDeLaFiche(f, config).some(function (x) { return x.niveau === 'BLOQUANT'; })) return;
    var s = sommes(f);
    if (s) ajouter(f.etabCode, s[0], s[1]);
  });
  (donnees.reseau || []).forEach(function (r) {   // [etab, 'URGENCES|URG_PED', date, bénéficiaires, assurés]
    var morceaux = String(r[1]).split('|');
    if (r[2] < debut || r[2] > aujourdhui || !serviceCorrespond({ typeServiceCode: morceaux[0], serviceCode: morceaux[1] || '' }, filtres.typeService)) return;
    ajouter(r[0], Number(r[3]) || 0, Number(r[4]) || 0);
  });
  var reseau = { num: 0, den: 0 };
  var classes = Object.keys(parEtab).map(function (c) {
    reseau.num += parEtab[c].num; reseau.den += parEtab[c].den;
    var e = completer(parEtab[c]);
    var connu = config.etablissements.filter(function (x) { return x.code === c; })[0];
    e.nom = connu ? connu.nom : c;
    return e;
  });
  tdbRangs(classes);
  var rangDe = {};
  classes.forEach(function (e) { rangDe[e.code] = e; });

  // Évolution semaine par semaine (7 jours glissants jusqu'à aujourd'hui), au plus 12 semaines : progresse-t-on ?
  var semaines = [];
  var nbSemaines = Math.min(12, Math.ceil((tdbJoursEntre(debut, aujourdhui) + 1) / 7));
  for (var i = nbSemaines - 1; i >= 0; i--) {
    var fin = tdbDateMoinsJours(aujourdhui, 7 * i), dbt = tdbDateMoinsJours(fin, 6);
    if (dbt < debut && i > 0) continue;   // semaine incomplète en début de période : on ne l'affiche pas (trompeuse)
    var sem = { debut: dbt < debut ? debut : dbt, fin: fin, num: 0, den: 0 };
    fichesPeriode.forEach(function (f) {
      if (f.dateVisite < sem.debut || f.dateVisite > sem.fin) return;
      var s = sommes(f);
      if (s) { sem.num += s[0]; sem.den += s[1]; }
    });
    semaines.push(completer(sem));
  }

  // Services en zone rouge : leurs anomalies ouvertes (causes probables) et la date de leur dernière visite.
  // « À revisiter en priorité » : dernière visite plus ancienne que REVISITE_ROUGE_JOURS (7 par défaut).
  var delaiRevisite = params.revisiteRougeJours === undefined ? 7 : Number(params.revisiteRougeJours);
  var derniereVisite = {};
  fichesLieu.forEach(function (f) {
    var cle = f.etabCode + '|' + cleDuPoste(f);
    if (!derniereVisite[cle] || f.dateVisite > derniereVisite[cle]) derniereVisite[cle] = f.dateVisite;
  });
  var listeServices = tdbRangs(Object.keys(services).map(function (c) { return completer(services[c]); }));
  listeServices.forEach(function (s) {
    s.derniereVisite = derniereVisite[s.cle] || '';
    s.joursDepuisVisite = s.derniereVisite ? tdbJoursEntre(s.derniereVisite, aujourdhui) : null;
    if (s.situation !== 'ROUGE') return;
    s.causes = anomaliesOuvertes.filter(function (a) { return a.etabCode + '|' + a.poste === s.cle; })
      .map(function (a) { return { niveau: a.niveau, message: (a.message || a.libelle) + (a.nbIncidents ? ' (' + a.nbIncidents + ' fois)' : '') }; });
  });
  var aRevisiter = listeServices.filter(function (s) { return s.situation === 'ROUGE' && s.joursDepuisVisite !== null && s.joursDepuisVisite > delaiRevisite; })
    .sort(function (a, b) { return b.joursDepuisVisite - a.joursDepuisVisite; });

  return {
    code: ind.id, libelle: ind.libelle, cible: cible, tolerance: tolerance,
    semaines: semaines, aRevisiter: aRevisiter, delaiRevisite: delaiRevisite,
    // Vue services × établissements : colonnes = établissements affichés ayant des données ; lignes = services
    vueServices: {
      colonnes: etablissements.filter(function (e) { return Object.keys(matrice).some(function (k) { return matrice[k].cases[e.code]; }); })
        .map(function (e) { return { code: e.code, nom: e.nom }; }),
      lignes: Object.keys(matrice).map(function (k) {
        var m = completer(matrice[k]);
        Object.keys(m.cases).forEach(function (c) { completer(m.cases[c]); });
        return m;
      }).sort(function (a, b) { return comparerTextes(a.typeServiceNom, b.typeServiceNom) || comparerTextes(a.nom, b.nom); })
    },
    global: completer(global),
    reseau: completer(reseau),
    nbEtablissementsClasses: classes.length,
    // Établissements affichés (filtre), avec leur rang dans le réseau
    etablissements: etablissements.map(function (e) {
      var r = rangDe[e.code];
      return r ? { code: e.code, nom: e.nom, valeur: r.valeur, ecart: r.ecart, situation: r.situation, rang: r.rang, total: r.total, num: r.num, den: r.den }
               : { code: e.code, nom: e.nom, valeur: null, ecart: null, situation: null, rang: null, total: classes.length };
    }).sort(function (a, b) { return (a.rang || 9999) - (b.rang || 9999) || comparerTextes(a.nom, b.nom); }),
    // Services affichés, classés entre eux
    services: listeServices
  };
}


/* ---------------------------------------------------------------------
 *  0. SUIVI DES ANOMALIES (rubrique principale)
 *  Renvoie :
 *   ouvertes : anomalies toujours présentes à la dernière visite (quelle que soit la période)
 *   resolues : anomalies résolues PENDANT la période choisie
 *   resume   : { ouvertes, critiques, nouvelles, resolues, delaiMoyenResolution }
 *  Une anomalie = { etabCode, etabNom, typeServiceCode, typeServiceNom, questionId, libelle, niveau, message,
 *                   statut ('OUVERTE' / 'RESOLUE'), debut, derniereConstatation, fin,
 *                   nbConstats, valeur, agent, resoluPar, jours }
 * --------------------------------------------------------------------- */
function tdbAnomalies(fiches, questions, reglesParQuestion, aujourdhui, debutPeriode) {
  // Questions suivies comme ÉTAT : « Réponse attendue » ou règle d'alerte, sauf les règles de type EVENEMENT
  var suivies = questions.filter(function (q) {
    var regle = reglesParQuestion[q.id];
    if (regle && regle.suivi === 'EVENEMENT') return false;   // traitée par tdbIncidents
    return regle || (q.reponseAttendue && (q.type === 'OUI_NON' || q.type === 'OUI_NON_NOMBRE'));
  });

  // Les visites de la plus ancienne à la plus récente
  var chronologie = fiches.slice().sort(function (a, b) { return -tdbPlusRecenteDabord(a, b); });

  var toutes = [];      // toutes les anomalies (ouvertes et résolues)
  var enCours = {};     // enCours['E001|Q7'] = anomalie actuellement ouverte

  chronologie.forEach(function (f) {
    suivies.forEach(function (q) {
      if (q.typeService !== f.typeServiceCode) return;
      var constat = tdbConstat(f, q, reglesParQuestion[q.id]);
      if (constat === null) return;                 // question non répondue lors de cette visite

      var cle = f.etabCode + '|' + cleDuPoste(f) + '|' + q.id;   // chaque service a ses anomalies
      var anomalie = enCours[cle];
      if (constat.anomalie) {
        if (!anomalie) {                            // nouvelle anomalie
          anomalie = {
            etabCode: f.etabCode, etabNom: f.etabNom, typeServiceCode: f.typeServiceCode, typeServiceNom: libelleService(f),
            poste: cleDuPoste(f),   // le service (rubrique prise en charge : causes d'un service en zone rouge)
            questionId: q.id, libelle: q.libelle, statut: 'OUVERTE', debut: f.dateVisite, fin: '', nbConstats: 0
          };
          enCours[cle] = anomalie;
          toutes.push(anomalie);
        }
        anomalie.nbConstats++;                      // constatée une fois de plus
        anomalie.derniereConstatation = f.dateVisite;
        anomalie.valeur = constat.texte;
        anomalie.agent = f.agentNom;
        anomalie.niveau = constat.niveau;
        anomalie.message = constat.message;
      } else if (anomalie) {                        // tout est rentré dans l'ordre : résolue
        anomalie.statut = 'RESOLUE';
        anomalie.fin = f.dateVisite;
        anomalie.resoluPar = f.agentNom;
        delete enCours[cle];
      }
    });
  });

  toutes.forEach(function (a) { a.jours = tdbJoursEntre(a.debut, a.fin || aujourdhui); });

  var rang = { CRITIQUE: 1, IMPORTANT: 2, INFO: 3 };
  var ouvertes = toutes.filter(function (a) { return a.statut === 'OUVERTE'; })
    .sort(function (a, b) { return (rang[a.niveau] || 9) - (rang[b.niveau] || 9) || (a.debut < b.debut ? -1 : 1); });
  var resolues = toutes.filter(function (a) { return a.statut === 'RESOLUE' && a.fin >= debutPeriode; })
    .sort(function (a, b) { return a.fin < b.fin ? 1 : -1; });

  var delais = resolues.map(function (a) { return a.jours; });
  return {
    ouvertes: ouvertes,
    resolues: resolues,
    resume: {
      ouvertes: ouvertes.length,
      critiques: ouvertes.filter(function (a) { return a.niveau === 'CRITIQUE'; }).length,
      nouvelles: toutes.filter(function (a) { return a.debut >= debutPeriode; }).length,
      resolues: resolues.length,
      delaiMoyenResolution: tdbMoyenne(delais)
    }
  };
}

/**
 * INCIDENTS (règles de suivi EVENEMENT) sur la période.
 * Un groupe par établissement et par question :
 *  { etabCode, etabNom, typeServiceNom, questionId, libelle, niveau, message,
 *    nbIncidents, nbVisites, total (somme des nombres, ex. patients concernés),
 *    premier, dernier, dates: [...],
 *    suite: [{ date, incident: true/false, ficheId }, ...]  (chaque fiche de la période, dans l'ordre),
 *    recurrent (true si c'est en ce moment un incident récurrent, voir tdbIncidentsRecurrents) }
 */
function tdbIncidents(fiches, questions, reglesParQuestion, aujourdhui, debutPeriode) {
  var evenements = questions.filter(function (q) {
    return reglesParQuestion[q.id] && reglesParQuestion[q.id].suivi === 'EVENEMENT';
  });
  var groupes = {};
  var liste = [];

  fiches.forEach(function (f) {
    if (f.dateVisite < debutPeriode || f.dateVisite > aujourdhui) return;   // seulement la période
    evenements.forEach(function (q) {
      if (q.typeService !== f.typeServiceCode) return;
      var constat = tdbConstat(f, q, reglesParQuestion[q.id]);
      if (constat === null) return;
      var cle = f.etabCode + '|' + cleDuPoste(f) + '|' + q.id;
      var g = groupes[cle];
      if (!g) {
        g = { etabCode: f.etabCode, etabNom: f.etabNom, typeServiceNom: libelleService(f), poste: cleDuPoste(f), questionId: q.id, libelle: q.libelle,
              niveau: constat.niveau, message: constat.message, nbIncidents: 0, nbVisites: 0, total: 0,
              premier: '', dernier: '', dates: [], suite: [] };
        groupes[cle] = g;
        liste.push(g);
      }
      g.nbVisites++;                                      // fiches où la question a été posée
      g.suite.push({ date: f.dateVisite, incident: constat.anomalie, ficheId: f.id });
      if (!constat.anomalie) return;
      g.nbIncidents++;                                    // visites où le problème a été constaté
      var nombre = tdbNombre(f, q);
      if (nombre !== null) g.total += nombre;
      g.dates.push(f.dateVisite);
      if (!g.premier || f.dateVisite < g.premier) g.premier = f.dateVisite;
      if (f.dateVisite > g.dernier) g.dernier = f.dateVisite;
    });
  });

  var rang = { CRITIQUE: 1, IMPORTANT: 2, INFO: 3 };
  return liste
    .filter(function (g) { return g.nbIncidents > 0; })
    .map(function (g) {
      g.dates.sort();
      g.suite.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
      g.recurrent = false;   // mis à jour par calculerTableauDeBord avec tdbIncidentsRecurrents
      return g;
    })
    .sort(function (a, b) { return (rang[a.niveau] || 9) - (rang[b.niveau] || 9) || b.nbIncidents - a.nbIncidents; });
}

/**
 * INCIDENTS RÉCURRENTS : un incident qui se répète devient un ÉTAT (situation critique, affichée en rouge).
 * Il garde sa gravité (IMPORTANT reste IMPORTANT) : c'est la marque RÉCURRENT qui alerte.
 * Règle « 3 sur les 5 dernières » : parmi les 5 DERNIÈRES fiches (toutes dates, pas seulement
 * la période affichée) où la question a été posée, au moins 3 ont un incident.
 *  - pas « 3 de suite » : un problème qui revient un jour sur deux ne serait jamais signalé,
 *    et un seul bon jour effacerait tout ;
 *  - pas « 3 sur la période » : le résultat changerait avec le filtre (30 jours, 12 mois...)
 *    et ne se refermerait jamais.
 * L'état se referme de lui-même quand il y a moins de 3 incidents sur les 5 dernières fiches.
 * Les deux chiffres se règlent dans l'onglet Paramètres du Google Sheet (RECURRENCE_FENETRE,
 * RECURRENCE_SEUIL) ; 5 et 3 servent si l'onglet ne les donne pas.
 * Renvoie une liste au format des anomalies ouvertes (avec type: 'INCIDENT').
 */
var INCIDENTS_FENETRE = 5;   // par défaut : nombre de dernières fiches regardées
var INCIDENTS_SEUIL = 3;     // par défaut : nombre d'incidents qui rend l'incident récurrent

function tdbIncidentsRecurrents(fiches, questions, reglesParQuestion, aujourdhui, params) {
  var fenetre = Math.max(1, Math.round(Number(params && params.recurrenceFenetre) || INCIDENTS_FENETRE));
  var seuil = Math.min(fenetre, Math.max(1, Math.round(Number(params && params.recurrenceSeuil) || INCIDENTS_SEUIL)));
  var evenements = questions.filter(function (q) {
    return reglesParQuestion[q.id] && reglesParQuestion[q.id].suivi === 'EVENEMENT';
  });
  var historiques = {};   // historiques['E001|H7'] = { fiche, q, constats: [{ date, incident, ficheId, message }] }
  fiches.forEach(function (f) {
    if (f.dateVisite > aujourdhui) return;
    evenements.forEach(function (q) {
      if (q.typeService !== f.typeServiceCode) return;
      var constat = tdbConstat(f, q, reglesParQuestion[q.id]);
      if (constat === null) return;
      var cle = f.etabCode + '|' + cleDuPoste(f) + '|' + q.id;
      if (!historiques[cle]) historiques[cle] = { fiche: f, q: q, constats: [] };
      historiques[cle].constats.push({ date: f.dateVisite, incident: constat.anomalie, ficheId: f.id, message: constat.message, niveau: constat.niveau });
    });
  });

  var liste = [];
  Object.keys(historiques).forEach(function (cle) {
    var h = historiques[cle];
    var dernieres = h.constats.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; })
      .slice(-fenetre);
    var incidents = dernieres.filter(function (c) { return c.incident; });
    if (incidents.length < seuil) return;
    var dernier = incidents[incidents.length - 1];
    liste.push({
      type: 'INCIDENT', etabCode: h.fiche.etabCode, etabNom: h.fiche.etabNom,
      typeServiceCode: h.fiche.typeServiceCode, typeServiceNom: libelleService(h.fiche), poste: cleDuPoste(h.fiche), questionId: h.q.id, libelle: h.q.libelle,
      niveau: dernier.niveau, message: dernier.message, statut: 'OUVERTE',
      debut: incidents[0].date, derniereConstatation: dernier.date, ficheId: dernier.ficheId,
      nbConstats: incidents.length, fenetre: dernieres,
      jours: tdbJoursEntre(incidents[0].date, aujourdhui)
    });
  });
  return liste.sort(function (a, b) { return a.debut < b.debut ? -1 : 1; });
}

/**
 * Constat d'UNE question lors d'UNE visite.
 * Renvoie null si la question n'a pas été répondue, sinon { anomalie, texte, niveau, message }.
 */
function tdbConstat(fiche, q, regle) {
  var texte = tdbTexte(fiche, q);
  if (texte === '') return null;
  if (regle) {
    return { anomalie: tdbConditionVraie(regle.condition, texte, tdbNombre(fiche, q)),
             texte: texte, niveau: regle.niveau, message: regle.message || q.libelle };
  }
  return { anomalie: texte !== q.reponseAttendue, texte: texte, niveau: 'INFO', message: q.libelle };
}

/** Règles de l'onglet Alertes qui portent sur une question : { 'Q7': règle, 'H7': règle } */
function tdbReglesParQuestion(alertes) {
  var regles = {};
  alertes.forEach(function (a) {
    var cible = String(a.question || '').toUpperCase();
    if (cible !== 'VISITE' && cible !== 'SYNCHRO' && !regles[cible]) {
      regles[cible] = { condition: a.condition, niveau: String(a.niveau || 'IMPORTANT').toUpperCase(), message: a.message,
                        suivi: String(a.suivi || 'ETAT').toUpperCase() === 'EVENEMENT' ? 'EVENEMENT' : 'ETAT' };
    }
  });
  return regles;
}

/**
 * Anomalies constatées dans UNE fiche (pour les pastilles de la liste des fiches).
 * Renvoie [{ questionId, niveau, message }].
 */
function anomaliesDeLaFiche(fiche, config) {
  var regles = tdbReglesParQuestion(config.alertes || []);
  var resultat = [];
  config.questions.forEach(function (q) {
    if (q.typeService !== fiche.typeServiceCode) return;
    if (!regles[q.id] && !(q.reponseAttendue && (q.type === 'OUI_NON' || q.type === 'OUI_NON_NOMBRE'))) return;
    var constat = tdbConstat(fiche, q, regles[q.id]);
    if (constat && constat.anomalie) resultat.push({ questionId: q.id, niveau: constat.niveau, message: constat.message });
  });
  return resultat;
}


/* ---------------------------------------------------------------------
 *  1. CHIFFRES CLÉS
 * --------------------------------------------------------------------- */
function tdbChiffresCles(fiches, etablissements, questionsParId) {
  var etabsVisites = {};
  var agents = {};
  var taux = [];
  fiches.forEach(function (f) {
    etabsVisites[f.etabCode] = true;
    agents[f.agentCode] = true;
    var c = tdbConformiteFiche(f, questionsParId);
    if (c !== null) taux.push(c);
  });
  return {
    nbFiches: fiches.length,
    nbEtablissementsVisites: Object.keys(etabsVisites).length,
    nbEtablissements: etablissements.length,
    conformiteMoyenne: tdbMoyenne(taux),
    nbAgentsActifs: Object.keys(agents).length
  };
}


/* ---------------------------------------------------------------------
 *  2. ALERTES DE SUIVI (règles VISITE et SYNCHRO de l'onglet « Alertes »)
 *  VISITE  -> jours depuis la dernière visite d'un établissement
 *  SYNCHRO -> jours depuis la dernière synchronisation d'un agent
 *  (les règles portant sur une question sont des ANOMALIES : voir rubrique 0)
 * --------------------------------------------------------------------- */
function tdbAlertes(regles, etablissements, fichesLieu, aujourdhui, agents, contacts, filtres, nomService) {
  var alertes = [];

  regles.forEach(function (regle) {
    var cible = String(regle.question || '').toUpperCase();

    if (cible === 'VISITE') {
      // Date de la dernière visite de chaque établissement (du type de service filtré, sinon tous types de service)
      var derniereVisite = {};
      fichesLieu.forEach(function (f) {
        if (!derniereVisite[f.etabCode] || f.dateVisite > derniereVisite[f.etabCode]) derniereVisite[f.etabCode] = f.dateVisite;
      });
      etablissements.forEach(function (e) {
        var date = derniereVisite[e.code];
        var ecart = date ? tdbJoursEntre(date, aujourdhui) : 99999;
        if (tdbConditionVraie(regle.condition, String(ecart), ecart)) {
          alertes.push(tdbNouvelleAlerte(regle, e.nom, nomService || '', date || '', '',   // « ANGRE · Urgences » à l'écran
            date ? 'dernière visite il y a ' + ecart + ' jours' : 'jamais visité'));
        }
      });
      return;
    }

    if (cible === 'SYNCHRO') {
      if (!contacts) return; // information connue du serveur seulement
      agents.forEach(function (a) {
        if (a.role && a.role !== 'AGENT') return;
        var contact = contacts[a.code];
        var ecart = contact ? tdbJoursEntre(contact.substring(0, 10), aujourdhui) : 99999;
        if (tdbConditionVraie(regle.condition, String(ecart), ecart)) {
          alertes.push(tdbNouvelleAlerte(regle, '', '', contact ? contact.substring(0, 10) : '', a.nom,
            contact ? 'dernière synchronisation il y a ' + ecart + ' jours' : 'jamais connecté'));
        }
      });
      return;
    }

    // Les autres règles portent sur une question : elles sont traitées comme des anomalies (rubrique 0)
  });

  // Les plus graves d'abord, puis les plus récentes
  // (rang 1 = le plus grave ; on évite le rang 0, car « 0 || 9 » vaudrait 9 en JavaScript)
  var rang = { CRITIQUE: 1, IMPORTANT: 2, INFO: 3 };
  alertes.sort(function (a, b) {
    return ((rang[a.niveau] || 9) - (rang[b.niveau] || 9)) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  });
  return alertes;
}

function tdbNouvelleAlerte(regle, etablissement, typeService, date, agent, detail) {
  return {
    niveau: String(regle.niveau || 'IMPORTANT').toUpperCase(),
    message: regle.message,
    etablissement: etablissement,
    typeService: typeService,
    date: date,
    agent: agent,
    detail: detail
  };
}


/* ---------------------------------------------------------------------
 *  3. INDICATEURS (onglet « Indicateurs »), sur la période
 *     RATIO : somme(numérateur) / somme(dénominateur), en %
 *     TOTAL : somme(numérateur)
 *     (les indicateurs ETAT sont traités dans « équipements »)
 * --------------------------------------------------------------------- */
function tdbIndicateurs(indicateurs, fiches, questionsParId, codePec) {
  return indicateurs
    // Le taux de prise en charge effective a sa propre rubrique (6) : pas répété ici
    .filter(function (i) { return (i.type === 'RATIO' || i.type === 'TOTAL') && i.id !== codePec; })
    .map(function (i) {
      var calcul = tdbValeurIndicateur(i, fiches, questionsParId);
      return { id: i.id, famille: i.famille, libelle: i.libelle, type: i.type,
               valeur: calcul.valeur, numerateur: calcul.numerateur, denominateur: calcul.denominateur, nbFiches: calcul.nbFiches };
    });
}

function tdbValeurIndicateur(indicateur, fiches, questionsParId) {
  var num = tdbSomme(fiches, indicateur.numerateur, questionsParId);
  if (indicateur.type === 'TOTAL') {
    return { valeur: num.nb ? num.somme : null, numerateur: num.somme, denominateur: null, nbFiches: num.nbFiches };
  }
  var den = tdbSomme(fiches, indicateur.denominateur, questionsParId);
  return {
    valeur: den.somme > 0 ? Math.round(1000 * num.somme / den.somme) / 10 : null, // % avec 1 décimale
    numerateur: num.somme,
    denominateur: den.somme,
    nbFiches: den.nbFiches
  };
}

// Somme des réponses numériques des questions listées (ex. ['U12', 'U13']) sur toutes les fiches
function tdbSomme(fiches, ids, questionsParId) {
  var somme = 0, nb = 0, nbFiches = 0;
  fiches.forEach(function (f) {
    var trouve = false;
    (ids || []).forEach(function (id) {
      var q = questionsParId[id];
      if (!q || q.typeService !== f.typeServiceCode) return;
      var n = tdbNombre(f, q);
      if (n !== null) { somme += n; nb++; trouve = true; }
    });
    if (trouve) nbFiches++;
  });
  return { somme: somme, nb: nb, nbFiches: nbFiches };
}


/* ---------------------------------------------------------------------
 *  4. PAR ÉTABLISSEMENT : fiches, dernière visite, conformité, et les indicateurs RATIO
 * --------------------------------------------------------------------- */
function tdbParEtablissement(indicateurs, fiches, etablissements, questionsParId) {
  var ratios = indicateurs.filter(function (i) { return i.type === 'RATIO'; });
  return etablissements.map(function (e) {
    var sesFiches = fiches.filter(function (f) { return f.etabCode === e.code; });
    var taux = [];
    var derniereVisite = '';
    sesFiches.forEach(function (f) {
      var c = tdbConformiteFiche(f, questionsParId);
      if (c !== null) taux.push(c);
      if (f.dateVisite > derniereVisite) derniereVisite = f.dateVisite;
    });
    var valeurs = {};
    ratios.forEach(function (i) { valeurs[i.id] = tdbValeurIndicateur(i, sesFiches, questionsParId).valeur; });
    return { code: e.code, nom: e.nom, district: e.district, nbFiches: sesFiches.length,
             derniereVisite: derniereVisite, conformite: tdbMoyenne(taux), indicateurs: valeurs };
  }).sort(function (a, b) { return b.nbFiches - a.nbFiches || (a.nom < b.nom ? -1 : 1); });
}


/* ---------------------------------------------------------------------
 *  5. ÉQUIPEMENTS : indicateurs de type ETAT, état relevé à la DERNIÈRE visite
 *     colonnes = équipements ; lignes = établissements ; case = OUI / NON + conforme ?
 * --------------------------------------------------------------------- */
function tdbEquipements(indicateurs, etablissements, derniere, questionsParId) {
  var colonnes = indicateurs.filter(function (i) {
    return i.type === 'ETAT' && questionsParId[(i.numerateur || [])[0]];
  });
  var lignes = [];
  var resume = {};
  colonnes.forEach(function (i) { resume[i.id] = { ok: 0, connus: 0 }; });

  etablissements.forEach(function (e) {
    var cases = {};
    var auMoinsUne = false;
    colonnes.forEach(function (i) {
      var q = questionsParId[i.numerateur[0]];
      var f = derniere[e.code + '|' + q.typeService];
      var texte = f ? tdbTexte(f, q) : '';
      if (texte !== 'OUI' && texte !== 'NON') { cases[i.id] = null; return; }
      var attendue = q.reponseAttendue || 'OUI';
      cases[i.id] = { valeur: texte, conforme: texte === attendue, date: f.dateVisite };
      resume[i.id].connus++;
      if (texte === attendue) resume[i.id].ok++;
      auMoinsUne = true;
    });
    if (auMoinsUne) lignes.push({ code: e.code, nom: e.nom, cases: cases });
  });

  return {
    colonnes: colonnes.map(function (i) {
      return { id: i.id, libelle: i.libelle, ok: resume[i.id].ok, connus: resume[i.id].connus };
    }),
    lignes: lignes
  };
}



/* ---------------------------------------------------------------------
 *  7. ACTIVITÉ DES AGENTS
 * --------------------------------------------------------------------- */
function tdbActiviteAgents(fichesPeriode, fichesLieu, agents, contacts, aujourdhui) {
  // Liste des agents : celle fournie, complétée par les auteurs des fiches
  var liste = {};
  agents.forEach(function (a) { liste[a.code] = { code: a.code, nom: a.nom, role: a.role || '' }; });
  fichesLieu.forEach(function (f) {
    if (!liste[f.agentCode]) liste[f.agentCode] = { code: f.agentCode, nom: f.agentNom, role: '' };
  });

  return Object.keys(liste).map(function (code) {
    var a = liste[code];
    var etabs = {};
    var nbFiches = 0;
    var derniereFiche = '';
    fichesPeriode.forEach(function (f) {
      if (f.agentCode !== code) return;
      nbFiches++;
      etabs[f.etabCode] = true;
    });
    fichesLieu.forEach(function (f) {
      if (f.agentCode === code && f.dateVisite > derniereFiche) derniereFiche = f.dateVisite;
    });
    var contact = contacts ? (contacts[code] || '') : null;
    return {
      code: code, nom: a.nom, role: a.role, nbFiches: nbFiches, nbEtablissements: Object.keys(etabs).length,
      derniereFiche: derniereFiche,
      dernierContact: contact,
      joursSansContact: contact ? tdbJoursEntre(contact.substring(0, 10), aujourdhui) : null
    };
  }).filter(function (a) { return a.role !== 'ADMIN' || a.nbFiches > 0; })
    .sort(function (a, b) { return b.nbFiches - a.nbFiches || (a.nom < b.nom ? -1 : 1); });
}



/* ---------------------------------------------------------------------
 *  OUTILS
 * --------------------------------------------------------------------- */

// Taux de conformité d'une fiche (même règle que partout ailleurs), ou null
function tdbConformiteFiche(fiche, questionsParId) {
  var total = 0, ok = 0;
  Object.keys(fiche.reponses || {}).forEach(function (id) {
    var q = questionsParId[id];
    if (!q || !q.reponseAttendue || q.typeService !== fiche.typeServiceCode) return;
    var v = fiche.reponses[id].valeur;
    if (v !== 'OUI' && v !== 'NON') return;
    total++;
    if (v === q.reponseAttendue) ok++;
  });
  return total ? Math.round(100 * ok / total) : null;
}

// Réponse sous forme de texte (« OUI », « 12 », « a;b »), ou '' si pas de réponse
function tdbTexte(fiche, q) {
  var r = fiche.reponses ? fiche.reponses[q.id] : null;
  if (!r || r.valeur === undefined || r.valeur === null) return '';
  if (Array.isArray(r.valeur)) return r.valeur.join(';');
  return String(r.valeur);
}

// Réponse sous forme de nombre, ou null (OUI_NON_NOMBRE : le nombre si OUI, 0 si NON)
function tdbNombre(fiche, q) {
  var r = fiche.reponses ? fiche.reponses[q.id] : null;
  if (!r) return null;
  var brut;
  if (q.type === 'OUI_NON_NOMBRE') {
    if (r.valeur === 'NON') return 0;
    brut = r.nombre;
  } else {
    brut = r.valeur;
  }
  if (brut === '' || brut === null || brut === undefined || isNaN(Number(brut))) return null;
  return Number(brut);
}

// Condition de l'onglet Alertes : « =NON », « !=OUI », « >0 », « >=30 »...
function tdbConditionVraie(condition, texte, nombre) {
  var m = String(condition || '').match(/^\s*(!=|>=|<=|=|>|<)\s*(.+?)\s*$/);
  if (!m) return false;
  var op = m[1];
  var attendu = m[2].toUpperCase();
  if (op === '=' || op === '!=') {
    var valeurs = String(texte).toUpperCase().split(';');
    var egal = valeurs.indexOf(attendu) >= 0;
    return op === '=' ? egal : !egal;
  }
  if (nombre === null || nombre === undefined || isNaN(nombre)) return false;
  var seuil = Number(attendu);
  if (op === '>') return nombre > seuil;
  if (op === '<') return nombre < seuil;
  if (op === '>=') return nombre >= seuil;
  return nombre <= seuil;
}

function tdbMoyenne(liste) {
  if (!liste.length) return null;
  var somme = 0;
  liste.forEach(function (x) { somme += x; });
  return Math.round(somme / liste.length);
}

// Tri : visite la plus récente d'abord
function tdbPlusRecenteDabord(a, b) {
  if (a.dateVisite !== b.dateVisite) return a.dateVisite < b.dateVisite ? 1 : -1;
  return (a.modifieLe || '') < (b.modifieLe || '') ? 1 : -1;
}

// '2026-12-03' moins n jours -> '2026-11-26' (n négatif = plus n jours). Calcul en UTC : pas d'effet de fuseau horaire.
function tdbDateMoinsJours(texte, n) {
  var d = new Date(texte + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().substring(0, 10);
}

// Nombre de jours entre deux dates '2026-11-26' et '2026-12-03' -> 7
function tdbJoursEntre(debut, fin) {
  return Math.round((Date.parse(fin + 'T00:00:00Z') - Date.parse(debut + 'T00:00:00Z')) / 86400000);
}

