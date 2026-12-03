/*
  =====================================================================
  MODE DÉMONSTRATION
  =====================================================================
  Quand CONFIG.URL_API est vide, l'application n'appelle aucun serveur :
  elle utilise la configuration ci-dessous et crée des fiches d'exemple.
  Pratique pour tester l'application ou former les agents.

  Ce fichier n'est PAS utilisé en production (quand URL_API est renseignée).
  =====================================================================
*/

var MODE_DEMO = (CONFIG.URL_API === '');

/** Comptes de démonstration (code -> informations). */
var AGENTS_DEMO = {
  'DEMO': { pin: '1234', code: 'DEMO', nom: 'Superviseur démo', role: 'SUPERVISEUR' },
  'A001': { pin: '1234', code: 'A001', nom: 'Agent démo', role: 'AGENT' }
};

/** Même structure que la configuration envoyée par le Google Sheet (voir 2_Configuration.gs). */
var CONFIG_DEMO = {
  version: 'demo-1',
  params: {
    nomApplication: 'Supervision CMU',
    nomFormulaire: 'Fiche de supervision',
    joursHistorique: 60,
    modificationApresEnvoi: true,
    delaiModificationJours: 7,
    captureGps: false
  },
  services: [
    { code: 'ACCUEIL', nom: 'Accueil', ordre: 1, description: 'Accueil et enregistrement des patients' },
    { code: 'URGENCES', nom: 'Urgences', ordre: 2, description: 'Questions d\'exemple, à remplacer' }
  ],
  questions: [
    { id: 'Q1', service: 'ACCUEIL', sousSection: '', ordre: 1, libelle: 'Présence de tous les agents d\'accueil programmés ce jour', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q2', service: 'ACCUEIL', sousSection: '', ordre: 2, libelle: 'Affichage du programme des agents d\'accueil', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q3', service: 'ACCUEIL', sousSection: '', ordre: 3, libelle: 'Engorgement de l\'accueil (longues files d\'attente)', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'NON', aide: '', min: null, max: null },
    { id: 'Q4', service: 'ACCUEIL', sousSection: '', ordre: 4, libelle: 'Raisons des longues files d\'attente', type: 'CHOIX_MULTIPLE', choix: ['Agents d\'accueil en nombre insuffisant', 'Connexion internet défaillante', 'Autre à préciser'], obligatoire: true, commentaire: true, afficherSi: 'Q3=OUI', reponseAttendue: '', aide: 'Plusieurs réponses possibles', min: null, max: null },
    { id: 'Q5', service: 'ACCUEIL', sousSection: '', ordre: 5, libelle: 'Disponibilité du stock de feuilles de soins', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q6', service: 'ACCUEIL', sousSection: '', ordre: 6, libelle: 'Fonctionnalité de l\'imprimante', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q7', service: 'ACCUEIL', sousSection: '', ordre: 7, libelle: 'Fonctionnalité du lecteur de carte FAMOCO', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q8', service: 'ACCUEIL', sousSection: '', ordre: 8, libelle: 'Existence de clients CMU dont les cartes sont invalidées (délai de carence ou cotisations non à jour)', type: 'OUI_NON_NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'NON', aide: 'Si OUI, indiquez le nombre', min: 0, max: null },
    { id: 'Q14', service: 'ACCUEIL', sousSection: '', ordre: 8.5, libelle: 'Propreté de la salle d\'attente', type: 'CHOIX', choix: ['Bonne', 'Moyenne', 'Mauvaise', 'Autre à préciser'], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: null, max: null },
    { id: 'Q9', service: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 9, libelle: 'Nombre total de patients enregistrés la veille', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'Q10', service: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 10, libelle: 'Nombre total de patients assurés reçus la veille', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'Q11', service: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 11, libelle: 'Nombre de patients ayant bénéficié de la CMU', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'Q12', service: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 12, libelle: 'Nombre de patients assurés CMU ayant reçu un numéro de transaction pour un autre service', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'Q13', service: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 13, libelle: 'Nombre de patients CMU ayant bénéficié d\'une entente préalable pour l\'hospitalisation la veille', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    // Questions d'EXEMPLE pour montrer un deuxième service (à remplacer par les vraies questions)
    { id: 'U1', service: 'URGENCES', sousSection: '', ordre: 1, libelle: 'Exemple : présence du personnel de garde programmé', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'U2', service: 'URGENCES', sousSection: '', ordre: 2, libelle: 'Exemple : nombre de patients CMU reçus aux urgences la veille', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: false, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'U3', service: 'URGENCES', sousSection: '', ordre: 3, libelle: 'Exemple : difficulté principale constatée', type: 'CHOIX', choix: ['Aucune', 'Matériel', 'Personnel', 'Autre à préciser'], obligatoire: false, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: null, max: null }
  ],
  etablissements: [
    { code: 'E001', nom: 'Hôpital exemple A', district: 'District 1', region: 'Région Nord', type: 'CHR', services: ['ACCUEIL', 'URGENCES'] },
    { code: 'E002', nom: 'Hôpital exemple B', district: 'District 2', region: 'Région Nord', type: 'HG', services: ['ACCUEIL', 'URGENCES'] },
    { code: 'E003', nom: 'Centre de santé exemple C', district: 'District 3', region: 'Région Sud', type: 'CSU', services: ['ACCUEIL'] },
    { code: 'E004', nom: 'Centre de santé exemple D', district: 'District 3', region: 'Région Sud', type: 'CSU', services: ['ACCUEIL'] },
    { code: 'E005', nom: 'Hôpital exemple E', district: 'District 4', region: 'Région Est', type: 'HG', services: [] }
  ]
};

/** Connexion de démonstration : vérifie le code et le PIN dans AGENTS_DEMO. */
function connexionDemo(code, pin) {
  var agent = AGENTS_DEMO[code];
  if (!agent || agent.pin !== pin) {
    return { ok: false, erreur: 'Démo : utilisez DEMO / 1234 ou A001 / 1234' };
  }
  return { ok: true, agent: { code: agent.code, nom: agent.nom, role: agent.role }, jeton: 'demo', config: CONFIG_DEMO };
}

/**
 * Crée une quarantaine de fiches d'exemple sur les 45 derniers jours,
 * pour que la liste et le tableau de bord ne soient pas vides.
 * Appelée une seule fois, au premier démarrage en mode démo.
 */
function creerFichesDemo() {
  if (lireLocal('demoInitialisee', false)) return;
  var agents = [{ code: 'A001', nom: 'Agent démo' }, { code: 'A002', nom: 'Agent démo 2' }, { code: 'A003', nom: 'Agent démo 3' }];

  for (var n = 0; n < 40; n++) {
    var date = new Date();
    date.setDate(date.getDate() - Math.floor(Math.random() * 45));
    var etab = CONFIG_DEMO.etablissements[n % CONFIG_DEMO.etablissements.length];
    var agent = agents[n % agents.length];
    var service = (n % 4 === 0 && etab.services.indexOf('URGENCES') >= 0) ? 'URGENCES' : 'ACCUEIL';
    var reponses = {};

    CONFIG_DEMO.questions.forEach(function (q) {
      if (q.service !== service) return;
      if (q.type === 'OUI_NON') reponses[q.id] = { valeur: Math.random() < 0.72 ? (q.reponseAttendue || 'OUI') : (q.reponseAttendue === 'OUI' ? 'NON' : 'OUI') };
      if (q.type === 'OUI_NON_NOMBRE') reponses[q.id] = Math.random() < 0.3 ? { valeur: 'OUI', nombre: 1 + Math.floor(Math.random() * 8) } : { valeur: 'NON' };
      if (q.type === 'NOMBRE') reponses[q.id] = { valeur: 10 + Math.floor(Math.random() * 120) };
      if (q.type === 'CHOIX') reponses[q.id] = { valeur: q.choix[Math.floor(Math.random() * (q.choix.length - 1))] };
    });
    if (reponses.Q3 && reponses.Q3.valeur === 'OUI') {
      reponses.Q4 = { valeur: Math.random() < 0.5 ? ['Agents d\'accueil en nombre insuffisant'] : ['Connexion internet défaillante'] };
    }

    var horodatage = date.toISOString();
    enregistrerFicheLocale({
      id: nouvelIdentifiant() + n,
      dateVisite: dateEnTexte(date),
      etabCode: etab.code, etabNom: etab.nom,
      serviceCode: service, serviceNom: trouver(CONFIG_DEMO.services, 'code', service).nom,
      agentCode: agent.code, agentNom: agent.nom,
      statut: 'VALIDEE', etatEnvoi: 'envoyee',
      creeLe: horodatage, modifieLe: horodatage, synchroLe: horodatage,
      reponses: reponses
    });
  }
  ecrireLocal('demoInitialisee', true);
}
