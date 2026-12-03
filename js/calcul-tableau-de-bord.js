/*
  =====================================================================
  CALCUL DU TABLEAU DE BORD — FICHIER PARTAGÉ
  =====================================================================
  Ce fichier existe à DEUX endroits, avec un contenu IDENTIQUE :
    - apps-script/6_CalculTableauDeBord.gs   : le serveur calcule sur
      TOUTES les fiches du Google Sheet (vue superviseur en ligne) ;
    - web/js/calcul-tableau-de-bord.js       : le téléphone calcule sur
      SES fiches (vue agent, superviseur hors ligne, mode démo).
  ⚠ Si vous le modifiez, recopiez-le aux deux endroits.

  Il ne fait QUE des calculs : il ne lit pas le Google Sheet et
  n'affiche rien. Il reçoit des fiches et renvoie des chiffres.

  ENTRÉE : calculerTableauDeBord({
    fiches:  [ fiche, ... ]            (format habituel : id, dateVisite, etabCode, reponses...)
    config:  { questions, services, etablissements, indicateurs, alertes }
    filtres: { jours: 30, service: '', etab: '', agent: '' }   ('' = tous)
    aujourdhui: '2026-12-03',
    agents:  [ { code, nom, role }, ... ]     liste des agents (pour l'activité)
    contacts: { 'A001': '2026-12-03T08:00:00.000Z', ... } ou null
              (dernière synchronisation de chaque agent ; connue du serveur seulement)
  })

  SORTIE : un objet avec les rubriques du tableau de bord
    anomalies (le SUIVI DES DYSFONCTIONNEMENTS, rubrique principale),
    chiffresCles, alertes (visites / synchronisations), indicateurs,
    parEtablissement, equipements, conformite, agents, evolution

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
    la période (et on signale ceux qui reviennent souvent : « récurrents »).

  Les INDICATEURS et les ALERTES sont décrits dans les onglets
  « Indicateurs » et « Alertes » du Google Sheet (voir le GUIDE).
  =====================================================================
*/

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
  var etablissements = config.etablissements.filter(function (e) {
    return !filtres.etab || e.code === filtres.etab;
  });

  // Fiches validées du bon lieu / service, toutes dates : sert à l'ÉTAT ACTUEL (alertes, équipements)
  var fichesLieu = donnees.fiches.filter(function (f) {
    return f.statut === 'VALIDEE' &&
      (!filtres.etab || f.etabCode === filtres.etab) &&
      (!filtres.service || f.serviceCode === filtres.service);
  });

  // ... et en plus dans la période et pour l'agent choisi : sert aux STATISTIQUES
  var fichesPeriode = fichesLieu.filter(function (f) {
    return f.dateVisite >= debut && f.dateVisite <= aujourdhui &&
      (!filtres.agent || f.agentCode === filtres.agent);
  });

  // Dernière fiche de chaque établissement pour chaque service : derniere['E001|ACCUEIL'] = fiche
  var derniere = {};
  fichesLieu.slice().sort(tdbPlusRecenteDabord).forEach(function (f) {
    var cle = f.etabCode + '|' + f.serviceCode;
    if (!derniere[cle]) derniere[cle] = f;
  });

  var indicateurs = (config.indicateurs || []);
  var reglesParQuestion = tdbReglesParQuestion(config.alertes || []);
  var resultat = {
    periode: { debut: debut, fin: aujourdhui, jours: jours },
    nbFichesAnalysees: fichesPeriode.length
  };

  resultat.anomalies = tdbAnomalies(fichesLieu, config.questions, reglesParQuestion, aujourdhui, debut);
  resultat.anomalies.incidents = tdbIncidents(fichesLieu, config.questions, reglesParQuestion, aujourdhui, debut);
  resultat.anomalies.resume.incidents = 0;
  resultat.anomalies.resume.recurrents = 0;
  resultat.anomalies.incidents.forEach(function (g) {
    resultat.anomalies.resume.incidents += g.nbIncidents;
    if (g.recurrent) resultat.anomalies.resume.recurrents++;
  });
  resultat.chiffresCles = tdbChiffresCles(fichesPeriode, etablissements, questionsParId);
  resultat.alertes = tdbAlertes(config.alertes || [], etablissements, fichesLieu,
                                aujourdhui, donnees.agents || [], donnees.contacts, filtres);
  resultat.indicateurs = tdbIndicateurs(indicateurs, fichesPeriode, questionsParId);
  resultat.parEtablissement = tdbParEtablissement(indicateurs, fichesPeriode, etablissements, questionsParId);
  resultat.parEtablissement.forEach(function (e) {
    e.anomaliesOuvertes = resultat.anomalies.ouvertes.filter(function (a) { return a.etabCode === e.code; }).length;
  });
  resultat.equipements = tdbEquipements(indicateurs, etablissements, derniere, questionsParId);
  resultat.conformite = tdbConformite(fichesPeriode, config, questionsParId);
  resultat.agents = tdbActiviteAgents(fichesPeriode, fichesLieu, donnees.agents || [], donnees.contacts, aujourdhui);
  resultat.evolution = tdbEvolution(fichesPeriode, debut, aujourdhui, jours, questionsParId);
  return resultat;
}


/* ---------------------------------------------------------------------
 *  0. SUIVI DES ANOMALIES (rubrique principale)
 *  Renvoie :
 *   ouvertes : anomalies toujours présentes à la dernière visite (quelle que soit la période)
 *   resolues : anomalies résolues PENDANT la période choisie
 *   resume   : { ouvertes, critiques, nouvelles, resolues, delaiMoyenResolution }
 *  Une anomalie = { etabCode, etabNom, serviceCode, serviceNom, questionId, libelle, niveau, message,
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
      if (q.service !== f.serviceCode) return;
      var constat = tdbConstat(f, q, reglesParQuestion[q.id]);
      if (constat === null) return;                 // question non répondue lors de cette visite

      var cle = f.etabCode + '|' + q.id;
      var anomalie = enCours[cle];
      if (constat.anomalie) {
        if (!anomalie) {                            // nouvelle anomalie
          anomalie = {
            etabCode: f.etabCode, etabNom: f.etabNom, serviceCode: f.serviceCode, serviceNom: f.serviceNom,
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
 *  { etabCode, etabNom, serviceNom, questionId, libelle, niveau, message,
 *    nbIncidents, nbVisites, total (somme des nombres, ex. patients concernés),
 *    premier, dernier, dates: [...], agents, recurrent (3 incidents ou plus) }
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
      if (q.service !== f.serviceCode) return;
      var constat = tdbConstat(f, q, reglesParQuestion[q.id]);
      if (constat === null) return;
      var cle = f.etabCode + '|' + q.id;
      var g = groupes[cle];
      if (!g) {
        g = { etabCode: f.etabCode, etabNom: f.etabNom, serviceNom: f.serviceNom, questionId: q.id, libelle: q.libelle,
              niveau: constat.niveau, message: constat.message, nbIncidents: 0, nbVisites: 0, total: 0,
              premier: '', dernier: '', dates: [] };
        groupes[cle] = g;
        liste.push(g);
      }
      g.nbVisites++;                                      // visites où la question a été posée
      if (!constat.anomalie) return;
      g.nbIncidents++;                                    // visites où le problème a été constaté
      var nombre = tdbNombre(f, q);
      if (nombre !== null) g.total += nombre;
      g.dates.push(f.dateVisite);
      if (!g.premier || f.dateVisite < g.premier) g.premier = f.dateVisite;
      if (f.dateVisite > g.dernier) { g.dernier = f.dateVisite; g.agent = f.agentNom; }
    });
  });

  var rang = { CRITIQUE: 1, IMPORTANT: 2, INFO: 3 };
  return liste
    .filter(function (g) { return g.nbIncidents > 0; })
    .map(function (g) { g.dates.sort(); g.recurrent = g.nbIncidents >= 3; return g; })
    .sort(function (a, b) { return (rang[a.niveau] || 9) - (rang[b.niveau] || 9) || b.nbIncidents - a.nbIncidents; });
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
    if (q.service !== fiche.serviceCode) return;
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
function tdbAlertes(regles, etablissements, fichesLieu, aujourdhui, agents, contacts, filtres) {
  var alertes = [];

  regles.forEach(function (regle) {
    var cible = String(regle.question || '').toUpperCase();

    if (cible === 'VISITE') {
      // Date de la dernière visite de chaque établissement (tous services)
      var derniereVisite = {};
      fichesLieu.forEach(function (f) {
        if (!derniereVisite[f.etabCode] || f.dateVisite > derniereVisite[f.etabCode]) derniereVisite[f.etabCode] = f.dateVisite;
      });
      etablissements.forEach(function (e) {
        var date = derniereVisite[e.code];
        var ecart = date ? tdbJoursEntre(date, aujourdhui) : 99999;
        if (tdbConditionVraie(regle.condition, String(ecart), ecart)) {
          alertes.push(tdbNouvelleAlerte(regle, e.nom, '', date || '', '',
            date ? 'dernière visite il y a ' + ecart + ' jours' : 'jamais visité'));
        }
      });
      return;
    }

    if (cible === 'SYNCHRO') {
      if (!contacts) return; // information connue du serveur seulement
      agents.forEach(function (a) {
        if (a.role && a.role !== 'AGENT') return;
        if (filtres.agent && a.code !== filtres.agent) return;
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

function tdbNouvelleAlerte(regle, etablissement, service, date, agent, detail) {
  return {
    niveau: String(regle.niveau || 'IMPORTANT').toUpperCase(),
    message: regle.message,
    etablissement: etablissement,
    service: service,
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
function tdbIndicateurs(indicateurs, fiches, questionsParId) {
  return indicateurs
    .filter(function (i) { return i.type === 'RATIO' || i.type === 'TOTAL'; })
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
      if (!q || q.service !== f.serviceCode) return;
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
      var f = derniere[e.code + '|' + q.service];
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
 *  6. CONFORMITÉ : par établissement, par service, points non conformes fréquents
 * --------------------------------------------------------------------- */
function tdbConformite(fiches, config, questionsParId) {
  // Par service
  var parService = config.services.map(function (s) {
    var taux = [];
    fiches.forEach(function (f) {
      if (f.serviceCode !== s.code) return;
      var c = tdbConformiteFiche(f, questionsParId);
      if (c !== null) taux.push(c);
    });
    return { code: s.code, nom: s.nom, conformite: tdbMoyenne(taux), nbFiches: taux.length };
  }).filter(function (s) { return s.nbFiches > 0; });

  // Points non conformes : pour chaque question avec « Réponse attendue »
  var points = [];
  config.questions.forEach(function (q) {
    if (!q.reponseAttendue) return;
    var total = 0, nonConformes = 0;
    fiches.forEach(function (f) {
      if (f.serviceCode !== q.service) return;
      var texte = tdbTexte(f, q);
      if (texte !== 'OUI' && texte !== 'NON') return;
      total++;
      if (texte !== q.reponseAttendue) nonConformes++;
    });
    if (nonConformes > 0) {
      points.push({ id: q.id, libelle: q.libelle, service: q.service, nonConformes: nonConformes, total: total,
                    pourcentage: Math.round(100 * nonConformes / total) });
    }
  });
  points.sort(function (a, b) { return b.pourcentage - a.pourcentage || b.nonConformes - a.nonConformes; });

  return { parService: parService, pointsNonConformes: points.slice(0, 10) };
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
 *  8. ÉVOLUTION : fiches et conformité par jour (période <= 31 jours) ou par semaine
 * --------------------------------------------------------------------- */
function tdbEvolution(fiches, debut, aujourdhui, jours, questionsParId) {
  var parSemaine = jours > 31;
  var groupes = {};
  var ordre = [];

  // Prépare toutes les cases (même vides) pour un graphique continu, au plus 26 semaines
  var premier = parSemaine ? tdbLundi(debut) : debut;
  if (parSemaine && tdbJoursEntre(premier, aujourdhui) > 26 * 7) premier = tdbLundi(tdbDateMoinsJours(aujourdhui, 25 * 7));
  for (var d = premier; d <= aujourdhui; d = tdbDateMoinsJours(d, parSemaine ? -7 : -1)) {
    groupes[d] = { debut: d, nbFiches: 0, taux: [] };
    ordre.push(d);
  }

  fiches.forEach(function (f) {
    var cle = parSemaine ? tdbLundi(f.dateVisite) : f.dateVisite;
    if (!groupes[cle]) return;
    groupes[cle].nbFiches++;
    var c = tdbConformiteFiche(f, questionsParId);
    if (c !== null) groupes[cle].taux.push(c);
  });

  return {
    unite: parSemaine ? 'semaine' : 'jour',
    points: ordre.map(function (cle) {
      return { debut: cle, nbFiches: groupes[cle].nbFiches, conformite: tdbMoyenne(groupes[cle].taux) };
    })
  };
}


/* ---------------------------------------------------------------------
 *  OUTILS
 * --------------------------------------------------------------------- */

// Taux de conformité d'une fiche (même règle que partout ailleurs), ou null
function tdbConformiteFiche(fiche, questionsParId) {
  var total = 0, ok = 0;
  Object.keys(fiche.reponses || {}).forEach(function (id) {
    var q = questionsParId[id];
    if (!q || !q.reponseAttendue || q.service !== fiche.serviceCode) return;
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

// Lundi de la semaine d'une date
function tdbLundi(texte) {
  var jourSemaine = new Date(texte + 'T00:00:00Z').getUTCDay(); // 0 = dimanche
  return tdbDateMoinsJours(texte, (jourSemaine + 6) % 7);
}
