import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { RefreshCw, Plus, Search, BookOpen, Bus, Utensils, Package, Wrench, Users, HeartPulse, ShieldCheck, Bell, ClipboardList, BedDouble, DoorOpen } from 'lucide-react';

type Field = { name: string; label: string; type?: 'text' | 'number' | 'date' | 'email' | 'textarea' | 'select'; required?: boolean; options?: { value: string; label: string }[] };
type ModuleConfig = { id: string; title: string; description: string; endpoint: string; fields: Field[]; summary: string[]; icon: React.ComponentType<any> };

const modules: ModuleConfig[] = [
  { id: 'admissions', title: 'Admissions', description: 'Demandes, suivi des dossiers et décisions d’inscription.', endpoint: '/operations/admissions', icon: ClipboardList, summary: ['candidateFirstName', 'candidateLastName', 'parentPhone', 'status'], fields: [
    { name: 'candidateFirstName', label: 'Prénom du candidat' }, { name: 'candidateLastName', label: 'Nom du candidat' }, { name: 'birthDate', label: 'Date de naissance', type: 'date' }, { name: 'gender', label: 'Sexe', type: 'select', options: [{ value: 'M', label: 'Masculin' }, { value: 'F', label: 'Féminin' }, { value: 'OTHER', label: 'Autre' }] }, { name: 'targetClassId', label: 'Classe souhaitée', required: false }, { name: 'parentName', label: 'Nom du parent' }, { name: 'parentEmail', label: 'Courriel du parent', type: 'email' }, { name: 'parentPhone', label: 'Téléphone du parent' }, { name: 'notes', label: 'Notes', type: 'textarea', required: false },
  ] },
  { id: 'library', title: 'Bibliothèque', description: 'Catalogue des livres et gestion des exemplaires.', endpoint: '/operations/library/books', icon: BookOpen, summary: ['title', 'author', 'category', 'availableCopies'], fields: [
    { name: 'title', label: 'Titre du livre' }, { name: 'author', label: 'Auteur' }, { name: 'category', label: 'Catégorie' }, { name: 'totalCopies', label: 'Nombre d’exemplaires', type: 'number' }, { name: 'isbn', label: 'ISBN', required: false }, { name: 'location', label: 'Emplacement', required: false },
  ] },
  { id: 'transport', title: 'Transport scolaire', description: 'Véhicules, chauffeurs et capacité de transport.', endpoint: '/operations/transport/vehicles', icon: Bus, summary: ['plateNumber', 'model', 'driverName', 'capacity'], fields: [
    { name: 'plateNumber', label: 'Plaque d’immatriculation' }, { name: 'model', label: 'Modèle du véhicule' }, { name: 'capacity', label: 'Capacité', type: 'number' }, { name: 'driverName', label: 'Nom du chauffeur' }, { name: 'driverPhone', label: 'Téléphone du chauffeur' },
  ] },
  { id: 'boardingRooms', title: 'Internat — Chambres', description: 'Créer les chambres, définir leur capacité et suivre les lits disponibles.', endpoint: '/operations/boarding/rooms', icon: DoorOpen, summary: ['code', 'name', 'capacity', 'occupiedBeds', 'availableBeds'], fields: [
    { name: 'code', label: 'Code de chambre' }, { name: 'name', label: 'Nom de la chambre' }, { name: 'building', label: 'Bâtiment', required: false }, { name: 'floor', label: 'Étage', required: false }, { name: 'capacity', label: 'Nombre de lits', type: 'number' }, { name: 'genderPolicy', label: 'Politique d’occupation', type: 'select', options: [{ value: 'MIXED', label: 'Mixte' }, { value: 'BOYS', label: 'Garçons' }, { value: 'GIRLS', label: 'Filles' }] }, { name: 'notes', label: 'Notes', type: 'textarea', required: false },
  ] },
  { id: 'boardingAssignments', title: 'Internat — Affectations', description: 'Attribuer un élève à une chambre et suivre les entrées et sorties.', endpoint: '/operations/boarding/assignments', icon: BedDouble, summary: ['studentFirstName', 'studentLastName', 'studentMatricule', 'roomCode', 'bedLabel', 'startDate', 'status'], fields: [
    { name: 'studentId', label: 'Élève à héberger' }, { name: 'roomId', label: 'Chambre disponible' }, { name: 'bedLabel', label: 'Numéro du lit', required: false }, { name: 'startDate', label: 'Date d’entrée', type: 'date' }, { name: 'notes', label: 'Notes', type: 'textarea', required: false },
  ] },
  { id: 'canteen', title: 'Cantine', description: 'Menus hebdomadaires et informations sur les allergènes.', endpoint: '/operations/canteen/menus', icon: Utensils, summary: ['weekDate', 'dayOfWeek', 'mealDescription', 'allergens'], fields: [
    { name: 'weekDate', label: 'Début de semaine', type: 'date' }, { name: 'dayOfWeek', label: 'Jour', type: 'select', options: [{ value: '1', label: 'Lundi' }, { value: '2', label: 'Mardi' }, { value: '3', label: 'Mercredi' }, { value: '4', label: 'Jeudi' }, { value: '5', label: 'Vendredi' }] }, { name: 'mealDescription', label: 'Menu du jour', type: 'textarea' }, { name: 'allergens', label: 'Allergènes', required: false },
  ] },
  { id: 'inventory', title: 'Inventaire', description: 'Matériel, fournitures, quantités et seuils de réapprovisionnement.', endpoint: '/operations/inventory/items', icon: Package, summary: ['code', 'name', 'category', 'quantity', 'unit', 'minThreshold', 'unitValue'], fields: [
    { name: 'code', label: 'Code article' }, { name: 'name', label: 'Nom de l’article' }, { name: 'category', label: 'Catégorie' }, { name: 'quantity', label: 'Quantité initiale', type: 'number' }, { name: 'unit', label: 'Unité', required: false }, { name: 'minThreshold', label: 'Seuil minimum', type: 'number', required: false }, { name: 'unitValue', label: 'Valeur unitaire', type: 'number', required: false },
  ] },
  { id: 'maintenance', title: 'Maintenance', description: 'Incidents, réparations et suivi des interventions.', endpoint: '/operations/maintenance', icon: Wrench, summary: ['title', 'asset', 'assetType', 'priority', 'status', 'assigneeName', 'dueDate', 'cost', 'actualCost'], fields: [
    { name: 'title', label: 'Objet de l’intervention' }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'asset', label: 'Nom de la salle ou de l’équipement' }, { name: 'assetType', label: 'Type de bien', type: 'select', options: [{ value: 'EQUIPMENT', label: 'Équipement' }, { value: 'ROOM', label: 'Salle / local' }, { value: 'BUILDING', label: 'Bâtiment' }, { value: 'OTHER', label: 'Autre' }] }, { name: 'priority', label: 'Priorité', type: 'select', options: [{ value: 'LOW', label: 'Faible' }, { value: 'MEDIUM', label: 'Moyenne' }, { value: 'HIGH', label: 'Élevée' }, { value: 'URGENT', label: 'Urgente' }] }, { name: 'assignedToUserId', label: 'Responsable du personnel', required: false }, { name: 'dueDate', label: 'Échéance souhaitée', type: 'date', required: false }, { name: 'cost', label: 'Coût estimé', type: 'number', required: false },
  ] },
  { id: 'hr', title: 'Ressources humaines', description: 'Dossiers du personnel, contrats, congés et paie.', endpoint: '/operations/hr/employees', icon: Users, summary: ['matricule', 'department', 'position', 'status'], fields: [
    { name: 'userId', label: 'Compte du membre du personnel' }, { name: 'matricule', label: 'Matricule du personnel' }, { name: 'department', label: 'Service' }, { name: 'position', label: 'Fonction' }, { name: 'hireDate', label: 'Date d’embauche', type: 'date' }, { name: 'baseSalary', label: 'Salaire de base', type: 'number' },
  ] },
  { id: 'health', title: 'Santé des élèves', description: 'Dossiers médicaux confidentiels, historique des modifications et vérification périodique.', endpoint: '/operations/health', icon: HeartPulse, summary: ['studentName', 'matricule', 'bloodGroup', 'hasAllergies', 'updatedAt', 'reviewedAt'], fields: [
    { name: 'studentId', label: 'Élève' },
    { name: 'bloodGroup', label: 'Groupe sanguin', type: 'select', required: false, options: [{ value: 'A+', label: 'A+' }, { value: 'A-', label: 'A-' }, { value: 'B+', label: 'B+' }, { value: 'B-', label: 'B-' }, { value: 'AB+', label: 'AB+' }, { value: 'AB-', label: 'AB-' }, { value: 'O+', label: 'O+' }, { value: 'O-', label: 'O-' }, { value: 'UNKNOWN', label: 'Inconnu' }] },
    { name: 'allergies', label: 'Allergies et réactions connues', type: 'textarea', required: false },
    { name: 'emergencyInstructions', label: 'Consignes d’urgence', type: 'textarea', required: false },
    { name: 'medicalNotes', label: 'Notes médicales confidentielles', type: 'textarea', required: false },
  ] },
  { id: 'discipline', title: 'Vie scolaire & discipline', description: 'Signalements confidentiels, suivi des mesures et clôture contrôlée des incidents.', endpoint: '/operations/discipline', icon: ShieldCheck, summary: ['studentFirstName', 'studentLastName', 'incidentDate', 'incidentType', 'severity', 'status'], fields: [
    { name: 'studentId', label: 'Élève' },
    { name: 'incidentDate', label: 'Date de l’incident', type: 'date' },
    { name: 'incidentType', label: 'Catégorie', type: 'select', options: [{ value: 'BEHAVIOR', label: 'Comportement' }, { value: 'ATTENDANCE', label: 'Assiduité' }, { value: 'SAFETY', label: 'Sécurité / protection' }, { value: 'PROPERTY', label: 'Dégradation matérielle' }, { value: 'ACADEMIC', label: 'Vie académique' }, { value: 'OTHER', label: 'Autre' }] },
    { name: 'description', label: 'Description factuelle', type: 'textarea' },
    { name: 'severity', label: 'Gravité', type: 'select', options: [{ value: 'MINOR', label: 'Mineure' }, { value: 'MODERATE', label: 'Modérée' }, { value: 'MAJOR', label: 'Majeure' }, { value: 'CRITICAL', label: 'Critique' }] },
    { name: 'assignedToUserId', label: 'Responsable du suivi', required: false },
    { name: 'sanction', label: 'Mesure initiale prise', type: 'textarea', required: false },
  ] },
  { id: 'notifications', title: 'Annonces & notifications', description: 'Annonces ciblées par rôle avec suivi des destinataires et respect des préférences individuelles.', endpoint: '/operations/notifications/sent', icon: Bell, summary: ['title', 'type', 'recipientName', 'recipientRole', 'isRead', 'createdAt'], fields: [
    { name: 'title', label: 'Titre' }, { name: 'body', label: 'Message', type: 'textarea' }, { name: 'type', label: 'Type', type: 'select', options: [{ value: 'ANNOUNCEMENT', label: 'Annonce' }, { value: 'ATTENDANCE', label: 'Présence' }, { value: 'GRADE', label: 'Notes' }, { value: 'MESSAGE', label: 'Message' }, { value: 'PAYMENT', label: 'Paiement' }, { value: 'ASSIGNMENT', label: 'Devoir' }] }, { name: 'targetRole', label: 'Destinataires (laisser vide pour tout l’établissement)', type: 'select', required: false, options: [{ value: 'DIRECTION', label: 'Direction' }, { value: 'ADMINISTRATION', label: 'Administration' }, { value: 'COMPTABILITE', label: 'Comptabilité' }, { value: 'RH', label: 'Ressources humaines' }, { value: 'SERVICES_SCOLAIRES', label: 'Services scolaires' }, { value: 'PROFESSEUR', label: 'Professeurs' }, { value: 'ELEVE', label: 'Élèves' }, { value: 'PARENT', label: 'Parents' }] }, { name: 'link', label: 'Lien interne', required: false },
  ] },
];

const labels: Record<string, string> = {
  candidateFirstName: 'Prénom', candidateLastName: 'Nom', parentPhone: 'Téléphone parent', status: 'Statut',
  title: 'Titre', author: 'Auteur', category: 'Catégorie', availableCopies: 'Disponibles',
  plateNumber: 'Plaque', model: 'Modèle', driverName: 'Chauffeur', capacity: 'Places', occupiedBeds: 'Lits occupés', availableBeds: 'Lits disponibles', roomCode: 'Chambre', bedLabel: 'Lit', startDate: 'Date d’entrée', studentFirstName: 'Prénom élève', studentLastName: 'Nom élève', studentMatricule: 'Matricule élève', routeName: 'Itinéraire',
  weekDate: 'Semaine', dayOfWeek: 'Jour', mealDescription: 'Menu', allergens: 'Allergènes',
  code: 'Code', name: 'Nom', quantity: 'Quantité', unit: 'Unité', minThreshold: 'Seuil minimum', unitValue: 'Valeur unitaire', lowStock: 'Alerte de stock', asset: 'Équipement', priority: 'Priorité',
  matricule: 'Matricule', department: 'Service', position: 'Fonction', studentId: 'Élève',
  bloodGroup: 'Groupe sanguin', allergies: 'Allergies', hasAllergies: 'Allergies déclarées', studentName: 'Élève', reviewedAt: 'Dernière vérification', incidentDate: 'Date', incidentType: 'Catégorie', severity: 'Gravité', assignedToUserId: 'Responsable du suivi',
  type: 'Type', isRead: 'Lu', createdAt: 'Créé le', updatedAt: 'Mis à jour',
  bookId: 'Livre', borrowerUserId: 'Compte emprunteur', borrowDate: 'Date d’emprunt', dueDate: 'Retour prévu',
  stops: 'Arrêts', scheduleTime: 'Horaire', vehicleId: 'Véhicule', routeId: 'Itinéraire',
  itemName: 'Article', itemId: 'Article', transactionType: 'Mouvement', date: 'Date', reference: 'Référence', notes: 'Notes',
  planType: 'Formule', validUntil: 'Valable jusqu’au', employeeId: 'Employé', employeeName: 'Employé', employeeMatricule: 'Matricule', contractType: 'Contrat',
  endDate: 'Fin', period: 'Période', baseSalary: 'Salaire de base', allowances: 'Indemnités',
  deductions: 'Déductions', netSalary: 'Net à payer', paymentDate: 'Date de paiement', leaveType: 'Type de congé', reason: 'Motif',
};

const formGuidance: Record<string, { title: string; description: string }> = {
  admissions: { title: 'Construire un dossier de candidature', description: 'Saisissez l’identité du candidat et les coordonnées du responsable légal. La classe souhaitée sert à orienter l’étude du dossier ; elle ne confirme pas encore l’inscription.' },
  library: { title: 'Enregistrer un ouvrage au catalogue', description: 'Décrivez le livre et le nombre d’exemplaires physiques. Les prêts seront ensuite suivis séparément par exemplaire et par emprunteur.' },
  transport: { title: 'Enregistrer un véhicule scolaire', description: 'Renseignez l’identification, la capacité et le conducteur responsable. Seuls les véhicules actifs peuvent être affectés aux itinéraires.' },
  boardingRooms: { title: 'Créer une chambre d’internat', description: 'Définissez le nombre de lits et la politique d’occupation. Les affectations ne pourront utiliser que les lits réellement disponibles.' },
  boardingAssignments: { title: 'Affecter un élève à l’internat', description: 'Choisissez l’élève, puis une chambre compatible avec sa politique d’occupation et disposant d’un lit libre.' },
  canteen: { title: 'Publier un menu journalier', description: 'Décrivez le repas du jour et indiquez précisément les allergènes pour permettre aux familles et aux services scolaires de vérifier le menu.' },
  inventory: { title: 'Créer une fiche d’article', description: 'Identifiez le matériel, son unité de suivi, son stock initial et le seuil qui déclenchera une alerte de réapprovisionnement.' },
  maintenance: { title: 'Ouvrir une intervention de maintenance', description: 'Décrivez le problème constaté, son emplacement, son urgence et la personne chargée du suivi. Le coût indiqué est une estimation initiale.' },
  hr: { title: 'Créer un dossier professionnel', description: 'Reliez le dossier à un compte existant, puis renseignez le matricule, le service, la fonction, la date d’embauche et la rémunération de base.' },
  health: { title: 'Mettre à jour un dossier médical confidentiel', description: 'Ces informations sont sensibles. Ne saisissez que les éléments utiles à la sécurité de l’élève et aux interventions d’urgence.' },
  discipline: { title: 'Consigner un incident de vie scolaire', description: 'Décrivez des faits observables, sans jugement personnel. Le responsable du suivi et la mesure prise pourront être documentés dans l’historique.' },
  notifications: { title: 'Préparer une communication ciblée', description: 'Rédigez un message compréhensible et choisissez précisément les destinataires. Laisser la cible vide diffuse l’annonce à tout l’établissement.' },
};

const workflowGuidance: Record<string, { title: string; description: string }> = {
  'library:loans': { title: 'Enregistrer un prêt', description: 'Sélectionnez un ouvrage disponible et la personne qui l’emprunte. La date de retour doit être postérieure ou égale à la date d’emprunt.' },
  'transport:routes': { title: 'Définir un itinéraire', description: 'Saisissez les arrêts dans leur ordre de passage, l’horaire de service et, si nécessaire, le véhicule affecté.' },
  'transport:assignments': { title: 'Inscrire un élève sur un itinéraire', description: 'L’affectation relie un élève inscrit à un itinéraire actif. Vérifiez la disponibilité avant de confirmer.' },
  'canteen:subscriptions': { title: 'Activer un abonnement de cantine', description: 'Choisissez l’élève, la formule et sa date de fin de validité pour encadrer l’accès aux repas.' },
  'inventory:transactions': { title: 'Tracer un mouvement de stock', description: 'Une entrée augmente le stock, une sortie le diminue et un ajustement remplace le stock par la quantité réellement constatée.' },
  'hr:contracts': { title: 'Établir un contrat de travail', description: 'Reliez le contrat à un dossier employé actif et définissez les dates ainsi que les conditions applicables.' },
  'hr:leaves': { title: 'Enregistrer une demande de congé', description: 'Choisissez le type de congé, les dates et le motif. La Direction pourra ensuite approuver ou refuser la demande.' },
  'hr:payroll': { title: 'Préparer une fiche de paie', description: 'Sélectionnez l’employé et la période. Le net estimé est calculé à partir du salaire de base, des indemnités et des déductions.' },
};

const moduleReadPermissions: Record<string, string> = {
  admissions: 'admissions.read',
  library: 'library.read',
  transport: 'transport.read',
  boardingRooms: 'boarding.read',
  boardingAssignments: 'boarding.read',
  canteen: 'canteen.read',
  inventory: 'inventory.read',
  maintenance: 'maintenance.read',
  hr: 'hr.records.read',
  health: 'student.health.read',
  discipline: 'student.discipline.read',
  notifications: 'notifications.manage',
};

const moduleManagePermissions: Record<string, string[]> = {
  admissions: ['admissions.manage'],
  library: ['library.manage'],
  transport: ['transport.manage'],
  boardingRooms: ['boarding.manage'],
  boardingAssignments: ['boarding.manage'],
  canteen: ['canteen.manage'],
  inventory: ['inventory.manage'],
  maintenance: ['maintenance.manage'],
  hr: ['hr.records.manage'],
  health: ['student.health.manage'],
  discipline: ['student.discipline.manage'],
  notifications: ['notifications.manage'],
};


type WorkflowConfig = { id: string; title: string; endpoint: string; fields: Field[]; summary: string[] };
const workflows: Record<string, WorkflowConfig[]> = {
  library: [{ id: 'loans', title: 'Prêts et retours', endpoint: '/operations/library/loans', summary: ['bookId', 'borrowerUserId', 'borrowDate', 'dueDate', 'status'], fields: [
    { name: 'bookId', label: 'Livre à emprunter' }, { name: 'borrowerUserId', label: 'Emprunteur' }, { name: 'borrowDate', label: 'Date d’emprunt', type: 'date', required: false }, { name: 'dueDate', label: 'Date de retour prévue', type: 'date' },
  ] }],
  transport: [
    { id: 'routes', title: 'Itinéraires', endpoint: '/operations/transport/routes', summary: ['name', 'stops', 'scheduleTime', 'vehicleId'], fields: [
      { name: 'name', label: 'Nom de l’itinéraire' }, { name: 'stops', label: 'Arrêts (ordre de passage)', type: 'textarea' }, { name: 'scheduleTime', label: 'Horaire' }, { name: 'vehicleId', label: 'Véhicule associé', required: false },
    ] },
    { id: 'assignments', title: 'Affectations des élèves', endpoint: '/operations/transport/assignments', summary: ['studentFirstName', 'studentLastName', 'studentMatricule', 'routeName', 'status'], fields: [
      { name: 'studentId', label: 'Élève concerné' }, { name: 'routeId', label: 'Itinéraire à attribuer' },
    ] },
  ],
  canteen: [{ id: 'subscriptions', title: 'Abonnements cantine', endpoint: '/operations/canteen/subscriptions', summary: ['studentId', 'planType', 'validUntil', 'status'], fields: [
    { name: 'studentId', label: 'Élève concerné' }, { name: 'planType', label: 'Formule', type: 'select', options: [{ value: 'DAILY', label: 'Journalière' }, { value: 'MONTHLY', label: 'Mensuelle' }, { value: 'ANNUAL', label: 'Annuelle' }] }, { name: 'validUntil', label: 'Valable jusqu’au', type: 'date' },
  ] }],
  inventory: [{ id: 'transactions', title: 'Mouvements de stock', endpoint: '/operations/inventory/transactions', summary: ['itemName', 'transactionType', 'quantity', 'date', 'reference', 'notes'], fields: [
    { name: 'itemId', label: 'Article' }, { name: 'transactionType', label: 'Type de mouvement', type: 'select', options: [{ value: 'ENTRY', label: 'Entrée' }, { value: 'EXIT', label: 'Sortie' }, { value: 'ADJUSTMENT', label: 'Ajustement du stock' }] }, { name: 'quantity', label: 'Quantité', type: 'number' }, { name: 'date', label: 'Date', type: 'date', required: false }, { name: 'reference', label: 'Référence', required: false }, { name: 'notes', label: 'Notes', type: 'textarea', required: false },
  ] }],
  hr: [
    { id: 'contracts', title: 'Contrats', endpoint: '/operations/hr/contracts', summary: ['employeeName', 'employeeMatricule', 'contractType', 'startDate', 'endDate', 'status'], fields: [
      { name: 'employeeId', label: 'Employé concerné' }, { name: 'contractType', label: 'Type de contrat', type: 'select', options: [{ value: 'CDI', label: 'CDI' }, { value: 'CDD', label: 'CDD' }, { value: 'VACATION', label: 'Vacation' }] }, { name: 'startDate', label: 'Date de début', type: 'date' }, { name: 'endDate', label: 'Date de fin', type: 'date', required: false }, { name: 'terms', label: 'Conditions', type: 'textarea', required: false },
    ] },
    { id: 'leaves', title: 'Congés', endpoint: '/operations/hr/leaves', summary: ['employeeName', 'employeeMatricule', 'leaveType', 'startDate', 'endDate', 'status'], fields: [
      { name: 'employeeId', label: 'Employé concerné' }, { name: 'leaveType', label: 'Type de congé', type: 'select', options: [{ value: 'ANNUAL', label: 'Annuel' }, { value: 'SICK', label: 'Maladie' }, { value: 'MATERNITY', label: 'Maternité' }, { value: 'SPECIAL', label: 'Spécial' }] }, { name: 'startDate', label: 'Début', type: 'date' }, { name: 'endDate', label: 'Fin', type: 'date' }, { name: 'reason', label: 'Motif', type: 'textarea' },
    ] },
    { id: 'payroll', title: 'Paie', endpoint: '/operations/hr/payroll', summary: ['employeeName', 'employeeMatricule', 'period', 'baseSalary', 'allowances', 'deductions', 'netSalary', 'status', 'paymentDate'], fields: [
      { name: 'employeeId', label: 'Employé concerné' }, { name: 'period', label: 'Période (AAAA-MM)' }, { name: 'baseSalary', label: 'Salaire de base', type: 'number', required: false }, { name: 'allowances', label: 'Indemnités', type: 'number', required: false }, { name: 'deductions', label: 'Déductions', type: 'number', required: false },
    ] },
  ],
};

const SchoolOperations: React.FC<{ initialModuleId?: string }> = ({ initialModuleId }) => {
  const { showToast } = useToast();
  const { language } = useLanguage();
  const { user, organization } = useAuth();
  const [activeId, setActiveId] = useState(initialModuleId || 'admissions');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const [boardingStudents, setBoardingStudents] = useState<any[]>([]);
  const [boardingRooms, setBoardingRooms] = useState<any[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Record<string, string>>({});
  const [workflowId, setWorkflowId] = useState('');
  const [workflowRows, setWorkflowRows] = useState<any[]>([]);
  const [workflowForm, setWorkflowForm] = useState<Record<string, string>>({});
  const [workflowLoading, setWorkflowLoading] = useState(false);
  const [workflowSaving, setWorkflowSaving] = useState(false);
  const [libraryBorrowers, setLibraryBorrowers] = useState<any[]>([]);
  const [transportStudents, setTransportStudents] = useState<any[]>([]);
  const [transportRoutes, setTransportRoutes] = useState<any[]>([]);
  const [canteenStudents, setCanteenStudents] = useState<any[]>([]);
  const [healthStudents, setHealthStudents] = useState<any[]>([]);
  const [healthDetails, setHealthDetails] = useState<Record<string, any>>({});
  const [healthEvents, setHealthEvents] = useState<Record<string, any[]>>({});
  const [disciplineStudents, setDisciplineStudents] = useState<any[]>([]);
  const [disciplineStaff, setDisciplineStaff] = useState<any[]>([]);
  const [disciplineDetails, setDisciplineDetails] = useState<Record<string, any>>({});
  const [disciplineEvents, setDisciplineEvents] = useState<Record<string, any[]>>({});
  const [disciplineResolutionDrafts, setDisciplineResolutionDrafts] = useState<Record<string, string>>({});
  const [hrUsers, setHrUsers] = useState<any[]>([]);
  const [payrollEmployees, setPayrollEmployees] = useState<any[]>([]);
  const [maintenanceStaff, setMaintenanceStaff] = useState<any[]>([]);
  const [maintenanceCostDrafts, setMaintenanceCostDrafts] = useState<Record<string, string>>({});
  const [maintenanceEvents, setMaintenanceEvents] = useState<Record<string, any[]>>({});
  const [admissionClasses, setAdmissionClasses] = useState<any[]>([]);
  const [admissionDocumentsById, setAdmissionDocumentsById] = useState<Record<string, any[]>>({});
  const [admissionDocumentsOpen, setAdmissionDocumentsOpen] = useState<Record<string, boolean>>({});


  const activeWorkflows = (workflows[activeId] || []).filter(item => item.id !== 'payroll' || permissions.includes('hr.payroll.read'));
  const activeWorkflow = activeWorkflows.find(item => item.id === workflowId) || activeWorkflows[0];
  const selectedBoardingStudent = boardingStudents.find(student => student.id === form.studentId);
  const compatibleBoardingRooms = boardingRooms.filter(room =>
    room.genderPolicy === 'MIXED' ||
    (selectedBoardingStudent?.gender === 'M' && room.genderPolicy === 'BOYS') ||
    (selectedBoardingStudent?.gender === 'F' && room.genderPolicy === 'GIRLS')
  );
  const selectedInventoryItem = rows.find(item => item.id === workflowForm.itemId);
  const inventoryQuantity = Number(workflowForm.quantity) || 0;
  const inventoryAfter = workflowForm.transactionType === 'ENTRY'
    ? Number(selectedInventoryItem?.quantity || 0) + inventoryQuantity
    : workflowForm.transactionType === 'EXIT'
      ? Number(selectedInventoryItem?.quantity || 0) - inventoryQuantity
      : inventoryQuantity;
  const inventoryExitExceedsStock = activeId === 'inventory' && activeWorkflow?.id === 'transactions' &&
    workflowForm.transactionType === 'EXIT' && inventoryQuantity > Number(selectedInventoryItem?.quantity || 0);
  const payrollNetPreview = (Number(workflowForm.baseSalary) || 0) + (Number(workflowForm.allowances) || 0) - (Number(workflowForm.deductions) || 0);
  const visibleModules = useMemo(
    () => modules.filter((module) => {
      const required = moduleReadPermissions[module.id];
      return Boolean(required && permissions.includes(required));
    }),
    [permissions],
  );
  const active = useMemo(() => visibleModules.find(m => m.id === activeId) || visibleModules[0], [activeId, visibleModules]);
  const canManage = Boolean(active && (
    moduleManagePermissions[active.id] &&
    moduleManagePermissions[active.id].every((permission) => permissions.includes(permission))
  ));
  const canManageWorkflow = Boolean(activeWorkflow && (activeWorkflow.id === 'payroll' ? permissions.includes('hr.payroll.manage') : canManage));

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); })
      .finally(() => { if (!cancelled) setPermissionsLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (initialModuleId && visibleModules.some((module) => module.id === initialModuleId)) setActiveId(initialModuleId);
  }, [initialModuleId, visibleModules]);
  useEffect(() => {
    if (!initialModuleId && visibleModules.length > 0 && !visibleModules.some((module) => module.id === activeId)) {
      setActiveId(visibleModules[0].id);
    }
  }, [activeId, visibleModules, initialModuleId]);
  useEffect(() => {
    if (activeId !== 'boardingAssignments') return;
    let cancelled = false;
    Promise.all([
      apiFetch<any[]>('/operations/boarding/students'),
      apiFetch<any[]>('/operations/boarding/rooms'),
    ]).then(([studentRows, roomRows]) => {
      if (cancelled) return;
      setBoardingStudents(Array.isArray(studentRows) ? studentRows : []);
      setBoardingRooms(Array.isArray(roomRows) ? roomRows.filter((room) => room.status === 'ACTIVE' && room.availableBeds > 0) : []);
    }).catch((error: any) => {
      if (!cancelled) showToast(error?.message || 'Impossible de charger les élèves et chambres.', 'error');
    });
    return () => { cancelled = true; };
  }, [activeId, showToast]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (!active) { setRows([]); return; }
      const data = await apiFetch<any[]>(active.endpoint);
      setRows(Array.isArray(data) ? data : []);
    } catch (error: any) {
      setRows([]);
      showToast(error?.message || 'Impossible de charger ce module.', 'error');
    } finally { setLoading(false); }
  }, [active, showToast]);

  useEffect(() => { setForm({}); setShowForm(false); setSearch(''); load(); }, [activeId, load]);
  useEffect(() => { setWorkflowId(''); setWorkflowForm({}); setWorkflowRows([]); }, [activeId]);
  useEffect(() => {
    let cancelled = false;
    const loadLookups = async () => {
      try {
        if (activeId === 'admissions') {
          const data = await apiFetch<any[]>('/operations/admissions/classes');
          if (!cancelled) setAdmissionClasses(Array.isArray(data) ? data : []);
        } else if (activeId === 'library') {
          const data = await apiFetch<any[]>('/operations/library/borrowers');
          if (!cancelled) setLibraryBorrowers(Array.isArray(data) ? data : []);
        } else if (activeId === 'transport') {
          const [studentsData, routesData] = await Promise.all([
            apiFetch<any[]>('/operations/transport/students'),
            apiFetch<any[]>('/operations/transport/routes'),
          ]);
          if (!cancelled) {
            setTransportStudents(Array.isArray(studentsData) ? studentsData : []);
            setTransportRoutes(Array.isArray(routesData) ? routesData.filter((route) => route.status === 'ACTIVE' && (!route.vehicleId || route.vehicleStatus === 'ACTIVE')) : []);
          }
        } else if (activeId === 'canteen') {
          const data = await apiFetch<any[]>('/operations/canteen/students');
          if (!cancelled) setCanteenStudents(Array.isArray(data) ? data : []);
        } else if (activeId === 'health') {
          const data = await apiFetch<any[]>('/operations/health/students');
          if (!cancelled) setHealthStudents(Array.isArray(data) ? data : []);
        } else if (activeId === 'discipline') {
          const [studentData, staffData] = await Promise.all([
            apiFetch<any[]>('/operations/discipline/students'),
            apiFetch<any[]>('/operations/discipline/personnel'),
          ]);
          if (!cancelled) {
            setDisciplineStudents(Array.isArray(studentData) ? studentData : []);
            setDisciplineStaff(Array.isArray(staffData) ? staffData : []);
          }
        } else if (activeId === 'hr') {
          const [data, payrollData] = await Promise.all([
            apiFetch<any[]>('/operations/hr/users'),
            permissions.includes('hr.payroll.read') ? apiFetch<any[]>('/operations/hr/payroll/employees') : Promise.resolve([]),
          ]);
          if (!cancelled) {
            setHrUsers(Array.isArray(data) ? data : []);
            setPayrollEmployees(Array.isArray(payrollData) ? payrollData : []);
          }
        } else if (activeId === 'maintenance') {
          const data = await apiFetch<any[]>('/operations/maintenance/personnel');
          if (!cancelled) setMaintenanceStaff(Array.isArray(data) ? data : []);
        }
      } catch (error: any) {
        if (!cancelled) showToast(error?.message || 'Impossible de charger les listes de référence.', 'error');
      }
    };
    void loadLookups();
    return () => { cancelled = true; };
  }, [activeId, permissions, showToast]);

  const loadWorkflow = useCallback(async () => {
    if (!activeWorkflow) { setWorkflowRows([]); return; }
    setWorkflowLoading(true);
    try {
      const data = await apiFetch<any[]>(activeWorkflow.endpoint);
      setWorkflowRows(Array.isArray(data) ? data : []);
    } catch (error: any) {
      setWorkflowRows([]);
      showToast(error?.message || 'Impossible de charger ce sous-module.', 'error');
    } finally { setWorkflowLoading(false); }
  }, [activeWorkflow, showToast]);
  useEffect(() => { loadWorkflow(); }, [loadWorkflow]);
  const submitWorkflow = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageWorkflow || !activeWorkflow) return;
    setWorkflowSaving(true);
    try {
      const payload = Object.fromEntries(Object.entries(workflowForm).filter(([key, value]) => {
        const field = activeWorkflow.fields.find(item => item.name === key);
        return value.trim() !== '' || field?.required !== false;
      }));
      await apiFetch(activeWorkflow.endpoint, { method: 'POST', body: JSON.stringify(payload) });
      showToast('Opération enregistrée.', 'success');
      setWorkflowForm({});
      await loadWorkflow();
    } catch (error: any) { showToast(error?.message || 'Échec de l’opération.', 'error'); }
    finally { setWorkflowSaving(false); }
  };
  const returnLibraryLoan = async (id: string) => {
    if (!canManageWorkflow || !activeWorkflow) return;
    try {
      await apiFetch(activeWorkflow.endpoint + '/' + encodeURIComponent(id) + '/return', { method: 'POST', body: JSON.stringify({ returnDate: new Date().toISOString().slice(0, 10) }) });
      showToast('Retour du livre enregistré.', 'success');
      await loadWorkflow();
      await load();
    } catch (error: any) { showToast(error?.message || 'Impossible d’enregistrer le retour.', 'error'); }
  };
  const approvePayroll = async (id: string) => {
    if (!canManageWorkflow) return;
    try {
      await apiFetch('/operations/hr/payroll/' + encodeURIComponent(id) + '/approve', { method: 'POST', body: JSON.stringify({}) });
      showToast('Fiche de paie approuvée.', 'success');
      await loadWorkflow();
    } catch (error: any) { showToast(error?.message || 'Impossible d’approuver cette fiche de paie.', 'error'); }
  };

  const decideLeave = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    if (!canManageWorkflow) return;
    try {
      await apiFetch('/operations/hr/leaves/' + encodeURIComponent(id) + '/status', { method: 'PATCH', body: JSON.stringify({ status }) });
      showToast(status === 'APPROVED' ? 'Congé approuvé.' : 'Congé refusé.', 'success');
      await loadWorkflow();
    } catch (error: any) { showToast(error?.message || 'Impossible d’enregistrer la décision.', 'error'); }
  };

  const changeEmployeeStatus = async (id: string, status: 'ACTIVE' | 'SUSPENDED' | 'ENDED') => {
    if (!canManage) return;
    try {
      await apiFetch('/operations/hr/employees/' + encodeURIComponent(id) + '/status', { method: 'PATCH', body: JSON.stringify({ status }) });
      showToast('Statut du dossier employé mis à jour.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Impossible de modifier le statut du dossier.', 'error'); }
  };

  const closeHrContract = async (id: string, status: 'TERMINATED' | 'EXPIRED') => {
    if (!canManageWorkflow) return;
    try {
      await apiFetch('/operations/hr/contracts/' + encodeURIComponent(id) + '/status', { method: 'PATCH', body: JSON.stringify({ status }) });
      showToast(status === 'EXPIRED' ? 'Contrat marqué comme expiré.' : 'Contrat clôturé.', 'success');
      await loadWorkflow();
    } catch (error: any) { showToast(error?.message || 'Impossible de clôturer le contrat.', 'error'); }
  };

  const payPayroll = async (id: string) => {
    if (!canManageWorkflow) return;
    try {
      await apiFetch('/operations/hr/payroll/' + encodeURIComponent(id) + '/pay', { method: 'POST', body: JSON.stringify({ paymentDate: new Date().toISOString().slice(0, 10) }) });
      showToast('Paiement enregistré.', 'success');
      await loadWorkflow();
    } catch (error: any) { showToast(error?.message || 'Impossible d’enregistrer le paiement.', 'error'); }
  };

  const changeTransportStatus = async (kind: 'vehicles' | 'routes' | 'assignments', id: string, status: string) => {
    if (!canManage) return;
    try {
      await apiFetch('/operations/transport/' + kind + '/' + encodeURIComponent(id) + '/status', {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      showToast('Statut du transport mis à jour.', 'success');
      if (kind === 'vehicles') await load();
      else await loadWorkflow();
    } catch (error: any) { showToast(error?.message || 'Impossible de modifier ce statut.', 'error'); }
  };

  const changeCanteenStatus = async (kind: 'menus' | 'subscriptions', id: string, status: string) => {
    if (!canManage) return;
    try {
      await apiFetch('/operations/canteen/' + kind + '/' + encodeURIComponent(id) + '/status', { method: 'PATCH', body: JSON.stringify({ status }) });
      showToast('Statut de la cantine mis à jour.', 'success');
      if (kind === 'menus') await load(); else await loadWorkflow();
    } catch (error: any) { showToast(error?.message || 'Impossible de modifier ce statut.', 'error'); }
  };

  const changeRecordStatus = async (endpoint: string, id: string, status: string, decisionReason = '') => {
    if (!canManage) return;
    try {
      await apiFetch(endpoint + '/' + encodeURIComponent(id) + '/status', { method: 'PATCH', body: JSON.stringify({ status, decisionReason }) });
      showToast('Statut mis à jour.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Impossible de modifier le statut.', 'error'); }
  };

  const decideAdmissionStatus = (id: string, status: 'UNDER_REVIEW' | 'NEEDS_INFORMATION' | 'ACCEPTED' | 'REJECTED') => {
    let reason = '';
    if (status === 'NEEDS_INFORMATION' || status === 'REJECTED') {
      const value = window.prompt(status === 'REJECTED' ? 'Motif du refus :' : 'Informations complémentaires attendues :');
      if (value === null) return;
      reason = value.trim();
      if (!reason) { showToast('Un motif est obligatoire.', 'error'); return; }
    }
    void changeRecordStatus('/operations/admissions', id, status, reason);
  };

  const enrollAdmission = async (id: string) => {
    if (!canManage) return;
    try {
      const result = await apiFetch<any>('/operations/admissions/' + encodeURIComponent(id) + '/enroll', {
        method: 'POST', body: JSON.stringify({}),
      });
      if (result?.activationCode) {
        showToast('Inscription définitive créée. Code d’activation à remettre à la famille : ' + result.activationCode, 'success');
      } else {
        showToast('Cette demande est déjà liée à un dossier élève.', 'success');
      }
      await load();
    } catch (error: any) { showToast(error?.message || 'Impossible de finaliser l’inscription.', 'error'); }
  };

  const toggleAdmissionDocuments = async (id: string) => {
    if (admissionDocumentsOpen[id]) {
      setAdmissionDocumentsOpen(current => ({ ...current, [id]: false }));
      return;
    }
    try {
      const docs = await apiFetch<any[]>('/operations/admissions/' + encodeURIComponent(id) + '/documents');
      setAdmissionDocumentsById(current => ({ ...current, [id]: Array.isArray(docs) ? docs : [] }));
      setAdmissionDocumentsOpen(current => ({ ...current, [id]: true }));
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les pièces justificatives.', 'error');
    }
  };

  const saveMaintenanceCost = async (id: string) => {
    if (!canManage) return;
    try {
      const actualCost = Number(maintenanceCostDrafts[id]);
      await apiFetch('/operations/maintenance/' + encodeURIComponent(id) + '/costs', {
        method: 'PATCH', body: JSON.stringify({ actualCost, note: 'Coût réel saisi depuis le module Maintenance' }),
      });
      showToast('Coût réel enregistré.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Impossible d’enregistrer le coût réel.', 'error'); }
  };

  const toggleMaintenanceHistory = async (id: string) => {
    if (maintenanceEvents[id]) {
      setMaintenanceEvents(current => { const next = { ...current }; delete next[id]; return next; });
      return;
    }
    try {
      const events = await apiFetch<any[]>('/operations/maintenance/' + encodeURIComponent(id) + '/events');
      setMaintenanceEvents(current => ({ ...current, [id]: Array.isArray(events) ? events : [] }));
    } catch (error: any) { showToast(error?.message || 'Impossible de charger l’historique.', 'error'); }
  };

  const toggleHealthDetails = async (studentId: string) => {
    if (healthDetails[studentId]) {
      setHealthDetails(current => { const next = { ...current }; delete next[studentId]; return next; });
      setHealthEvents(current => { const next = { ...current }; delete next[studentId]; return next; });
      return;
    }
    try {
      const [detail, events] = await Promise.all([
        apiFetch<any>('/operations/health/' + encodeURIComponent(studentId)),
        apiFetch<any[]>('/operations/health/' + encodeURIComponent(studentId) + '/events'),
      ]);
      setHealthDetails(current => ({ ...current, [studentId]: detail }));
      setHealthEvents(current => ({ ...current, [studentId]: Array.isArray(events) ? events : [] }));
    } catch (error: any) { showToast(error?.message || 'Impossible de consulter ce dossier médical.', 'error'); }
  };

  const reviewHealthRecord = async (studentId: string) => {
    if (!canManage) return;
    try {
      await apiFetch('/operations/health/' + encodeURIComponent(studentId) + '/review', { method: 'POST', body: JSON.stringify({}) });
      const [detail, events] = await Promise.all([
        apiFetch<any>('/operations/health/' + encodeURIComponent(studentId)),
        apiFetch<any[]>('/operations/health/' + encodeURIComponent(studentId) + '/events'),
      ]);
      setHealthDetails(current => ({ ...current, [studentId]: detail }));
      setHealthEvents(current => ({ ...current, [studentId]: Array.isArray(events) ? events : [] }));
      await load();
      showToast('Vérification du dossier enregistrée.', 'success');
    } catch (error: any) { showToast(error?.message || 'Impossible de vérifier ce dossier.', 'error'); }
  };

  const editHealthRecord = (studentId: string) => {
    const detail = healthDetails[studentId];
    if (!detail || !canManage) return;
    setForm({
      studentId,
      bloodGroup: detail.bloodGroup || '',
      allergies: detail.allergies || '',
      emergencyInstructions: detail.emergencyInstructions || '',
      medicalNotes: detail.medicalNotes || '',
    });
    setShowForm(true);
  };

  const toggleDisciplineDetails = async (incidentId: string) => {
    if (disciplineDetails[incidentId]) {
      setDisciplineDetails(current => { const next = { ...current }; delete next[incidentId]; return next; });
      setDisciplineEvents(current => { const next = { ...current }; delete next[incidentId]; return next; });
      return;
    }
    try {
      const [detail, events] = await Promise.all([
        apiFetch<any>('/operations/discipline/' + encodeURIComponent(incidentId)),
        apiFetch<any[]>('/operations/discipline/' + encodeURIComponent(incidentId) + '/events'),
      ]);
      setDisciplineDetails(current => ({ ...current, [incidentId]: detail }));
      setDisciplineEvents(current => ({ ...current, [incidentId]: Array.isArray(events) ? events : [] }));
    } catch (error: any) { showToast(error?.message || 'Impossible de consulter cet incident.', 'error'); }
  };

  const changeDisciplineStatus = async (incidentId: string, status: string) => {
    if (!canManage) return;
    const resolutionNote = disciplineResolutionDrafts[incidentId] || '';
    try {
      await apiFetch('/operations/discipline/' + encodeURIComponent(incidentId) + '/status', {
        method: 'PATCH', body: JSON.stringify({ status, ...(status === 'RESOLVED' || status === 'DISMISSED' ? { resolutionNote } : {}) }),
      });
      showToast('Suivi disciplinaire mis à jour.', 'success');
      await load();
      const [detail, events] = await Promise.all([
        apiFetch<any>('/operations/discipline/' + encodeURIComponent(incidentId)),
        apiFetch<any[]>('/operations/discipline/' + encodeURIComponent(incidentId) + '/events'),
      ]);
      setDisciplineDetails(current => ({ ...current, [incidentId]: detail }));
      setDisciplineEvents(current => ({ ...current, [incidentId]: Array.isArray(events) ? events : [] }));
    } catch (error: any) { showToast(error?.message || 'Impossible de modifier le suivi de cet incident.', 'error'); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage) { showToast('Vous ne disposez pas des droits de modification pour ce module.', 'error'); return; }
    setSaving(true);
    try {
      if (activeId === 'health') {
        const studentId = form.studentId?.trim();
        if (!studentId) throw new Error('ID de l’élève obligatoire.');
        await apiFetch(`/operations/health/${encodeURIComponent(studentId)}`, { method: 'PUT', body: JSON.stringify(form) });
      } else {
        await apiFetch(active.endpoint, { method: 'POST', body: JSON.stringify(form) });
      }
      showToast(language === 'ht' ? 'Enrejistreman an fèt.' : 'Enregistrement effectué.', 'success');
      setForm({});
      setShowForm(false);
      if (activeId === 'health') { setHealthDetails({}); setHealthEvents({}); }
      await load();
    } catch (error: any) {
      showToast(error?.message || 'Échec de l’enregistrement.', 'error');
    } finally { setSaving(false); }
  };

  const closeBoardingAssignment = async (id: string, status: 'COMPLETED' | 'CANCELLED') => {
    if (!canManage) return;
    try {
      await apiFetch('/operations/boarding/assignments/' + encodeURIComponent(id) + '/status', {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      showToast(status === 'COMPLETED' ? 'Sortie d’internat enregistrée.' : 'Affectation annulée.', 'success');
      await load();
    } catch (error: any) {
      showToast(error?.message || 'Impossible de clôturer cette affectation.', 'error');
    }
  };

  const filtered = rows.filter(row => active.summary.some(key => String(row?.[key] ?? '').toLowerCase().includes(search.toLowerCase())));
  const formatValue = (value: any) => {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
    if (typeof value === 'object') return JSON.stringify(value);
    if (activeId === 'discipline') {
      const disciplineLabels: Record<string, string> = {
        RECORDED: 'Signalé', UNDER_REVIEW: 'En cours d’examen', RESOLVED: 'Résolu', DISMISSED: 'Classé sans suite',
        MINOR: 'Mineure', MODERATE: 'Modérée', MAJOR: 'Majeure', CRITICAL: 'Critique',
        BEHAVIOR: 'Comportement', ATTENDANCE: 'Assiduité', SAFETY: 'Sécurité / protection',
        PROPERTY: 'Dégradation matérielle', ACADEMIC: 'Vie académique', OTHER: 'Autre',
      };
      return disciplineLabels[String(value)] || String(value);
    }
    return String(value);
  };

  if (!permissionsLoaded) {
    return <div className="border border-[#E1E7E3] bg-white p-5 text-sm text-[#66736C]">Chargement des autorisations...</div>;
  }
  if (!active) {
    return <div className="border border-[#E1E7E3] bg-white p-5 text-sm text-[#66736C]">Aucun module opérationnel n’est autorisé pour ce compte. Contactez la Direction si un accès est nécessaire.</div>;
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">{language === 'ht' ? 'Administrasyon lekòl' : 'Administration de l’établissement'}</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">{active.title}</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/75">{active.description}</p></div>
        <div className="flex gap-2">
          <button onClick={load} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/30 px-3 py-2.5 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50" title="Actualiser"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Actualiser</button>
          {canManage && <button onClick={() => setShowForm(v => !v)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0B3D2E] hover:bg-[#F0F5F1]"><Plus className="h-4 w-4" />{language === 'ht' ? 'Ajoute' : 'Ajouter'}</button>}
        </div>
      </header>
      {!initialModuleId && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Modules accessibles</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{visibleModules.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Dossiers du module</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{rows.length}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-xs font-semibold text-[#69736D]">Module sélectionné</p><p className="mt-2 truncate text-sm font-bold text-[#0B3D2E]">{active.title}</p></div>
      </div>}
      {!initialModuleId && <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="flex min-w-max gap-2">
          {visibleModules.map(module => {
            const Icon = module.icon;
            const selectedModule = activeId === module.id;
            return <button key={module.id} type="button" onClick={() => setActiveId(module.id)} aria-pressed={selectedModule} className={`flex min-h-[76px] w-[148px] flex-col items-start justify-between rounded-xl border p-3 text-left transition focus:outline-none focus:ring-2 focus:ring-[#0B3D2E]/20 ${selectedModule ? 'border-[#0B3D2E] bg-[#0B3D2E] text-white shadow-sm' : 'border-[#E3EAE5] bg-white text-[#34423A] hover:border-[#9DB5A4]'}`}>
              <Icon className={`h-5 w-5 ${selectedModule ? 'text-[#E5C77B]' : 'text-[#0B3D2E]'}`} />
              <span className="text-xs font-bold leading-4">{module.title}</span>
            </button>;
          })}
        </div>
      </div>}

      <div className="space-y-4 rounded-2xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div><h3 className="text-sm font-bold text-[#0A0A0A]">{active.title}</h3><p className="text-xs text-[#69736D] mt-1">{active.description}</p></div>
          <div className="relative w-full sm:w-72"><Search className="w-4 h-4 absolute left-3 top-2.5 text-[#69736D]" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher..." className="min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-[#F7F8F7] py-2 pl-10 pr-3 text-sm outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10" /></div>
        </div>

        {showForm && canManage && <form onSubmit={submit} className="p-4 bg-[#F7F8F7] rounded-xl border border-[#E8ECEA] space-y-3">
          <div className="flex items-center justify-between"><h4 className="text-xs font-bold text-[#0B3D2E]">{active.title} — {activeId === 'health' && form.studentId && rows.some(row => row.studentId === form.studentId) ? 'modifier le dossier' : 'nouvel enregistrement'}</h4><button type="button" onClick={() => setShowForm(false)} className="text-xs text-[#69736D]">Fermer</button></div>
          {formGuidance[activeId] && <div className="rounded-lg border border-[#DCE8DF] bg-white p-3"><p className="text-xs font-bold text-[#26372E]">{formGuidance[activeId].title}</p><p className="mt-1 text-[11px] leading-5 text-[#69736D]">{formGuidance[activeId].description}</p></div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {active.fields.map(field => <label key={field.name} className={field.type === 'textarea' ? 'sm:col-span-2 lg:col-span-3 space-y-1' : 'space-y-1'}>
              <span className="text-[11px] font-semibold text-[#46534B]">{field.label}{field.required === false ? ' (facultatif)' : ' *'}</span>
              {field.type === 'textarea' ? <textarea required={field.required !== false} value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} rows={3} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]" /> :
              field.name === 'targetClassId' && activeId === 'admissions' ? <select value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]"><option value="">Aucune classe sélectionnée</option>{admissionClasses.map(item => <option key={item.id} value={item.id}>{item.name}{item.level ? ' — ' + item.level : ''}</option>)}</select> :
              field.name === 'assignedToUserId' && activeId === 'maintenance' ? <select value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs"><option value="">Non attribué</option>{maintenanceStaff.map(person => <option key={person.id} value={person.id}>{person.fullName} — {person.role}</option>)}</select> : field.name === 'userId' && activeId === 'hr' ? <select required value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]"><option value="">Choisir un compte du personnel...</option>{hrUsers.map(person => <option key={person.id} value={person.id}>{person.fullName} — {person.role}</option>)}</select> :
              field.name === 'studentId' && activeId === 'health' ? <select required disabled={Boolean(form.studentId && rows.some(row => row.studentId === form.studentId))} value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]"><option value="">Choisir un élève...</option>{healthStudents.map(student => <option key={student.id} value={student.id}>{student.lastName} {student.firstName} — {student.matricule}</option>)}</select> :
              field.name === 'studentId' && activeId === 'discipline' ? <select required value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]"><option value="">Choisir un élève...</option>{disciplineStudents.map(student => <option key={student.id} value={student.id}>{student.lastName} {student.firstName} — {student.matricule}</option>)}</select> :
              field.name === 'assignedToUserId' && activeId === 'discipline' ? <select value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs"><option value="">Aucun responsable</option>{disciplineStaff.map(person => <option key={person.id} value={person.id}>{person.fullName} — {person.role}</option>)}</select> :
              field.name === 'studentId' && activeId === 'boardingAssignments' ? <select required value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, studentId: e.target.value, roomId: '' }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]"><option value="">Choisir un élève...</option>{boardingStudents.map(student => <option key={student.id} value={student.id}>{student.lastName} {student.firstName} — {student.matricule}</option>)}</select> :
              field.name === 'roomId' && activeId === 'boardingAssignments' ? <select required disabled={!form.studentId} value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]"><option value="">{form.studentId ? 'Choisir une chambre compatible...' : 'Sélectionner d’abord un élève'}</option>{compatibleBoardingRooms.map(room => <option key={room.id} value={room.id}>{room.code} — {room.name} ({room.availableBeds} lit(s) disponible(s))</option>)}</select> :
              field.type === 'select' ? <select required={field.required !== false} value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]"><option value="">Choisir...</option>{field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> :
              <input required={field.required !== false} type={field.type || 'text'} min={activeId === 'inventory' && ['quantity', 'minThreshold', 'unitValue'].includes(field.name) ? 0 : ['capacity', 'totalCopies'].includes(field.name) ? 1 : activeId === 'hr' && field.name === 'baseSalary' ? 0 : activeId === 'maintenance' && field.name === 'cost' ? 0 : undefined} max={activeId === 'inventory' && field.name === 'quantity' ? 1000000 : field.name === 'birthDate' || (activeId === 'discipline' && field.name === 'incidentDate') ? new Date().toISOString().slice(0, 10) : undefined} step={['unitValue', 'baseSalary', 'cost'].includes(field.name) ? '0.01' : undefined} value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]" />}
            </label>)}
          </div>
          <div className="flex justify-end"><button type="submit" disabled={saving} className="px-5 py-2.5 bg-[#0B3D2E] text-white text-xs font-bold rounded-lg disabled:opacity-50">{saving ? 'Enregistrement...' : 'Enregistrer'}</button></div>
        </form>}


        {activeWorkflows.length > 0 && <section className="border border-[#DCE5DF] bg-[#FBFCFB] p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sous-modules">
            {activeWorkflows.map(item => <button key={item.id} type="button" onClick={() => { setWorkflowId(item.id); setWorkflowForm({}); }} className={(activeWorkflow?.id === item.id ? 'px-3 py-2 text-xs font-semibold border bg-[#0B3D2E] text-white border-[#0B3D2E]' : 'px-3 py-2 text-xs font-semibold border bg-white text-[#34423A] border-[#DCE5DF]')}>{item.title}</button>)}
          </div>
          {activeWorkflow && <>
            <div className="flex items-center justify-between gap-2"><div><h4 className="text-sm font-bold text-[#0B3D2E]">{activeWorkflow.title}</h4><p className="text-[11px] text-[#69736D]">Gestion reliée aux opérations serveur de cet établissement.</p></div><button type="button" onClick={loadWorkflow} disabled={workflowLoading} className="px-3 py-2 border border-[#DCE5DF] bg-white text-xs">Actualiser</button></div>
            {canManageWorkflow && <>
              {workflowGuidance[`${activeId}:${activeWorkflow.id}`] && <div className="rounded-lg border border-[#DCE8DF] bg-white p-3"><p className="text-xs font-bold text-[#26372E]">{workflowGuidance[`${activeId}:${activeWorkflow.id}`].title}</p><p className="mt-1 text-[11px] leading-5 text-[#69736D]">{workflowGuidance[`${activeId}:${activeWorkflow.id}`].description}</p></div>}
              <form onSubmit={submitWorkflow} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border-y border-[#E8ECEA] py-3">
              {activeWorkflow.fields.map(field => <label key={field.name} className={field.type === 'textarea' ? 'sm:col-span-2 lg:col-span-3 space-y-1' : 'space-y-1'}>
                <span className="text-[11px] font-semibold text-[#46534B]">{activeId === 'inventory' && activeWorkflow?.id === 'transactions' && field.name === 'quantity' && workflowForm.transactionType === 'ADJUSTMENT' ? 'Stock réel constaté après inventaire' : field.label}{field.required === false ? ' (facultatif)' : ' *'}</span>
                {field.name === 'assignedToUserId' && activeId === 'maintenance' ? <select value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Non attribué</option>{maintenanceStaff.map(person => <option key={person.id} value={person.id}>{person.fullName} — {person.role}</option>)}</select> : field.name === 'itemId' && activeId === 'inventory' ? <select required value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Choisir un article...</option>{rows.map(item => <option key={item.id} value={item.id}>{item.name} — {item.quantity} en stock</option>)}</select> :
                field.name === 'bookId' && activeId === 'library' ? <select required value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Choisir un livre...</option>{rows.map(book => <option key={book.id} value={book.id}>{book.title} — {book.author} ({book.availableCopies} disponible(s))</option>)}</select> :
                field.name === 'borrowerUserId' && activeId === 'library' ? <select required value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Choisir un emprunteur...</option>{libraryBorrowers.map(item => <option key={item.id} value={item.id}>{item.fullName} — {item.role}</option>)}</select> :
                field.name === 'employeeId' && activeId === 'hr' ? <select required value={workflowForm[field.name] || ''} onChange={e => { const employee = (activeWorkflow.id === 'payroll' ? payrollEmployees : rows).find(item => item.id === e.target.value); setWorkflowForm(v => ({ ...v, employeeId: e.target.value, ...(activeWorkflow.id === 'payroll' ? { baseSalary: employee?.baseSalary != null ? String(employee.baseSalary) : '' } : {}) })); }} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Choisir un dossier actif...</option>{(activeWorkflow.id === 'payroll' ? payrollEmployees : rows.filter(employee => employee.status === 'ACTIVE')).map(employee => <option key={employee.id} value={employee.id}>{employee.employeeName} — {employee.matricule} — {employee.position}</option>)}</select> :
                field.name === 'studentId' && activeId === 'transport' ? <select required value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Choisir un élève...</option>{transportStudents.map(student => <option key={student.id} value={student.id}>{student.lastName} {student.firstName} — {student.matricule}</option>)}</select> :
                field.name === 'studentId' && activeId === 'canteen' ? <select required value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Choisir un élève...</option>{canteenStudents.map(student => <option key={student.id} value={student.id}>{student.lastName} {student.firstName} — {student.matricule}</option>)}</select> :
                field.name === 'routeId' && activeId === 'transport' ? <select required value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Choisir un itinéraire...</option>{transportRoutes.map(route => <option key={route.id} value={route.id}>{route.name} — {route.scheduleTime}</option>)}</select> :
                field.name === 'vehicleId' && activeId === 'transport' ? <select value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Aucun véhicule</option>{rows.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.plateNumber} — {vehicle.model}</option>)}</select> :
                field.type === 'textarea' ? <textarea required={field.required !== false} value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} rows={2} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs" /> :
                field.type === 'select' ? <select required={field.required !== false} value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs"><option value="">Choisir...</option>{field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> :
                <input required={field.required !== false} type={field.type || 'text'} min={activeId === 'inventory' && field.name === 'quantity' ? (workflowForm.transactionType === 'ADJUSTMENT' ? 0 : 1) : activeId === 'hr' && field.name === 'endDate' ? workflowForm.startDate || undefined : activeId === 'hr' && activeWorkflow.id === 'contracts' && field.name === 'endDate' ? workflowForm.startDate || undefined : activeId === 'library' && field.name === 'dueDate' ? workflowForm.borrowDate || undefined : undefined} max={activeId === 'inventory' && field.name === 'quantity' ? 1000000 : undefined} step={activeId === 'hr' && ['baseSalary', 'allowances', 'deductions'].includes(field.name) ? '0.01' : undefined} value={workflowForm[field.name] || ''} onChange={e => setWorkflowForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs" />}
              </label>)}
              {activeId === 'hr' && activeWorkflow.id === 'payroll' && <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#DCE8DF] bg-white p-3">
                <p className="text-xs font-bold text-[#26372E]">Simulation de la fiche de paie</p>
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                  <div><p className="text-[10px] text-[#69736D]">Salaire de base</p><p className="mt-1 font-semibold tabular-nums">{(Number(workflowForm.baseSalary) || 0).toFixed(2)} {organization?.currency || 'HTG'}</p></div>
                  <div><p className="text-[10px] text-[#69736D]">Indemnités</p><p className="mt-1 font-semibold tabular-nums">{(Number(workflowForm.allowances) || 0).toFixed(2)} {organization?.currency || 'HTG'}</p></div>
                  <div><p className="text-[10px] text-[#69736D]">Déductions</p><p className="mt-1 font-semibold tabular-nums">{(Number(workflowForm.deductions) || 0).toFixed(2)} {organization?.currency || 'HTG'}</p></div>
                  <div><p className="text-[10px] text-[#69736D]">Net estimé</p><p className={`mt-1 font-bold tabular-nums ${payrollNetPreview < 0 ? 'text-red-700' : 'text-[#0B3D2E]'}`}>{payrollNetPreview.toFixed(2)} {organization?.currency || 'HTG'}</p></div>
                </div>
                {payrollNetPreview < 0 && <p role="alert" className="mt-2 text-[11px] font-semibold text-red-700">Les déductions dépassent le total du salaire et des indemnités.</p>}
              </div>}
              {activeId === 'inventory' && activeWorkflow.id === 'transactions' && selectedInventoryItem && <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#DCE8DF] bg-white p-3">
                <p className="text-xs font-bold text-[#26372E]">Contrôle du stock — {selectedInventoryItem.name}</p>
                <div className="mt-2 grid grid-cols-2 gap-3 text-xs"><div><p className="text-[10px] text-[#69736D]">Stock actuel</p><p className="mt-1 font-semibold tabular-nums">{Number(selectedInventoryItem.quantity).toLocaleString('fr-FR')} {selectedInventoryItem.unit || ''}</p></div><div><p className="text-[10px] text-[#69736D]">Stock après mouvement</p><p className={`mt-1 font-bold tabular-nums ${inventoryAfter < 0 ? 'text-red-700' : 'text-[#0B3D2E]'}`}>{inventoryAfter.toLocaleString('fr-FR')} {selectedInventoryItem.unit || ''}</p></div></div>
                {inventoryExitExceedsStock && <p role="alert" className="mt-2 text-[11px] font-semibold text-red-700">La sortie demandée dépasse le stock disponible.</p>}
              </div>}
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end"><button type="submit" disabled={workflowSaving || inventoryExitExceedsStock || (activeId === 'hr' && activeWorkflow.id === 'payroll' && payrollNetPreview < 0)} className="px-4 py-2 bg-[#0B3D2E] text-white text-xs font-bold disabled:opacity-50">{workflowSaving ? 'Enregistrement...' : 'Enregistrer'}</button></div>
              </form>
            </>}
            <div className="hidden overflow-x-auto rounded-lg border border-[#E8ECEA] md:block"><table className="w-full min-w-[560px] text-left text-xs"><thead className="bg-[#F4F7F4]"><tr className="border-b border-[#E8ECEA] text-[#69736D]">{activeWorkflow.summary.map(key => <th key={key} className="px-3 py-3 font-semibold">{labels[key] || key}</th>)}{(activeWorkflow.id === 'loans' || activeWorkflow.id === 'leaves' || activeWorkflow.id === 'payroll' || activeWorkflow.id === 'contracts' || activeWorkflow.id === 'routes' || activeWorkflow.id === 'assignments' || activeWorkflow.id === 'subscriptions') && <th className="px-3 py-3">Action</th>}</tr></thead><tbody>
              {workflowRows.map((row, index) => <tr key={row.id || index} className="border-b border-[#F0F2F0] last:border-0 hover:bg-[#F8FAF8]">{activeWorkflow.summary.map(key => <td key={key} className="px-3 py-3 text-[#34423A]">{formatValue(row[key])}</td>)}{(activeWorkflow.id === 'loans' || activeWorkflow.id === 'leaves' || activeWorkflow.id === 'payroll' || activeWorkflow.id === 'contracts') && <td className="px-3 py-3">{activeWorkflow.id === 'loans' ? (row.status !== 'RETURNED' && canManageWorkflow ? <button type="button" onClick={() => returnLibraryLoan(row.id)} className="min-h-9 rounded-md border border-[#DCE5DF] px-2.5 text-[11px] font-semibold text-[#0B3D2E]">Enregistrer le retour</button> : '—') : activeWorkflow.id === 'leaves' ? (row.status === 'PENDING' && canManageWorkflow ? <div className="flex gap-1"><button type="button" onClick={() => decideLeave(row.id, 'APPROVED')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px] text-[#0B3D2E]">Approuver</button><button type="button" onClick={() => decideLeave(row.id, 'REJECTED')} className="min-h-9 rounded-md border border-[#E8D7D7] px-2 text-[11px] text-[#9B2C2C]">Refuser</button></div> : '—') : activeWorkflow.id === 'contracts' ? (row.status === 'ACTIVE' && canManageWorkflow ? <div className="flex flex-wrap gap-1"><button type="button" onClick={() => closeHrContract(row.id, 'TERMINATED')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px]">Clôturer</button><button type="button" onClick={() => closeHrContract(row.id, 'EXPIRED')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px]">Expiré</button></div> : '—') : (row.status === 'DRAFT' && canManageWorkflow && row.createdByUserId && row.createdByUserId !== user?.id ? <button type="button" onClick={() => approvePayroll(row.id)} className="min-h-9 rounded-md border border-[#DCE5DF] px-2.5 text-[11px] font-semibold text-[#0B3D2E]">Approuver la paie</button> : row.status === 'APPROVED' && canManageWorkflow ? <button type="button" onClick={() => payPayroll(row.id)} className="min-h-9 rounded-md border border-[#DCE5DF] px-2.5 text-[11px] font-semibold text-[#0B3D2E]">Enregistrer le paiement</button> : row.status === 'DRAFT' && !row.createdByUserId ? 'À régulariser' : row.createdByUserId === user?.id && row.status === 'DRAFT' ? 'Créateur : approbation interdite' : '—')}</td>}{(activeWorkflow.id === 'routes' || activeWorkflow.id === 'assignments' || activeWorkflow.id === 'subscriptions') && <td className="px-3 py-3">{canManageWorkflow ? (activeWorkflow.id === 'subscriptions' ? <div className="flex flex-wrap gap-1">{row.status === 'ACTIVE' ? <><button type="button" onClick={() => changeCanteenStatus('subscriptions', row.id, 'SUSPENDED')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px]">Suspendre</button><button type="button" onClick={() => changeCanteenStatus('subscriptions', row.id, 'ENDED')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px]">Terminer</button></> : row.status === 'SUSPENDED' ? <button type="button" onClick={() => changeCanteenStatus('subscriptions', row.id, 'ACTIVE')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px]">Réactiver</button> : '—'}</div> : activeWorkflow.id === 'routes' ? <button type="button" onClick={() => changeTransportStatus('routes', row.id, row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2.5 text-[11px] font-semibold text-[#0B3D2E]">{row.status === 'ACTIVE' ? 'Désactiver' : 'Activer'}</button> : <div className="flex flex-wrap gap-1">{row.status === 'ACTIVE' ? <><button type="button" onClick={() => changeTransportStatus('assignments', row.id, 'SUSPENDED')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px]">Suspendre</button><button type="button" onClick={() => changeTransportStatus('assignments', row.id, 'ENDED')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px]">Terminer</button></> : row.status === 'SUSPENDED' ? <button type="button" onClick={() => changeTransportStatus('assignments', row.id, 'ACTIVE')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2 text-[11px]">Réactiver</button> : '—'}</div>) : '—'}</td>}</tr>)}
              {!workflowRows.length && <tr><td colSpan={activeWorkflow.summary.length + ((activeWorkflow.id === 'loans' || activeWorkflow.id === 'leaves' || activeWorkflow.id === 'payroll' || activeWorkflow.id === 'contracts' || activeWorkflow.id === 'routes' || activeWorkflow.id === 'assignments' || activeWorkflow.id === 'subscriptions') ? 1 : 0)} className="px-3 py-8 text-center text-[#69736D]">{workflowLoading ? 'Chargement...' : 'Aucun enregistrement.'}</td></tr>}
            </tbody></table></div>
            <div className="space-y-2 md:hidden">
              {workflowRows.map((row,index)=><article key={row.id||index} className="rounded-lg border border-[#E3EAE5] bg-white p-3"><dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">{activeWorkflow.summary.map(key=><div key={key} className="min-w-0"><dt className="text-[10px] font-semibold uppercase tracking-wide text-[#87918A]">{labels[key]||key}</dt><dd className="mt-0.5 break-words text-xs font-medium text-[#34423A]">{formatValue(row[key])}</dd></div>)}</dl>
                {(activeWorkflow.id==='loans'||activeWorkflow.id==='leaves'||activeWorkflow.id==='payroll'||activeWorkflow.id==='contracts')&&<div className="mt-3 border-t border-[#EDF1ED] pt-3">{activeWorkflow.id==='loans'?(row.status!=='RETURNED'&&canManageWorkflow?<button type="button" onClick={()=>returnLibraryLoan(row.id)} className="min-h-10 w-full rounded-lg border border-[#DCE5DF] px-3 text-xs font-semibold text-[#0B3D2E]">Enregistrer le retour</button>:'—'):activeWorkflow.id==='leaves'?(row.status==='PENDING'&&canManageWorkflow?<div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>decideLeave(row.id,'APPROVED')} className="min-h-10 rounded-lg border border-[#DCE5DF] text-xs font-semibold text-[#0B3D2E]">Approuver</button><button type="button" onClick={()=>decideLeave(row.id,'REJECTED')} className="min-h-10 rounded-lg border border-[#E8D7D7] text-xs font-semibold text-[#9B2C2C]">Refuser</button></div>:'—'):activeWorkflow.id==='contracts'?(row.status==='ACTIVE'&&canManageWorkflow?<div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>closeHrContract(row.id,'TERMINATED')} className="min-h-10 rounded-lg border border-[#DCE5DF] text-xs">Clôturer</button><button type="button" onClick={()=>closeHrContract(row.id,'EXPIRED')} className="min-h-10 rounded-lg border border-[#DCE5DF] text-xs">Expiré</button></div>:'—'):(row.status==='DRAFT'&&canManageWorkflow&&row.createdByUserId&&row.createdByUserId!==user?.id?<button type="button" onClick={()=>approvePayroll(row.id)} className="min-h-10 w-full rounded-lg border border-[#DCE5DF] text-xs font-semibold text-[#0B3D2E]">Approuver la paie</button>:row.status==='APPROVED'&&canManageWorkflow?<button type="button" onClick={()=>payPayroll(row.id)} className="min-h-10 w-full rounded-lg border border-[#DCE5DF] text-xs font-semibold text-[#0B3D2E]">Enregistrer le paiement</button>:row.status==='DRAFT'&&!row.createdByUserId?'À régulariser':row.createdByUserId===user?.id&&row.status==='DRAFT'?'Créateur : approbation interdite':'—')}</div>}
                {(activeWorkflow.id === 'routes' || activeWorkflow.id === 'assignments' || activeWorkflow.id === 'subscriptions') && canManageWorkflow && <div className="mt-3 border-t border-[#EDF1ED] pt-3">{activeWorkflow.id === 'subscriptions' ? row.status === 'ACTIVE' ? <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => changeCanteenStatus('subscriptions', row.id, 'SUSPENDED')} className="min-h-10 rounded-lg border border-[#DCE5DF] text-xs">Suspendre</button><button type="button" onClick={() => changeCanteenStatus('subscriptions', row.id, 'ENDED')} className="min-h-10 rounded-lg border border-[#DCE5DF] text-xs">Terminer</button></div> : row.status === 'SUSPENDED' ? <button type="button" onClick={() => changeCanteenStatus('subscriptions', row.id, 'ACTIVE')} className="min-h-10 w-full rounded-lg border border-[#DCE5DF] text-xs">Réactiver</button> : '—' : activeWorkflow.id === 'routes' ? <button type="button" onClick={() => changeTransportStatus('routes', row.id, row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')} className="min-h-10 w-full rounded-lg border border-[#DCE5DF] text-xs font-semibold text-[#0B3D2E]">{row.status === 'ACTIVE' ? 'Désactiver l’itinéraire' : 'Activer l’itinéraire'}</button> : row.status === 'ACTIVE' ? <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => changeTransportStatus('assignments', row.id, 'SUSPENDED')} className="min-h-10 rounded-lg border border-[#DCE5DF] text-xs">Suspendre</button><button type="button" onClick={() => changeTransportStatus('assignments', row.id, 'ENDED')} className="min-h-10 rounded-lg border border-[#DCE5DF] text-xs">Terminer</button></div> : row.status === 'SUSPENDED' ? <button type="button" onClick={() => changeTransportStatus('assignments', row.id, 'ACTIVE')} className="min-h-10 w-full rounded-lg border border-[#DCE5DF] text-xs">Réactiver</button> : '—'}</div>}
              </article>)}
              {!workflowRows.length&&<div className="rounded-lg border border-dashed border-[#C9D6CD] px-4 py-8 text-center text-xs text-[#69736D]">{workflowLoading?'Chargement…':'Aucun enregistrement dans ce sous-module.'}</div>}
            </div>
          </>}
        </section>}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((row, index) => <div key={row.id || index} className="border border-[#E8ECEA] rounded-xl p-3 hover:border-[#B8C9BF]">
            <div className="flex items-start justify-between gap-2 mb-2"><div className="text-xs font-bold text-[#0B3D2E]">{formatValue(row[active.summary[0]])}</div><span className={'text-[9px] font-semibold px-2 py-1 rounded-full ' + (activeId === 'inventory' && row.lowStock ? 'bg-[#FFF4E5] text-[#9A5B00]' : 'bg-[#EAF4EE] text-[#0B3D2E]')}>{activeId === 'inventory' ? (row.lowStock ? 'STOCK FAIBLE' : 'STOCK NORMAL') : formatValue(row.status || 'ACTIF')}</span></div>
            <div className="space-y-1">{active.summary.slice(1).map(key => <div key={key} className="flex justify-between gap-2 text-[11px]"><span className="text-[#69736D]">{labels[key] || key}</span><span className="text-[#28352D] text-right break-all">{formatValue(row[key])}</span></div>)}</div>

            {activeId === 'discipline' && <div className="mt-3 border-t border-[#E8ECEA] pt-3 space-y-2">
              <button type="button" onClick={() => toggleDisciplineDetails(row.id)} className="min-h-10 border border-[#D5E1D9] px-3 text-[10px] font-semibold text-[#0B3D2E]">{disciplineDetails[row.id] ? 'Masquer les détails et l’historique' : 'Consulter le dossier confidentiel'}</button>
              {disciplineDetails[row.id] && <section className="space-y-3 bg-[#F7F8F7] p-3 text-[11px]" aria-label="Dossier disciplinaire confidentiel">
                <p className="font-semibold text-[#8A3D24]">Informations confidentielles — accès réservé au personnel habilité.</p>
                <div><strong>Description factuelle</strong><p className="mt-1 whitespace-pre-wrap">{disciplineDetails[row.id].description}</p></div>
                <div><strong>Mesure initiale</strong><p className="mt-1 whitespace-pre-wrap">{disciplineDetails[row.id].sanction || 'Aucune mesure renseignée.'}</p></div>
                {disciplineDetails[row.id].resolutionNote && <div><strong>Note de clôture</strong><p className="mt-1 whitespace-pre-wrap">{disciplineDetails[row.id].resolutionNote}</p></div>}
                <p>Signalé par : {disciplineDetails[row.id].reporterName || '—'}</p>
                <p>Responsable : {disciplineStaff.find(person => person.id === disciplineDetails[row.id].assignedToUserId)?.fullName || 'Non attribué'}</p>
                {canManage && <div className="space-y-2 border-t border-[#DCE5DF] pt-3">
                  {row.status === 'RECORDED' && <button type="button" onClick={() => changeDisciplineStatus(row.id, 'UNDER_REVIEW')} className="min-h-10 border border-[#D5E1D9] px-3 text-[10px] font-semibold">Prendre en charge</button>}
                  {['RECORDED', 'UNDER_REVIEW'].includes(row.status) && <>
                    <label className="block space-y-1"><span className="font-semibold">Note obligatoire pour clôturer</span><textarea value={disciplineResolutionDrafts[row.id] || ''} onChange={e => setDisciplineResolutionDrafts(current => ({ ...current, [row.id]: e.target.value }))} maxLength={1000} rows={2} className="w-full border border-[#D5E1D9] bg-white p-2 text-xs" /></label>
                    {row.status === 'UNDER_REVIEW' && <button type="button" onClick={() => changeDisciplineStatus(row.id, 'RESOLVED')} disabled={!(disciplineResolutionDrafts[row.id] || '').trim()} className="min-h-10 border border-[#D5E1D9] px-3 text-[10px] font-semibold disabled:opacity-40">Clôturer comme résolu</button>}
                    <button type="button" onClick={() => changeDisciplineStatus(row.id, 'DISMISSED')} disabled={!(disciplineResolutionDrafts[row.id] || '').trim()} className="min-h-10 border border-[#D5E1D9] px-3 text-[10px] disabled:opacity-40">Classer sans suite</button>
                  </>}
                </div>}
                <div className="border-t border-[#DCE5DF] pt-2"><strong>Historique des actions</strong>
                  <ol className="mt-2 space-y-1">{(disciplineEvents[row.id] || []).map(event => <li key={event.id}>{event.eventType === 'CREATED' ? 'Incident signalé' : 'Statut : ' + event.fromStatus + ' → ' + event.toStatus} · {new Date(event.createdAt).toLocaleString()} · {event.performerName}</li>)}</ol>
                </div>
              </section>}
            </div>}
            {activeId === 'health' && <div className="mt-3 border-t border-[#E8ECEA] pt-3 space-y-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => toggleHealthDetails(row.studentId)} className="min-h-9 border border-[#D5E1D9] px-3 text-[10px] font-semibold text-[#0B3D2E]">{healthDetails[row.studentId] ? 'Masquer le dossier' : 'Consulter le dossier et l’historique'}</button>
                {canManage && healthDetails[row.studentId] && <button type="button" onClick={() => editHealthRecord(row.studentId)} className="min-h-9 border border-[#D5E1D9] px-3 text-[10px]">Modifier</button>}
                {canManage && <button type="button" onClick={() => reviewHealthRecord(row.studentId)} className="min-h-9 border border-[#D5E1D9] px-3 text-[10px]">{row.reviewedAt ? 'Vérifier à nouveau' : 'Marquer comme vérifié'}</button>}
              </div>
              {healthDetails[row.studentId] && <section className="space-y-2 bg-[#F7F8F7] p-3 text-[11px]" aria-label="Dossier médical confidentiel">
                <p className="font-semibold text-[#9B2C2C]">Données médicales confidentielles — accès réservé au personnel habilité.</p>
                <div><strong>Allergies et réactions :</strong><p className="mt-1 whitespace-pre-wrap">{healthDetails[row.studentId].allergies || 'Non renseigné'}</p></div>
                <div><strong>Consignes d’urgence :</strong><p className="mt-1 whitespace-pre-wrap">{healthDetails[row.studentId].emergencyInstructions || 'Non renseigné'}</p></div>
                <div><strong>Notes médicales :</strong><p className="mt-1 whitespace-pre-wrap">{healthDetails[row.studentId].medicalNotes || 'Non renseigné'}</p></div>
                <div className="border-t border-[#DCE5DF] pt-2"><strong>Historique des modifications et vérifications :</strong>
                  <ol className="mt-1 space-y-1">{(healthEvents[row.studentId] || []).map((event: any) => <li key={event.id}>{new Date(event.createdAt).toLocaleString()} — {event.eventType}{event.changedFields?.length ? ' (' + event.changedFields.map((field: string) => labels[field] || field).join(', ') + ')' : ''} · {event.performerName}</li>)}</ol>
                </div>
              </section>}
            </div>}

            {activeId === 'canteen' && canManage && <div className="flex flex-wrap gap-2 border-t border-[#E8ECEA] mt-3 pt-3">{row.status === 'DRAFT' ? <button type="button" onClick={() => changeCanteenStatus('menus', row.id, 'PUBLISHED')} className="px-3 py-2 text-[10px] font-semibold border border-[#D5E1D9] text-[#0B3D2E]">Publier le menu</button> : row.status === 'PUBLISHED' ? <button type="button" onClick={() => changeCanteenStatus('menus', row.id, 'ARCHIVED')} className="px-3 py-2 text-[10px] font-semibold border border-[#D5E1D9] text-[#0B3D2E]">Archiver le menu</button> : <span className="text-[10px] text-[#69736D]">Menu archivé</span>}</div>}
            {activeId === 'transport' && canManage && <div className="flex flex-wrap gap-2 border-t border-[#E8ECEA] mt-3 pt-3">{row.status === 'ACTIVE' ? <button type="button" onClick={() => changeTransportStatus('vehicles', row.id, 'MAINTENANCE')} className="px-2 py-2 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Mettre en maintenance</button> : <button type="button" onClick={() => changeTransportStatus('vehicles', row.id, 'ACTIVE')} className="px-2 py-2 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Remettre en service</button>}</div>}
            {activeId === 'admissions' && canManage && ['PENDING', 'UNDER_REVIEW', 'NEEDS_INFORMATION'].includes(row.status) && <div className="flex flex-wrap gap-2 border-t border-[#E8ECEA] mt-3 pt-3">{row.status === 'NEEDS_INFORMATION' ? <button type="button" onClick={() => decideAdmissionStatus(row.id, 'UNDER_REVIEW')} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Reprendre l’étude</button> : <>{row.status === 'PENDING' && <button type="button" onClick={() => decideAdmissionStatus(row.id, 'UNDER_REVIEW')} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">En étude</button>}<button type="button" onClick={() => decideAdmissionStatus(row.id, 'NEEDS_INFORMATION')} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Demander un complément</button><button type="button" onClick={() => decideAdmissionStatus(row.id, 'ACCEPTED')} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Accepter</button><button type="button" onClick={() => decideAdmissionStatus(row.id, 'REJECTED')} className="px-2 py-1 text-[10px] border border-[#E8D7D7] text-[#9B2C2C]">Refuser</button></>}</div>}
            {activeId === 'admissions' && canManage && row.status === 'ACCEPTED' && !row.convertedStudentId && <div className="flex flex-wrap gap-2 border-t border-[#E8ECEA] mt-3 pt-3"><button type="button" onClick={() => enrollAdmission(row.id)} className="min-h-10 rounded-lg border border-[#0B3D2E] bg-[#0B3D2E] px-3 text-[11px] font-semibold text-white">Finaliser l’inscription</button></div>}
            {activeId === 'admissions' && row.convertedStudentId && <p className="mt-3 border-t border-[#E8ECEA] pt-3 text-[10px] text-[#69736D]">Dossier élève créé : {row.convertedStudentId}</p>}
            {activeId === 'admissions' && <div className="mt-3 border-t border-[#E8ECEA] pt-3">
              <button type="button" onClick={() => toggleAdmissionDocuments(row.id)} className="min-h-9 rounded-lg border border-[#D5E1D9] px-3 text-[10px] font-semibold text-[#0B3D2E]">{admissionDocumentsOpen[row.id] ? 'Masquer les pièces' : 'Consulter les pièces justificatives'}</button>
              {admissionDocumentsOpen[row.id] && <ul className="mt-2 space-y-2">{(admissionDocumentsById[row.id] || []).map((doc: any) => <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F8F7] px-3 py-2 text-[10px]"><span className="font-semibold text-[#34423A]">{doc.fileName} · {doc.category}</span><a href={'/api/operations/admissions/' + encodeURIComponent(row.id) + '/documents/' + encodeURIComponent(doc.id) + '/download'} className="font-bold text-[#0B6841] underline">Télécharger</a></li>)}{!(admissionDocumentsById[row.id] || []).length && <li className="text-[10px] text-[#69736D]">Aucune pièce déposée.</li>}</ul>}
            </div>}
            {activeId === 'hr' && canManage && <div className="flex flex-wrap gap-2 border-t border-[#E8ECEA] mt-3 pt-3">{row.status === 'ACTIVE' ? <><button type="button" onClick={() => changeEmployeeStatus(row.id, 'SUSPENDED')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2.5 text-[11px]">Suspendre</button><button type="button" onClick={() => changeEmployeeStatus(row.id, 'ENDED')} className="min-h-9 rounded-md border border-[#E8D7D7] px-2.5 text-[11px] text-[#9B2C2C]">Terminer le dossier</button></> : row.status === 'SUSPENDED' ? <><button type="button" onClick={() => changeEmployeeStatus(row.id, 'ACTIVE')} className="min-h-9 rounded-md border border-[#DCE5DF] px-2.5 text-[11px]">Réactiver</button><button type="button" onClick={() => changeEmployeeStatus(row.id, 'ENDED')} className="min-h-9 rounded-md border border-[#E8D7D7] px-2.5 text-[11px] text-[#9B2C2C]">Terminer le dossier</button></> : <span className="text-[10px] text-[#69736D]">Dossier terminé</span>}</div>}
            {activeId === 'maintenance' && <div className="border-t border-[#E8ECEA] mt-3 pt-3 space-y-2">
              {canManage && !['COMPLETED', 'CANCELLED'].includes(row.status) && <div className="flex flex-wrap gap-2">{row.status === 'PENDING' && <button type="button" onClick={() => changeRecordStatus('/operations/maintenance', row.id, 'IN_PROGRESS')} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Démarrer</button>}{row.status === 'IN_PROGRESS' && <button type="button" onClick={() => changeRecordStatus('/operations/maintenance', row.id, 'SUSPENDED')} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Suspendre</button>}{row.status === 'SUSPENDED' && <button type="button" onClick={() => changeRecordStatus('/operations/maintenance', row.id, 'IN_PROGRESS')} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Reprendre</button>}{['PENDING','IN_PROGRESS'].includes(row.status) && <button type="button" onClick={() => changeRecordStatus('/operations/maintenance', row.id, 'COMPLETED')} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Terminer</button>}<button type="button" onClick={() => changeRecordStatus('/operations/maintenance', row.id, 'CANCELLED')} className="px-2 py-1 text-[10px] border border-[#E8D7D7] text-[#9B2C2C]">Annuler</button></div>}
              {canManage && row.status !== 'CANCELLED' && <div className="flex gap-2"><input aria-label="Coût réel" type="number" min="0" step="0.01" value={maintenanceCostDrafts[row.id] ?? row.actualCost ?? '0'} onChange={e => setMaintenanceCostDrafts(current => ({ ...current, [row.id]: e.target.value }))} className="min-w-0 flex-1 border border-[#DCE5DF] px-2 py-1 text-xs" /><button type="button" onClick={() => saveMaintenanceCost(row.id)} className="px-2 py-1 text-[10px] border border-[#D5E1D9] text-[#0B3D2E]">Enregistrer le coût réel</button></div>}
              <button type="button" onClick={() => toggleMaintenanceHistory(row.id)} className="text-[10px] font-semibold text-[#0B3D2E] underline">{maintenanceEvents[row.id] ? 'Masquer l’historique' : 'Voir l’historique'}</button>
              {maintenanceEvents[row.id] && <ol className="space-y-1 bg-[#F7F8F7] p-2 text-[10px]">{maintenanceEvents[row.id].map((event: any) => <li key={event.id}>{event.createdAt ? new Date(event.createdAt).toLocaleString() : ''} — {event.eventType}{event.nextStatus ? ' : ' + event.nextStatus : ''}{event.note ? ' — ' + event.note : ''}{event.performerName ? ' · ' + event.performerName : ''}</li>)}</ol>}
            </div>}
            {activeId === 'boardingAssignments' && row.status === 'ACTIVE' && canManage && <div className="flex gap-2 border-t border-[#E8ECEA] mt-3 pt-3"><button type="button" onClick={() => closeBoardingAssignment(row.id, 'COMPLETED')} className="px-3 py-2 text-[10px] font-semibold border border-[#D5E1D9] text-[#0B3D2E] rounded-lg">Enregistrer la sortie</button><button type="button" onClick={() => closeBoardingAssignment(row.id, 'CANCELLED')} className="px-3 py-2 text-[10px] font-semibold border border-[#E8ECEA] text-[#69736D] rounded-lg">Annuler</button></div>}
          </div>)}
          {!filtered.length && <div className="md:col-span-2 xl:col-span-3 text-center py-10 text-xs text-[#69736D]">{loading ? 'Chargement...' : 'Aucun enregistrement trouvé pour le moment.'}</div>}
        </div>
        <div className="text-[10px] text-[#69736D] border-t border-[#E8ECEA] pt-3">{filtered.length} enregistrement(s) affiché(s). Les données sont isolées par établissement et les actions sont journalisées.</div>
      </div>

    </div>
  );
};

export default SchoolOperations;
