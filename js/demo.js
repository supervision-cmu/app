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
  // Un superviseur a ses établissements (une liste vide voudrait dire : aucun)
  'DEMO': { pin: '1234', code: 'DEMO', nom: 'Superviseur démo', role: 'SUPERVISEUR', etablissements: ['E001', 'E002', 'E003', 'E004', 'E005'] },
  // A001 a un PÉRIMÈTRE : il suit les anomalies des établissements E001 et E005, même relevées par ses collègues
  // A001 : affecté aux Urgences (type de service sélectionnée par défaut dans Ma visite)
  'A001': { pin: '1234', code: 'A001', nom: 'Agent démo', role: 'AGENT', etablissements: ['E001', 'E005'], typeService: 'URGENCES' },
  // ADMIN : ouvre la console d'administration (menu ☰ > Administration)
  'ADMIN': { pin: '1234', code: 'ADMIN', nom: 'Administrateur démo', role: 'ADMIN' }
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
    captureGps: false,
    recurrenceFenetre: 5,
    recurrenceSeuil: 3,
    delaiResolutionJours: 7,
    ciblePec: 80,          // prise en charge effective : cible (%)
    tolerancePec: 10,      // zone de tolérance sous la cible (points)
    indicateurPec: 'PEC',
    revisiteRougeJours: 7  // zone rouge : à revisiter au-delà de 7 jours sans visite
  },
  typesService: [
    { code: 'ACCUEIL', nom: 'Accueil', ordre: 1, description: 'Accueil et enregistrement des patients' },
    { code: 'URGENCES', nom: "Urgences", ordre: 2, description: "Service des urgences" },
    { code: 'CONSULTATION', nom: "Consultation", ordre: 3, description: "Consultations externes" },
    { code: 'HOSPITALISATION', nom: "Hospitalisation", ordre: 4, description: "Services d'hospitalisation" },
    { code: 'BIOLOGIE', nom: "Actes de biologie", ordre: 5, description: "Laboratoire" },
    { code: 'RADIOLOGIE', nom: "Radiologie et imagerie", ordre: 6, description: "Radiologie, échographie, TDM, IRM" },
    { code: 'PHARMACIE', nom: "Pharmacie", ordre: 7, description: "Médicaments et intrants de la pharmacie" }
  ],
  questions: [
    { id: 'Q1', typeService: 'ACCUEIL', sousSection: '', ordre: 1, libelle: 'Présence de tous les agents d\'accueil programmés ce jour', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q2', typeService: 'ACCUEIL', sousSection: '', ordre: 2, libelle: 'Affichage du programme des agents d\'accueil', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q3', typeService: 'ACCUEIL', sousSection: '', ordre: 3, libelle: 'Engorgement de l\'accueil (longues files d\'attente)', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'NON', aide: '', min: null, max: null },
    { id: 'Q4', typeService: 'ACCUEIL', sousSection: '', ordre: 4, libelle: 'Raisons des longues files d\'attente', type: 'CHOIX_MULTIPLE', choix: ['Agents d\'accueil en nombre insuffisant', 'Connexion internet défaillante', 'Autre à préciser'], obligatoire: true, commentaire: true, afficherSi: 'Q3=OUI', reponseAttendue: '', aide: 'Plusieurs réponses possibles', min: null, max: null },
    { id: 'Q5', typeService: 'ACCUEIL', sousSection: '', ordre: 5, libelle: 'Disponibilité du stock de feuilles de soins', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q6', typeService: 'ACCUEIL', sousSection: '', ordre: 6, libelle: 'Fonctionnalité de l\'imprimante', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q7', typeService: 'ACCUEIL', sousSection: '', ordre: 7, libelle: 'Fonctionnalité du lecteur de carte FAMOCO', type: 'OUI_NON', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'OUI', aide: '', min: null, max: null },
    { id: 'Q8', typeService: 'ACCUEIL', sousSection: '', ordre: 8, libelle: 'Existence de clients CMU dont les cartes sont invalidées (délai de carence ou cotisations non à jour)', type: 'OUI_NON_NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: 'NON', aide: 'Si OUI, indiquez le nombre', min: 0, max: null },
    { id: 'Q9', typeService: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 9, libelle: 'Nombre total de patients enregistrés la veille', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'Q10', typeService: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 10, libelle: 'Nombre total de patients assurés reçus la veille', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'Q11', typeService: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 11, libelle: 'Nombre de patients ayant bénéficié de la CMU', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'Q12', typeService: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 12, libelle: 'Nombre de patients assurés CMU ayant reçu un numéro de transaction pour un autre service', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    { id: 'Q13', typeService: 'ACCUEIL', sousSection: 'Fréquentation de la veille', ordre: 13, libelle: 'Nombre de patients CMU ayant bénéficié d\'une entente préalable pour l\'hospitalisation la veille', type: 'NOMBRE', choix: [], obligatoire: true, commentaire: true, afficherSi: '', reponseAttendue: '', aide: '', min: 0, max: null },
    // Questions des autres services (même contenu que configuration/Questions_a_coller.tsv)
    {"id": "U1", "typeService": "URGENCES", "sousSection": "", "ordre": 1, "libelle": "Nombre de prestataires avec code de prescription CMU présents dans le service", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U2", "typeService": "URGENCES", "sousSection": "", "ordre": 2, "libelle": "Nombre de prestataires avec code de prescription CMU présents dans le service qui ne l'utilisent pas", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U3", "typeService": "URGENCES", "sousSection": "", "ordre": 3, "libelle": "Disponibilité des référentiels (NGAMCI, CIM 10)", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "U4", "typeService": "URGENCES", "sousSection": "", "ordre": 4, "libelle": "Nombre de patients reçus ce jour", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U5", "typeService": "URGENCES", "sousSection": "", "ordre": 5, "libelle": "Nombre de patients assurés CMU reçus la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U6", "typeService": "URGENCES", "sousSection": "Prestations CMU de la veille", "ordre": 6, "libelle": "Patients assurés ayant bénéficié de prestations CMU la veille : médicaments", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U7", "typeService": "URGENCES", "sousSection": "Prestations CMU de la veille", "ordre": 7, "libelle": "Patients assurés ayant bénéficié de prestations CMU la veille : laboratoire", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U8", "typeService": "URGENCES", "sousSection": "Prestations CMU de la veille", "ordre": 8, "libelle": "Patients assurés ayant bénéficié de prestations CMU la veille : radiologie", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U9", "typeService": "URGENCES", "sousSection": "Prestations CMU de la veille", "ordre": 9, "libelle": "Patients assurés ayant bénéficié de prestations CMU la veille : actes d'urgence (AMI, ASFI)", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U10", "typeService": "URGENCES", "sousSection": "Prestations CMU de la veille", "ordre": 10, "libelle": "Patients assurés ayant bénéficié de prestations CMU la veille : autres (avis médical, actes chirurgicaux)", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U11", "typeService": "URGENCES", "sousSection": "Orientation des patients", "ordre": 11, "libelle": "Nombre de patients ayant bénéficié d'une intervention", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U12", "typeService": "URGENCES", "sousSection": "Orientation des patients", "ordre": 12, "libelle": "Nombre de patients assurés CMU reçus aux urgences et référés dans un autre service du CHU avec entente préalable ou numéro de transaction", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "U13", "typeService": "URGENCES", "sousSection": "Orientation des patients", "ordre": 13, "libelle": "Nombre de patients assurés CMU reçus aux urgences et référés dans un autre service du CHU sans entente préalable", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C1", "typeService": "CONSULTATION", "sousSection": "", "ordre": 1, "libelle": "Nombre de prestataires avec code de prescription CMU présents dans le service", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C2", "typeService": "CONSULTATION", "sousSection": "", "ordre": 2, "libelle": "Nombre total d'assurés reçus la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C3", "typeService": "CONSULTATION", "sousSection": "", "ordre": 3, "libelle": "Nombre d'assurés CMU reçus la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C4", "typeService": "CONSULTATION", "sousSection": "", "ordre": 4, "libelle": "Nombre de patients consultés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C5", "typeService": "CONSULTATION", "sousSection": "", "ordre": 5, "libelle": "Nombre de patients assurés CMU hospitalisés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C6", "typeService": "CONSULTATION", "sousSection": "Prestations CMU de la veille", "ordre": 6, "libelle": "Patients assurés CMU consultés la veille ayant bénéficié de prestations CMU : médicaments", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C7", "typeService": "CONSULTATION", "sousSection": "Prestations CMU de la veille", "ordre": 7, "libelle": "Patients assurés CMU consultés la veille ayant bénéficié de prestations CMU : laboratoire", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C8", "typeService": "CONSULTATION", "sousSection": "Prestations CMU de la veille", "ordre": 8, "libelle": "Patients assurés CMU consultés la veille ayant bénéficié de prestations CMU : radiologie", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "C9", "typeService": "CONSULTATION", "sousSection": "", "ordre": 9, "libelle": "Nombre de patients assurés CMU reçus en consultation et référés dans un autre service du CHU", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H1", "typeService": "HOSPITALISATION", "sousSection": "", "ordre": 1, "libelle": "Nombre de prestataires avec code de prescription CMU présents dans le service", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H2", "typeService": "HOSPITALISATION", "sousSection": "", "ordre": 2, "libelle": "Disponibilité des référentiels (NGAMCI, CIM 10)", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "H3", "typeService": "HOSPITALISATION", "sousSection": "", "ordre": 3, "libelle": "Disponibilité des procédures de prise en charge", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "H4", "typeService": "HOSPITALISATION", "sousSection": "", "ordre": 4, "libelle": "Nombre de patients hospitalisés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H5", "typeService": "HOSPITALISATION", "sousSection": "", "ordre": 5, "libelle": "Nombre total de patients assurés hospitalisés", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H6", "typeService": "HOSPITALISATION", "sousSection": "", "ordre": 6, "libelle": "Nombre de patients assurés CMU hospitalisés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H7", "typeService": "HOSPITALISATION", "sousSection": "", "ordre": 7, "libelle": "Nombre de patients assurés CMU hospitalisés la veille sans entente préalable", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H8", "typeService": "HOSPITALISATION", "sousSection": "Prestations CMU de la veille", "ordre": 8, "libelle": "Patients assurés CMU hospitalisés la veille ayant bénéficié de prestations CMU : médicaments", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H9", "typeService": "HOSPITALISATION", "sousSection": "Prestations CMU de la veille", "ordre": 9, "libelle": "Patients assurés CMU hospitalisés la veille ayant bénéficié de prestations CMU : laboratoire", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H10", "typeService": "HOSPITALISATION", "sousSection": "Prestations CMU de la veille", "ordre": 10, "libelle": "Patients assurés CMU hospitalisés la veille ayant bénéficié de prestations CMU : radiologie", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H11", "typeService": "HOSPITALISATION", "sousSection": "Prestations CMU de la veille", "ordre": 11, "libelle": "Patients assurés CMU hospitalisés la veille ayant bénéficié de prestations CMU : actes d'hospitalisation (AMI, ASFI)", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H12", "typeService": "HOSPITALISATION", "sousSection": "Prestations CMU de la veille", "ordre": 12, "libelle": "Patients assurés CMU hospitalisés la veille ayant bénéficié de prestations CMU : autres (avis médical...)", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "H13", "typeService": "HOSPITALISATION", "sousSection": "", "ordre": 13, "libelle": "Les coûts du séjour d'hospitalisation CMU sont-ils affichés ?", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "B1", "typeService": "BIOLOGIE", "sousSection": "", "ordre": 1, "libelle": "Nombre de patients reçus", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "B2", "typeService": "BIOLOGIE", "sousSection": "", "ordre": 2, "libelle": "Nombre total d'actes de biologie enregistrés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "B3", "typeService": "BIOLOGIE", "sousSection": "", "ordre": 3, "libelle": "Nombre total de patients assurés enregistrés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "B4", "typeService": "BIOLOGIE", "sousSection": "", "ordre": 4, "libelle": "Nombre d'examens de laboratoire couverts par la CMU la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "B5", "typeService": "BIOLOGIE", "sousSection": "", "ordre": 5, "libelle": "Nombre d'assurés CMU ayant bénéficié d'un acte de biologie la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "B6", "typeService": "BIOLOGIE", "sousSection": "", "ordre": 6, "libelle": "Nombre d'assurés CMU n'ayant bénéficié d'aucun acte de biologie", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "B7", "typeService": "BIOLOGIE", "sousSection": "", "ordre": 7, "libelle": "Les coûts des examens sont-ils affichés avec les coûts appliqués aux assurés CMU ?", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "R1", "typeService": "RADIOLOGIE", "sousSection": "", "ordre": 1, "libelle": "Nombre de patients enregistrés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "R2", "typeService": "RADIOLOGIE", "sousSection": "", "ordre": 2, "libelle": "Nombre de patients assurés enregistrés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "R3", "typeService": "RADIOLOGIE", "sousSection": "", "ordre": 3, "libelle": "Nombre d'actes de radiologie (écho, radio, mammographie, TDM) enregistrés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "R4", "typeService": "RADIOLOGIE", "sousSection": "", "ordre": 4, "libelle": "Nombre d'actes d'imagerie (IRM) effectués la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "R5", "typeService": "RADIOLOGIE", "sousSection": "", "ordre": 5, "libelle": "Nombre d'assurés CMU ayant bénéficié d'un acte de radiologie ou d'imagerie la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "R6", "typeService": "RADIOLOGIE", "sousSection": "", "ordre": 6, "libelle": "Nombre d'assurés CMU n'ayant bénéficié d'aucun acte de radiologie", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "R7", "typeService": "RADIOLOGIE", "sousSection": "", "ordre": 7, "libelle": "Affichage des coûts des actes et de ceux de la CMU", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "P1", "typeService": "PHARMACIE", "sousSection": "", "ordre": 1, "libelle": "Nombre de pharmaciens et PGP avec code de dispensation de médicaments CMU présents dans le service", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "P2", "typeService": "PHARMACIE", "sousSection": "", "ordre": 2, "libelle": "Nombre de bons CMU enregistrés la veille", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "P3", "typeService": "PHARMACIE", "sousSection": "", "ordre": 3, "libelle": "Nombre d'assurés CMU n'ayant reçu aucun médicament", "type": "NOMBRE", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "", "aide": "", "min": 0, "max": null},
    {"id": "P4", "typeService": "PHARMACIE", "sousSection": "", "ordre": 4, "libelle": "Disponibilité de la liste des médicaments", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "P5", "typeService": "PHARMACIE", "sousSection": "", "ordre": 5, "libelle": "Disponibilité de la liste des médicaments couverts par la CMU", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "P6", "typeService": "PHARMACIE", "sousSection": "", "ordre": 6, "libelle": "Disponibilité du logiciel eCMU", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "P7", "typeService": "PHARMACIE", "sousSection": "", "ordre": 7, "libelle": "Disponibilité d'une bonne connexion internet", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null},
    {"id": "P8", "typeService": "PHARMACIE", "sousSection": "", "ordre": 8, "libelle": "Disponibilité de produits sanguins", "type": "OUI_NON", "choix": [], "obligatoire": true, "commentaire": true, "afficherSi": "", "reponseAttendue": "OUI", "aide": "", "min": null, "max": null}
  ],
  // Services (onglet Services) : les Urgences de l'Hôpital exemple A sont découpées
  services: [
    { etab: 'E001', typeService: 'URGENCES', code: 'URG_MED', nom: 'Urgence de médecine', ordre: 1 },
    { etab: 'E001', typeService: 'URGENCES', code: 'URG_PED', nom: 'Urgence de pédiatrie', ordre: 2 },
    { etab: 'E001', typeService: 'URGENCES', code: 'URG_CHIR', nom: 'Urgence chirurgicale', ordre: 3 }
  ],
  etablissements: [
    { code: 'E001', nom: 'Hôpital exemple A', district: 'District 1', region: 'Région Nord', type: 'CHR', typesService: [] },
    { code: 'E002', nom: 'Hôpital exemple B', district: 'District 2', region: 'Région Nord', type: 'HG', typesService: [] },
    { code: 'E003', nom: 'Centre de santé exemple C', district: 'District 3', region: 'Région Sud', type: 'CSU', typesService: ['ACCUEIL', 'BIOLOGIE', 'PHARMACIE'] },
    { code: 'E004', nom: 'Centre de santé exemple D', district: 'District 3', region: 'Région Sud', type: 'CSU', typesService: ['ACCUEIL', 'BIOLOGIE', 'PHARMACIE'] },
    { code: 'E005', nom: 'Hôpital exemple E', district: 'District 4', region: 'Région Est', type: 'HG', typesService: [] }
  ],
  // Tableau de bord : même contenu que les onglets Indicateurs et Alertes créés par 1_Initialisation.gs
  indicateurs: [
    {"id": "I1", "famille": "Utilisation de la CMU", "libelle": "Part des patients CMU à l'accueil", "type": "RATIO", "numerateur": ["Q11"], "denominateur": ["Q9"], "ordre": 1},
    {"id": "I2", "famille": "Utilisation de la CMU", "libelle": "Part des assurés parmi les patients enregistrés (accueil)", "type": "RATIO", "numerateur": ["Q10"], "denominateur": ["Q9"], "ordre": 2},
    {"id": "I3", "famille": "Utilisation de la CMU", "libelle": "Part des assurés CMU parmi les assurés (consultation)", "type": "RATIO", "numerateur": ["C3"], "denominateur": ["C2"], "ordre": 3},
    {"id": "I4", "famille": "Utilisation de la CMU", "libelle": "Hospitalisés CMU sans entente préalable", "type": "RATIO", "numerateur": ["H7"], "denominateur": ["H6"], "ordre": 4},
    {"id": "I5", "famille": "Utilisation de la CMU", "libelle": "Référés des urgences sans entente préalable", "type": "RATIO", "numerateur": ["U13"], "denominateur": ["U12", "U13"], "ordre": 5},
    {"id": "I6", "famille": "Utilisation de la CMU", "libelle": "Prescripteurs des urgences n'utilisant pas leur code CMU", "type": "RATIO", "numerateur": ["U2"], "denominateur": ["U1"], "ordre": 6},
    {"id": "PEC", "famille": "Prise en charge effective", "libelle": "Taux de prise en charge effective des assurés CMU", "type": "RATIO", "numerateur": ["U6", "C6", "H8", "B5", "R5"], "denominateur": ["U5", "C3", "H6", "B5", "B6", "R5", "R6"], "ordre": 0},
    {"id": "T1", "famille": "Prestations CMU de la veille", "libelle": "Médicaments", "type": "TOTAL", "numerateur": ["U6", "C6", "H8"], "denominateur": [], "ordre": 7},
    {"id": "T2", "famille": "Prestations CMU de la veille", "libelle": "Laboratoire", "type": "TOTAL", "numerateur": ["U7", "C7", "H9"], "denominateur": [], "ordre": 8},
    {"id": "T3", "famille": "Prestations CMU de la veille", "libelle": "Radiologie", "type": "TOTAL", "numerateur": ["U8", "C8", "H10"], "denominateur": [], "ordre": 9},
    {"id": "T4", "famille": "Prestations CMU de la veille", "libelle": "Actes (AMI, ASFI)", "type": "TOTAL", "numerateur": ["U9", "H11"], "denominateur": [], "ordre": 10},
    {"id": "T5", "famille": "Prestations CMU de la veille", "libelle": "Autres prestations", "type": "TOTAL", "numerateur": ["U10", "H12"], "denominateur": [], "ordre": 11},
    {"id": "T6", "famille": "Prestations CMU de la veille", "libelle": "Ententes préalables pour hospitalisation (accueil)", "type": "TOTAL", "numerateur": ["Q13"], "denominateur": [], "ordre": 12},
    {"id": "T7", "famille": "Prestations CMU de la veille", "libelle": "Assurés CMU sans aucun médicament (pharmacie)", "type": "TOTAL", "numerateur": ["P3"], "denominateur": [], "ordre": 13},
    {"id": "T8", "famille": "Prestations CMU de la veille", "libelle": "Assurés CMU sans aucun acte de biologie", "type": "TOTAL", "numerateur": ["B6"], "denominateur": [], "ordre": 14},
    {"id": "T9", "famille": "Prestations CMU de la veille", "libelle": "Assurés CMU sans aucun acte de radiologie", "type": "TOTAL", "numerateur": ["R6"], "denominateur": [], "ordre": 15},
    {"id": "E1", "famille": "Équipements et outils", "libelle": "Lecteur FAMOCO", "type": "ETAT", "numerateur": ["Q7"], "denominateur": [], "ordre": 16},
    {"id": "E2", "famille": "Équipements et outils", "libelle": "Imprimante", "type": "ETAT", "numerateur": ["Q6"], "denominateur": [], "ordre": 17},
    {"id": "E3", "famille": "Équipements et outils", "libelle": "Feuilles de soins", "type": "ETAT", "numerateur": ["Q5"], "denominateur": [], "ordre": 18},
    {"id": "E4", "famille": "Équipements et outils", "libelle": "Logiciel eCMU", "type": "ETAT", "numerateur": ["P6"], "denominateur": [], "ordre": 19},
    {"id": "E5", "famille": "Équipements et outils", "libelle": "Connexion internet", "type": "ETAT", "numerateur": ["P7"], "denominateur": [], "ordre": 20},
    {"id": "E6", "famille": "Équipements et outils", "libelle": "Référentiels (urgences)", "type": "ETAT", "numerateur": ["U3"], "denominateur": [], "ordre": 21},
    {"id": "E7", "famille": "Équipements et outils", "libelle": "Référentiels (hospitalisation)", "type": "ETAT", "numerateur": ["H2"], "denominateur": [], "ordre": 22},
    {"id": "E8", "famille": "Équipements et outils", "libelle": "Procédures de prise en charge", "type": "ETAT", "numerateur": ["H3"], "denominateur": [], "ordre": 23},
    {"id": "E9", "famille": "Équipements et outils", "libelle": "Liste des médicaments", "type": "ETAT", "numerateur": ["P4"], "denominateur": [], "ordre": 24},
    {"id": "E10", "famille": "Équipements et outils", "libelle": "Liste des médicaments CMU", "type": "ETAT", "numerateur": ["P5"], "denominateur": [], "ordre": 25},
    {"id": "E11", "famille": "Équipements et outils", "libelle": "Produits sanguins", "type": "ETAT", "numerateur": ["P8"], "denominateur": [], "ordre": 26},
    {"id": "E12", "famille": "Équipements et outils", "libelle": "Coûts affichés (hospitalisation)", "type": "ETAT", "numerateur": ["H13"], "denominateur": [], "ordre": 27},
    {"id": "E13", "famille": "Équipements et outils", "libelle": "Coûts affichés (biologie)", "type": "ETAT", "numerateur": ["B7"], "denominateur": [], "ordre": 28},
    {"id": "E14", "famille": "Équipements et outils", "libelle": "Coûts affichés (radiologie)", "type": "ETAT", "numerateur": ["R7"], "denominateur": [], "ordre": 29}
  ],
  // Contrôles de cohérence (onglet Controles), tels que le serveur les envoie après lecture
  controles: [
    { regle: 'Q10 <= Q9', gauche: ['Q10'], operateur: '<=', droite: ['Q9'], nombre: null, message: '' },
    { regle: 'Q11 <= Q10', gauche: ['Q11'], operateur: '<=', droite: ['Q10'], nombre: null,
      message: 'Les bénéficiaires CMU ne peuvent pas dépasser les assurés reçus.' },
    { regle: 'U6<=U5', gauche: ['U6'], operateur: '<=', droite: ['U5'], nombre: null, message: '' },
    { regle: 'C6<=C3', gauche: ['C6'], operateur: '<=', droite: ['C3'], nombre: null, message: '' },
    { regle: 'H8<=H6', gauche: ['H8'], operateur: '<=', droite: ['H6'], nombre: null, message: '' }
  ],
  alertes: [
    {"question": "Q7", "condition": "=NON", "niveau": "CRITIQUE", "message": "Lecteur FAMOCO en panne", "suivi": "ETAT"},
    {"question": "P6", "condition": "=NON", "niveau": "CRITIQUE", "message": "Logiciel eCMU indisponible", "suivi": "ETAT"},
    {"question": "P7", "condition": "=NON", "niveau": "IMPORTANT", "message": "Connexion internet défaillante (pharmacie)", "suivi": "ETAT"},
    {"question": "Q6", "condition": "=NON", "niveau": "IMPORTANT", "message": "Imprimante de l'accueil en panne", "suivi": "ETAT"},
    {"question": "Q1", "condition": "=NON", "niveau": "IMPORTANT", "message": "Agents d'accueil programmés absents", "suivi": "EVENEMENT"},
    {"question": "Q3", "condition": "=OUI", "niveau": "IMPORTANT", "message": "Engorgement de l'accueil", "suivi": "EVENEMENT"},
    {"question": "Q8", "condition": "=OUI", "niveau": "IMPORTANT", "message": "Clients CMU aux cartes invalidées", "suivi": "EVENEMENT"},
    {"question": "H7", "condition": ">0", "niveau": "IMPORTANT", "message": "Hospitalisations CMU sans entente préalable", "suivi": "EVENEMENT"},
    {"question": "U13", "condition": ">0", "niveau": "IMPORTANT", "message": "Référés des urgences sans entente préalable", "suivi": "EVENEMENT"},
    {"question": "VISITE", "condition": ">30", "niveau": "IMPORTANT", "message": "Établissement non visité depuis plus de 30 jours", "suivi": "ETAT"},
    {"question": "SYNCHRO", "condition": ">3", "niveau": "IMPORTANT", "message": "Agent sans synchronisation depuis plus de 3 jours", "suivi": "ETAT"}
  ]
};

/** Changement de PIN de démonstration (gardé jusqu'au rechargement de la page). */
function changerPinDemo(code, actuel, nouveau) {
  var agent = AGENTS_DEMO[code];
  if (!agent || agent.pin !== actuel) return { ok: false, erreur: 'PIN actuel incorrect.' };
  var probleme = problemeNouveauPin(nouveau, actuel);
  if (probleme) return { ok: false, erreur: probleme };
  agent.pin = nouveau;
  agent.provisoire = false;
  return { ok: true, jeton: 'demo' };
}

/**
 * Console d'administration de démonstration : mêmes réponses que 8_Administration.gs,
 * sur AGENTS_DEMO (gardé jusqu'au rechargement de la page).
 */
function adminDemo(action, donnees, codeAdmin) {
  if (action === 'adminModeleImport' || action === 'adminImporter') return importDemo(action, donnees, codeAdmin);
  if (donnees.type) return referentielDemo(action, donnees);   // établissements, types de service, services
  function liste() {
    return Object.keys(AGENTS_DEMO).map(function (code, i) {
      var a = AGENTS_DEMO[code];
      return { ligne: i + 2, code: code, nom: a.nom, role: a.role, etablissements: a.etablissements || [], typeService: a.typeService || '', service: a.service || '',
               telephone: a.telephone || '', actif: a.actif !== false,
               etatPin: a.provisoire ? 'provisoire' : 'choisi', dernierContact: '' };
    });
  }
  function pinAuHasard() {
    var pin;
    do { pin = String(Math.floor(100000 + Math.random() * 900000)); } while (problemeNouveauPin(pin, ''));
    return pin;
  }
  if (action === 'adminListerAgents') return { ok: true, agents: liste() };
  if (action === 'adminEnregistrerAgent') {
    var a = donnees.agent;
    if (!/^[A-Z0-9_-]{2,20}$/.test(a.code)) return { ok: false, erreur: 'Code : de 2 à 20 lettres ou chiffres, sans espace.' };
    if (!a.nom) return { ok: false, erreur: 'Indiquez le nom (80 caractères au plus).' };
    if (a.ligne === 0) {
      if (AGENTS_DEMO[a.code]) return { ok: false, erreur: 'Le code ' + a.code + ' existe déjà.' };
      var pin = pinAuHasard();
      AGENTS_DEMO[a.code] = { pin: pin, provisoire: true, code: a.code, nom: a.nom, role: a.role,
                              etablissements: a.etablissements, telephone: a.telephone, actif: a.actif, typeService: a.typeService, service: a.service };
      return { ok: true, agents: liste(), pinProvisoire: pin, code: a.code };
    }
    if (a.code === codeAdmin && (a.role !== 'ADMIN' || !a.actif)) return { ok: false, erreur: 'Vous ne pouvez pas retirer vos propres droits d\'administrateur.' };
    Object.assign(AGENTS_DEMO[a.code], { nom: a.nom, role: a.role, etablissements: a.etablissements, telephone: a.telephone, actif: a.actif, typeService: a.typeService, service: a.service });
    return { ok: true, agents: liste() };
  }
  if (donnees.cible === codeAdmin) return { ok: false, erreur: 'Impossible sur votre propre compte.' };
  if (action === 'adminSupprimerAgent') { delete AGENTS_DEMO[donnees.cible]; return { ok: true, agents: liste() }; }
  if (action === 'adminReinitialiserPin') {
    var nouveau = pinAuHasard();
    Object.assign(AGENTS_DEMO[donnees.cible], { pin: nouveau, provisoire: true });
    return { ok: true, agents: liste(), pinProvisoire: nouveau, code: donnees.cible };
  }
  return { ok: false, erreur: 'Action inconnue : ' + action };
}

/** Connexion de démonstration : vérifie le code et le PIN dans AGENTS_DEMO. */
function connexionDemo(code, pin) {
  var agent = AGENTS_DEMO[code];
  if (!agent || agent.pin !== pin || agent.actif === false) {
    return { ok: false, erreur: 'Démo : utilisez DEMO, A001 ou ADMIN, avec le PIN 1234' };
  }
  // Comme le serveur : sans établissement (et pas ADMIN), la liste des établissements est vide
  var sansEtab = agent.role !== 'ADMIN' && !(agent.etablissements || []).length;
  return {
    ok: true, jeton: 'demo', config: sansEtab ? Object.assign({}, CONFIG_DEMO, { etablissements: [] }) : CONFIG_DEMO,
    agent: { code: agent.code, nom: agent.nom, role: agent.role, typeService: agent.typeService || '', service: agent.service || '',
             etablissements: agent.etablissements || [], pinAChanger: !!agent.provisoire }
  };
}

/**
 * Crée une quarantaine de fiches d'exemple sur les 45 derniers jours,
 * pour que la liste et le tableau de bord ne soient pas vides.
 * Appelée une seule fois, au premier démarrage en mode démo.
 */
function creerFichesDemo() {
  if (lireLocal('demoInitialisee', false)) return;
  var agents = [{ code: 'A001', nom: 'Agent démo' }, { code: 'A002', nom: 'Agent démo 2' }, { code: 'A003', nom: 'Agent démo 3' }];

  for (var n = 0; n < 80; n++) {
    var date = new Date();
    date.setDate(date.getDate() - Math.floor(Math.random() * 45));
    var etab = CONFIG_DEMO.etablissements[n % CONFIG_DEMO.etablissements.length];
    var agent = agents[n % agents.length];
    var typesServicePossibles = etab.typesService.length ? etab.typesService : CONFIG_DEMO.typesService.map(function (x) { return x.code; });
    var typeService = typesServicePossibles[n % typesServicePossibles.length];
    var reponses = {};

    CONFIG_DEMO.questions.forEach(function (q) {
      if (q.typeService !== typeService) return;
      if (q.type === 'OUI_NON') reponses[q.id] = { valeur: Math.random() < 0.72 ? (q.reponseAttendue || 'OUI') : (q.reponseAttendue === 'OUI' ? 'NON' : 'OUI') };
      if (q.type === 'OUI_NON_NOMBRE') reponses[q.id] = Math.random() < 0.3 ? { valeur: 'OUI', nombre: 1 + Math.floor(Math.random() * 8) } : { valeur: 'NON' };
      if (q.type === 'NOMBRE') reponses[q.id] = { valeur: 10 + Math.floor(Math.random() * 120) };
      if (q.type === 'CHOIX') reponses[q.id] = { valeur: q.choix[Math.floor(Math.random() * (q.choix.length - 1))] };
    });
    rendreCoherent(reponses);
    if (reponses.Q3 && reponses.Q3.valeur === 'OUI') {
      reponses.Q4 = { valeur: Math.random() < 0.5 ? ['Agents d\'accueil en nombre insuffisant'] : ['Connexion internet défaillante'] };
    }

    var horodatage = date.toISOString();
    enregistrerFicheLocale({
      id: nouvelIdentifiant() + n,
      dateVisite: dateEnTexte(date),
      etabCode: etab.code, etabNom: etab.nom,
      typeServiceCode: typeService, typeServiceNom: trouver(CONFIG_DEMO.typesService, 'code', typeService).nom,
      agentCode: agent.code, agentNom: agent.nom,
      statut: 'VALIDEE', etatEnvoi: 'envoyee',
      creeLe: horodatage, modifieLe: horodatage, synchroLe: horodatage,
      reponses: reponses
    });
  }
  ecrireLocal('demoInitialisee', true);
}

/**
 * Rend les nombres de démonstration vraisemblables : une partie ne peut pas
 * dépasser le tout (ex. patients CMU <= patients enregistrés), sinon les
 * ratios du tableau de bord dépasseraient 100 %.
 */
function rendreCoherent(reponses) {
  function partDe(idPartie, idTout, min, max) {
    if (!reponses[idPartie] || !reponses[idTout]) return;
    var part = min + Math.random() * (max - min);
    reponses[idPartie].valeur = Math.round(reponses[idTout].valeur * part);
  }
  partDe('Q10', 'Q9', 0.6, 0.9);   // assurés parmi les patients enregistrés
  partDe('Q11', 'Q10', 0.3, 0.8);  // patients CMU parmi les assurés
  partDe('Q12', 'Q11', 0.1, 0.4);
  partDe('Q13', 'Q11', 0, 0.1);
  partDe('C3', 'C2', 0.4, 0.8);    // consultation
  partDe('H6', 'H4', 0.3, 0.7);    // hospitalisation
  partDe('H7', 'H6', 0, 0.3);
  partDe('U2', 'U1', 0, 0.5);      // urgences
  partDe('U13', 'U12', 0, 0.6);
  // Prise en charge effective : bénéficiaires parmi les assurés CMU reçus (entre 55 et 98 %)
  partDe('U6', 'U5', 0.55, 0.98);
  partDe('C6', 'C3', 0.55, 0.98);
  partDe('H8', 'H6', 0.55, 0.98);
  partDe('B6', 'B5', 0.02, 0.6);   // n'ayant bénéficié d'aucun acte
  partDe('R6', 'R5', 0.02, 0.6);
}

/* ---------------------------------------------------------------------
 *  Démonstration de la console : établissements, types de service, services.
 *  Mêmes règles que le serveur (9_Referentiels.gs), sur des lignes gardées en mémoire ;
 *  CONFIG_DEMO est reconstruite après chaque modification.
 * --------------------------------------------------------------------- */
var REF_DEMO = null;

function referentielDemo(action, d) {
  if (!REF_DEMO) {
    // Première fois : les lignes « du Sheet » d'après la configuration de démonstration
    var vus = {};
    REF_DEMO = {
      TYPES_SERVICE: CONFIG_DEMO.typesService.map(function (s) { return { code: s.code, nom: s.nom, ordre: s.ordre, description: s.description || '', actif: true }; }),
      ETABLISSEMENTS: CONFIG_DEMO.etablissements.map(function (e) {
        return { code: e.code, nom: e.nom, district: e.district || '', region: e.region || '', type: e.type || '', typesService: (e.typesService || []).slice(), actif: true };
      }),
      SERVICES: [],
      QUESTIONS: CONFIG_DEMO.questions.map(function (q) {
        return { code: q.id, typeService: q.typeService, sousSection: q.sousSection, ordre: q.ordre, libelle: q.libelle, type: q.type,
                 choix: (q.choix || []).slice(), obligatoire: q.obligatoire, commentaire: q.commentaire, afficherSi: q.afficherSi,
                 reponseAttendue: q.reponseAttendue, aide: q.aide, min: q.min === null ? '' : q.min, max: q.max === null ? '' : q.max, actif: true,
                 messageErreur: q.messageErreur || '', obligatoireSi: q.obligatoireSi || '', format: q.format || '' };
      }),
      CONTROLES: (CONFIG_DEMO.controles || []).map(function (c) { return { regle: c.regle, message: c.message, actif: true, niveau: c.niveau === 'AVERTISSEMENT' ? 'AVERTISSEMENT' : '' }; }),
      ALERTES: CONFIG_DEMO.alertes.map(function (a) {
        return { question: a.question, condition: a.condition, niveau: a.niveau, message: a.message, actif: true, suivi: a.suivi };
      }),
      INDICATEURS: CONFIG_DEMO.indicateurs.map(function (i) {
        return { code: i.id, famille: i.famille, libelle: i.libelle, type: i.type, numerateur: i.numerateur.join('+'),
                 denominateur: i.denominateur.join('+'), ordre: i.ordre, actif: true };
      }),
      PARAMETRES: Object.keys(PARAMETRES_DEMO).map(function (cle) {
        return { code: cle, valeur: String(CONFIG_DEMO.params[PARAMETRES_DEMO[cle]]), description: '' };
      })
    };
    (CONFIG_DEMO.services || []).forEach(function (s) {
      var cle = s.typeService + '|' + s.code;
      if (vus[cle]) { vus[cle].etablissements.push(s.etab); return; }
      vus[cle] = { typeService: s.typeService, code: s.code, nom: s.nom, ordre: s.ordre, etablissements: [s.etab], actif: true };
      REF_DEMO.SERVICES.push(vus[cle]);
    });
  }
  var type = d.type, lignes = REF_DEMO[type];
  var numeroter = function () { return lignes.map(function (x, i) { return Object.assign({ ligne: i + 2 }, x); }); };
  var sansCode = type === 'CONTROLES' || type === 'ALERTES';   // lignes repérées par leur contenu
  var cle = function (x) { return type === 'SERVICES' ? x.typeService + '|' + x.code : x.code; };
  var memeLigne = function (a, b) {
    var net = function (o) { var c = Object.assign({}, o); delete c.ligne; return JSON.stringify(Object.keys(c).sort().map(function (k) { return [k, c[k]]; })); };
    return !!a && !!b && net(a) === net(b);
  };
  if (action === 'adminListerReferentiel') return { ok: true, lignes: numeroter() };

  if (action === 'adminEnregistrerReferentiel') {
    var v = Object.assign({}, d.valeurs);
    var requis = { ETABLISSEMENTS: ['nom'], TYPES_SERVICE: ['nom'], SERVICES: ['nom'], QUESTIONS: ['typeService', 'libelle'],
                   CONTROLES: ['regle'], ALERTES: ['question', 'condition', 'message'], INDICATEURS: ['libelle', 'numerateur'], PARAMETRES: [] }[type];
    if (!sansCode && !/^[A-Z0-9_-]{2,40}$/.test(v.code || '')) return { ok: false, erreur: 'Code : de 2 à 40 lettres, chiffres, _ ou -, sans espace ni accent.' };
    var manque = requis.filter(function (k) { return !v[k]; })[0];
    if (manque) return { ok: false, erreur: 'Champ obligatoire : ' + manque + '.' };
    if (type === 'SERVICES' && !REF_DEMO.TYPES_SERVICE.some(function (s) { return s.code === v.typeService; })) return { ok: false, erreur: 'Type de service inconnu : ' + v.typeService + '.' };
    if (type === 'CONTROLES') {
      var analyse = analyserControleDemo(v.regle);
      if (analyse) return { ok: false, erreur: 'Règle ' + analyse + '.' };
    }
    if (type === 'QUESTIONS' && typeof v.choix === 'string') v.choix = v.choix.split(';').map(function (s) { return s.trim(); }).filter(Boolean);
    ['ordre', 'min', 'max'].forEach(function (k) { if (k in v) v[k] = v[k] === '' ? '' : Number(v[k]); });
    if (type === 'QUESTIONS' && (v.type === 'CHOIX' || v.type === 'CHOIX_MULTIPLE') && (v.choix || []).length < 2) {
      return { ok: false, erreur: 'Une question à choix doit avoir au moins 2 choix (séparés par ;).' };
    }
    if (type === 'QUESTIONS' && v.min !== '' && v.max !== '' && v.min > v.max) return { ok: false, erreur: 'Le minimum dépasse le maximum.' };
    var ligne = Number(d.ligne) || 0;
    if (ligne === 0) {
      if (!sansCode && lignes.some(function (x) { return cle(x) === cle(v); })) return { ok: false, erreur: 'Le code ' + v.code + ' existe déjà' + (type === 'SERVICES' ? ' pour ce type de service' : '') + '.' };
      lignes.push(v);
    } else {
      var intacte = sansCode ? memeLigne(Object.assign({ ligne: ligne }, lignes[ligne - 2]), d.avant) : (lignes[ligne - 2] && cle(lignes[ligne - 2]) === cle(v));
      if (!intacte) return { ok: false, erreur: 'L\'onglet a changé entre-temps (ou le code a été modifié). Rechargez la liste.' };
      if (type === 'QUESTIONS' && lignes[ligne - 2].typeService !== v.typeService) return { ok: false, erreur: 'Le type de service d\'une question ne change pas.' };
      lignes[ligne - 2] = v;
    }
  }

  if (action === 'adminSupprimerReferentiel') {
    if (type === 'PARAMETRES') return { ok: false, erreur: 'Un paramètre ne se supprime pas : modifiez sa valeur.' };
    var x = lignes[d.ligne - 2];
    var bonneLigne = sansCode ? memeLigne(Object.assign({ ligne: d.ligne }, x), d.avant) : (x && x.code === d.cible);
    if (!bonneLigne) return { ok: false, erreur: 'L\'onglet a changé entre-temps. Rechargez la liste.' };
    var fiches = toutesLesFiches();
    var usages = [];
    var compter = function (n, nom) { if (n) usages.push(n + ' ' + nom + (n > 1 ? 's' : '')); };
    if (type === 'ETABLISSEMENTS') {
      compter(fiches.filter(function (f) { return f.etabCode === x.code; }).length, 'fiche');
      compter(Object.keys(AGENTS_DEMO).filter(function (c) { return (AGENTS_DEMO[c].etablissements || []).indexOf(x.code) >= 0; }).length, 'agent');
      compter(REF_DEMO.SERVICES.filter(function (s) { return s.etablissements.indexOf(x.code) >= 0; }).length, 'service');
    } else if (type === 'TYPES_SERVICE') {
      compter(fiches.filter(function (f) { return f.typeServiceCode === x.code; }).length, 'fiche');
      compter(CONFIG_DEMO.questions.filter(function (q) { return q.typeService === x.code; }).length, 'question');
      compter(REF_DEMO.SERVICES.filter(function (s) { return s.typeService === x.code; }).length, 'service');
    } else if (type === 'QUESTIONS') {
      compter(fiches.filter(function (f) { return f.reponses && f.reponses[x.code]; }).length, 'fiche');
      compter(REF_DEMO.CONTROLES.filter(function (c) { return c.regle.toUpperCase().replace(/\s+/g, '').split(/<=|>=|<|>|=|\+/).indexOf(x.code) >= 0; }).length, 'contrôle');
      compter(REF_DEMO.ALERTES.filter(function (a) { return a.question === x.code; }).length, 'alerte');
      compter(REF_DEMO.INDICATEURS.filter(function (i) { return (i.numerateur + '+' + i.denominateur).split('+').indexOf(x.code) >= 0; }).length, 'indicateur');
    } else if (type === 'SERVICES') {
      compter(fiches.filter(function (f) { return f.typeServiceCode === x.typeService && f.serviceCode === x.code; }).length, 'fiche');
    }
    if (usages.length) return { ok: false, erreur: 'Suppression impossible : utilisé par ' + usages.join(', ') + '. Décochez plutôt « Actif » : il disparaîtra des téléphones sans rien perdre.' };
    lignes.splice(d.ligne - 2, 1);
  }

  // Configuration reconstruite à partir des lignes actives (comme lireConfiguration du serveur)
  var actifs = function (t) { return REF_DEMO[t].filter(function (y) { return y.actif; }); };
  var parOrdre = function (a, b) { return (Number(a.ordre) || 0) - (Number(b.ordre) || 0); };
  CONFIG_DEMO.typesService = actifs('TYPES_SERVICE').sort(parOrdre).map(function (s) { return { code: s.code, nom: s.nom, ordre: Number(s.ordre) || 0, description: s.description }; });
  CONFIG_DEMO.etablissements = actifs('ETABLISSEMENTS').map(function (e) {
    return { code: e.code, nom: e.nom, district: e.district, region: e.region, type: e.type, typesService: e.typesService.slice() };
  });
  CONFIG_DEMO.services = [];
  actifs('SERVICES').sort(parOrdre).forEach(function (s) {
    (s.etablissements.length ? s.etablissements : CONFIG_DEMO.etablissements.map(function (e) { return e.code; })).forEach(function (etab) {
      CONFIG_DEMO.services.push({ etab: etab, typeService: s.typeService, code: s.code, nom: s.nom, ordre: Number(s.ordre) || 0 });
    });
  });
  CONFIG_DEMO.questions = actifs('QUESTIONS').sort(parOrdre).map(function (q) {
    return { id: q.code, typeService: q.typeService, sousSection: q.sousSection || '', ordre: Number(q.ordre) || 0, libelle: q.libelle, type: q.type,
             choix: (q.choix || []).slice(), obligatoire: !!q.obligatoire, commentaire: !!q.commentaire, afficherSi: q.afficherSi || '',
             reponseAttendue: q.reponseAttendue || '', aide: q.aide || '', min: q.min === '' ? null : q.min, max: q.max === '' ? null : q.max,
             messageErreur: q.messageErreur || '', obligatoireSi: q.obligatoireSi || '', format: q.format || '' };
  });
  CONFIG_DEMO.controles = actifs('CONTROLES').filter(function (c) { return !analyserControleDemo(c.regle); }).map(function (c) {
    var m = c.regle.toUpperCase().replace(/\s+/g, '').match(/^([A-Z0-9_+]+)(<=|>=|<|>|=)([A-Z0-9_+.]+)$/);
    var nombre = /^\d+(\.\d+)?$/.test(m[3]);
    return { regle: c.regle, gauche: m[1].split('+').filter(Boolean), operateur: m[2], droite: nombre ? [] : m[3].split('+').filter(Boolean),
             nombre: nombre ? Number(m[3]) : null, message: c.message || '', niveau: c.niveau === 'AVERTISSEMENT' ? 'AVERTISSEMENT' : 'BLOQUANT' };
  });
  CONFIG_DEMO.alertes = actifs('ALERTES').map(function (a) {
    return { question: a.question, condition: a.condition, niveau: a.niveau || 'IMPORTANT', message: a.message, suivi: a.suivi === 'EVENEMENT' ? 'EVENEMENT' : 'ETAT' };
  });
  CONFIG_DEMO.indicateurs = actifs('INDICATEURS').sort(parOrdre).map(function (i) {
    var formule = function (f) { return String(f || '').toUpperCase().split('+').map(function (s) { return s.trim(); }).filter(Boolean); };
    return { id: i.code, famille: i.famille, libelle: i.libelle, type: i.type, numerateur: formule(i.numerateur), denominateur: formule(i.denominateur), ordre: Number(i.ordre) || 0 };
  });
  REF_DEMO.PARAMETRES.forEach(function (p) {
    var nom = PARAMETRES_DEMO[p.code];
    if (!nom) return;
    var avant = CONFIG_DEMO.params[nom];
    CONFIG_DEMO.params[nom] = typeof avant === 'number' ? Number(p.valeur) || 0 : typeof avant === 'boolean' ? /^(OUI|O|1|VRAI|TRUE)$/i.test(p.valeur) : p.valeur;
  });
  CONFIG_DEMO.version = 'demo-' + Date.now();
  return { ok: true, lignes: numeroter(), config: JSON.parse(JSON.stringify(CONFIG_DEMO)) };
}

/** Paramètres de la démonstration : clé de l'onglet Paramètres -> nom dans config.params. */
var PARAMETRES_DEMO = {
  NOM_APPLICATION: 'nomApplication', JOURS_HISTORIQUE: 'joursHistorique', MODIFICATION_APRES_ENVOI: 'modificationApresEnvoi',
  DELAI_MODIFICATION_JOURS: 'delaiModificationJours', CAPTURE_GPS: 'captureGps', RECURRENCE_FENETRE: 'recurrenceFenetre',
  RECURRENCE_SEUIL: 'recurrenceSeuil', DELAI_RESOLUTION_JOURS: 'delaiResolutionJours',
  CIBLE_PEC: 'ciblePec', TOLERANCE_PEC: 'tolerancePec', INDICATEUR_PEC: 'indicateurPec', REVISITE_ROUGE_JOURS: 'revisiteRougeJours'
};

/** Même analyse que analyserControle du serveur : '' si la règle est bonne, sinon la raison. */
function analyserControleDemo(regle) {
  var parId = {};
  REF_DEMO.QUESTIONS.forEach(function (q) { parId[q.code] = q; });
  var m = String(regle).toUpperCase().replace(/\s+/g, '').match(/^([A-Z0-9_+]+)(<=|>=|<|>|=)([A-Z0-9_+.]+)$/);
  if (!m) return 'illisible (exemple : U5 <= U4)';
  var ids = m[1].split('+').concat(/^\d+(\.\d+)?$/.test(m[3]) ? [] : m[3].split('+')).filter(Boolean);
  var inconnues = ids.filter(function (id) { return !parId[id]; });
  if (inconnues.length) return 'question inconnue ou inactive : ' + inconnues.join(', ');
  var sans = ids.filter(function (id) { return parId[id].type !== 'NOMBRE' && parId[id].type !== 'OUI_NON_NOMBRE'; });
  if (sans.length) return 'question sans nombre : ' + sans.join(', ');
  var typesService = ids.map(function (id) { return parId[id].typeService; }).filter(function (s, i, t) { return t.indexOf(s) === i; });
  if (typesService.length > 1) return 'questions de types de service différents (' + typesService.join(', ') + ')';
  return '';
}

/* ---------------------------------------------------------------------
 *  Démonstration de l'import en masse (le vrai est dans 10_Import.gs) : chaque ligne passe par
 *  referentielDemo / adminDemo comme une saisie de la console. Simulation ou ligne refusée :
 *  tout est remis comme avant (tout ou rien).
 * --------------------------------------------------------------------- */
function importDemo(action, d, codeAdmin) {
  var type = d.type;
  var champsDe = {
    AGENTS: ['code', 'nom', 'role', 'etablissements', 'telephone', 'actif', 'typeService', 'service'],
    ETABLISSEMENTS: ['code', 'nom', 'district', 'region', 'type', 'typesService', 'actif'],
    TYPES_SERVICE: ['code', 'nom', 'ordre', 'description', 'actif'],
    SERVICES: ['etablissements', 'typeService', 'code', 'nom', 'ordre', 'actif'],
    QUESTIONS: ['code', 'typeService', 'sousSection', 'ordre', 'libelle', 'type', 'choix', 'obligatoire', 'commentaire', 'afficherSi',
                'reponseAttendue', 'aide', 'min', 'max', 'actif', 'messageErreur', 'obligatoireSi', 'format'],
    CONTROLES: ['regle', 'message', 'actif', 'niveau'], ALERTES: ['question', 'condition', 'niveau', 'message', 'actif', 'suivi'],
    INDICATEURS: ['code', 'famille', 'libelle', 'type', 'numerateur', 'denominateur', 'ordre', 'actif'],
    FICHES: ['date', 'etab', 'typeService', 'service', 'agent'].concat(CONFIG_DEMO.questions.map(function (q) { return q.id; }))
  };
  if (!champsDe[type]) return { ok: false, erreur: 'Import impossible pour : ' + type };
  if (action === 'adminModeleImport') return { ok: true, titres: champsDe[type], champs: champsDe[type] };
  referentielDemo('adminListerReferentiel', { type: 'TYPES_SERVICE' });   // REF_DEMO prêt
  var sauvegarde = JSON.stringify({ ref: REF_DEMO, config: CONFIG_DEMO, agents: AGENTS_DEMO, fiches: lireLocal('fiches', {}) });
  var oui = function (x, defaut) { return String(x).trim() === '' ? defaut : /^(OUI|O|1|VRAI|X)$/i.test(String(x).trim()); };
  var resultats = [], pins = [];
  d.lignes.forEach(function (b, i) {
    var numero = i + 2, r;
    if (type === 'AGENTS') {
      var existant = b.code ? AGENTS_DEMO[String(b.code).toUpperCase()] : null;
      var liste = adminDemo('adminListerAgents', {}, codeAdmin).agents;
      var a = Object.assign({}, existant ? liste.filter(function (x) { return x.code === existant.code; })[0] : { ligne: 0, role: 'AGENT', actif: true, etablissements: [] },
        { code: String(b.code || '').toUpperCase() || ('A' + ('00' + (liste.length + 1)).slice(-3)) });
      Object.keys(b).forEach(function (k) { if (existant && String(b[k]).trim() === '') delete b[k]; });   // case vide = valeur gardée
      ['nom', 'telephone'].forEach(function (k) { if (k in b) a[k] = String(b[k]); });
      if ('role' in b) a.role = String(b.role).toUpperCase();
      if ('etablissements' in b) a.etablissements = String(b.etablissements).split(';').map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean);
      if ('actif' in b) a.actif = oui(b.actif, true);
      if (['AGENT', 'SUPERVISEUR', 'ADMIN'].indexOf(a.role) < 0) { resultats.push({ numero: numero, erreur: 'Rôle inconnu : ' + a.role }); return; }
      r = adminDemo('adminEnregistrerAgent', { agent: a }, codeAdmin);
      if (r.pinProvisoire) pins.push({ code: a.code, nom: a.nom, pin: r.pinProvisoire });
      resultats.push(r.ok ? { numero: numero, action: existant ? 'modification' : 'ajout', code: a.code } : { numero: numero, erreur: r.erreur });
      return;
    }
    if (type === 'FICHES') {
      var typeService = CONFIG_DEMO.typesService.filter(function (s) { return s.code === String(b.typeService || '').toUpperCase(); })[0];
      var etab = CONFIG_DEMO.etablissements.filter(function (e) { return e.code === String(b.etab || '').toUpperCase(); })[0];
      var date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) ? String(b.date)
        : (String(b.date).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) ? String(b.date).replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, function (x, j, m, a) { return a + '-' + ('0' + m).slice(-2) + '-' + ('0' + j).slice(-2); }) : '');
      if (!date) { resultats.push({ numero: numero, erreur: 'Date illisible' }); return; }
      if (!etab || !typeService) { resultats.push({ numero: numero, erreur: 'Établissement ou type de service inconnu' }); return; }
      var reponses = {};
      CONFIG_DEMO.questions.forEach(function (q) {
        var x = String(b[q.id] === undefined ? '' : b[q.id]).trim();
        if (x === '' || q.typeService !== typeService.code) return;
        reponses[q.id] = q.type === 'NOMBRE' ? { valeur: Number(x.replace(',', '.')) } : { valeur: x.toUpperCase() === 'OUI' || x.toUpperCase() === 'NON' ? x.toUpperCase() : x };
      });
      var agent = AGENTS_DEMO[String(b.agent || codeAdmin).toUpperCase()] || AGENTS_DEMO[codeAdmin];
      enregistrerFicheLocale({ id: 'IMP-' + Date.now() + '-' + i, dateVisite: date, etabCode: etab.code, etabNom: etab.nom, typeServiceCode: typeService.code,
        typeServiceNom: typeService.nom, serviceCode: '', serviceNom: '', agentCode: agent.code, agentNom: agent.nom,
        creeLe: new Date().toISOString(), modifieLe: new Date().toISOString(), statut: 'VALIDEE', etatEnvoi: 'envoyee', reponses: reponses });
      resultats.push({ numero: numero, action: 'ajout' });
      return;
    }
    // Rubriques de la console : ligne existante (même code) = modification des colonnes présentes
    var lignes = REF_DEMO[type];
    var cle = function (x) { return type === 'SERVICES' ? x.typeService + '|' + x.code : x.code; };
    var v = {};
    Object.keys(b).forEach(function (k) { if (String(b[k]).trim() !== '') v[k] = b[k]; });   // case vide = valeur actuelle gardée
    ['code', 'typeService', 'type', 'niveau', 'question'].forEach(function (k) { if (k in v) v[k] = String(v[k]).toUpperCase(); });
    ['actif', 'obligatoire', 'commentaire'].forEach(function (k) { if (k in v) v[k] = oui(v[k], k === 'actif'); });
    ['etablissements', 'typesService'].forEach(function (k) { if (k in v) v[k] = String(v[k]).split(';').map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean); });
    var index = (type === 'CONTROLES' || type === 'ALERTES') ? -1 : lignes.findIndex(function (x) { return cle(x) === cle(v); });
    var valeurs = index >= 0 ? Object.assign({}, lignes[index], v) : Object.assign({ actif: true }, v);
    if (index >= 0 && JSON.stringify(valeurs) === JSON.stringify(lignes[index])) { resultats.push({ numero: numero, action: 'inchangé' }); return; }
    r = referentielDemo('adminEnregistrerReferentiel', { type: type, ligne: index >= 0 ? index + 2 : 0, valeurs: valeurs });
    resultats.push(r.ok ? { numero: numero, action: index >= 0 ? 'modification' : 'ajout' } : { numero: numero, erreur: r.erreur });
  });
  var refusees = resultats.filter(function (x) { return x.erreur; }).length;
  var compte = function (a) { return resultats.filter(function (x) { return x.action === a; }).length; };
  var bilan = { ok: true, resultats: resultats, refusees: refusees, ajouts: compte('ajout'), modifications: compte('modification'),
                simulation: d.simulation !== false, ecrit: d.simulation === false && refusees === 0 };
  if (!bilan.ecrit) {
    // Simulation ou refus : on remet tout comme avant
    var avant = JSON.parse(sauvegarde);
    REF_DEMO = avant.ref; CONFIG_DEMO = avant.config; ecrireLocal('fiches', avant.fiches);
    Object.keys(AGENTS_DEMO).forEach(function (k) { delete AGENTS_DEMO[k]; }); Object.assign(AGENTS_DEMO, avant.agents);
  } else {
    bilan.pins = pins;
    bilan.config = JSON.parse(JSON.stringify(CONFIG_DEMO));
  }
  return bilan;
}
