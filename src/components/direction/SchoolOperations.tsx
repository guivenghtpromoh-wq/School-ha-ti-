import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { RefreshCw, Plus, Search, BookOpen, Bus, Utensils, Package, Wrench, Users, HeartPulse, ShieldCheck, Bell, ClipboardList } from 'lucide-react';

type Field = { name: string; label: string; type?: 'text' | 'number' | 'date' | 'email' | 'textarea' | 'select'; required?: boolean; options?: { value: string; label: string }[] };
type ModuleConfig = { id: string; title: string; description: string; endpoint: string; fields: Field[]; summary: string[]; icon: React.ComponentType<any> };

const modules: ModuleConfig[] = [
  { id: 'admissions', title: 'Admissions', description: 'Demandes, suivi des dossiers et décisions d’inscription.', endpoint: '/operations/admissions', icon: ClipboardList, summary: ['candidateFirstName', 'candidateLastName', 'parentPhone', 'status'], fields: [
    { name: 'candidateFirstName', label: 'Prénom du candidat' }, { name: 'candidateLastName', label: 'Nom du candidat' }, { name: 'birthDate', label: 'Date de naissance', type: 'date' }, { name: 'gender', label: 'Sexe', type: 'select', options: [{ value: 'M', label: 'Masculin' }, { value: 'F', label: 'Féminin' }, { value: 'OTHER', label: 'Autre' }] }, { name: 'targetClassId', label: 'ID de la classe souhaitée', required: false }, { name: 'parentName', label: 'Nom du parent' }, { name: 'parentEmail', label: 'Courriel du parent', type: 'email' }, { name: 'parentPhone', label: 'Téléphone du parent' }, { name: 'notes', label: 'Notes', type: 'textarea', required: false },
  ] },
  { id: 'library', title: 'Bibliothèque', description: 'Catalogue des livres et gestion des exemplaires.', endpoint: '/operations/library/books', icon: BookOpen, summary: ['title', 'author', 'category', 'availableCopies'], fields: [
    { name: 'title', label: 'Titre du livre' }, { name: 'author', label: 'Auteur' }, { name: 'category', label: 'Catégorie' }, { name: 'totalCopies', label: 'Nombre d’exemplaires', type: 'number' }, { name: 'isbn', label: 'ISBN', required: false }, { name: 'location', label: 'Emplacement', required: false },
  ] },
  { id: 'transport', title: 'Transport scolaire', description: 'Véhicules, chauffeurs et capacité de transport.', endpoint: '/operations/transport/vehicles', icon: Bus, summary: ['plateNumber', 'model', 'driverName', 'capacity'], fields: [
    { name: 'plateNumber', label: 'Plaque d’immatriculation' }, { name: 'model', label: 'Modèle du véhicule' }, { name: 'capacity', label: 'Capacité', type: 'number' }, { name: 'driverName', label: 'Nom du chauffeur' }, { name: 'driverPhone', label: 'Téléphone du chauffeur' },
  ] },
  { id: 'canteen', title: 'Cantine', description: 'Menus hebdomadaires et informations sur les allergènes.', endpoint: '/operations/canteen/menus', icon: Utensils, summary: ['weekDate', 'dayOfWeek', 'mealDescription', 'allergens'], fields: [
    { name: 'weekDate', label: 'Début de semaine', type: 'date' }, { name: 'dayOfWeek', label: 'Jour', type: 'select', options: [{ value: '1', label: 'Lundi' }, { value: '2', label: 'Mardi' }, { value: '3', label: 'Mercredi' }, { value: '4', label: 'Jeudi' }, { value: '5', label: 'Vendredi' }] }, { name: 'mealDescription', label: 'Menu du jour', type: 'textarea' }, { name: 'allergens', label: 'Allergènes', required: false },
  ] },
  { id: 'inventory', title: 'Inventaire', description: 'Matériel, fournitures, quantités et seuils de réapprovisionnement.', endpoint: '/operations/inventory/items', icon: Package, summary: ['code', 'name', 'category', 'quantity'], fields: [
    { name: 'code', label: 'Code article' }, { name: 'name', label: 'Nom de l’article' }, { name: 'category', label: 'Catégorie' }, { name: 'quantity', label: 'Quantité initiale', type: 'number' }, { name: 'unit', label: 'Unité', required: false }, { name: 'minThreshold', label: 'Seuil minimum', type: 'number', required: false }, { name: 'unitValue', label: 'Valeur unitaire', type: 'number', required: false },
  ] },
  { id: 'maintenance', title: 'Maintenance', description: 'Incidents, réparations et suivi des interventions.', endpoint: '/operations/maintenance', icon: Wrench, summary: ['title', 'asset', 'priority', 'status'], fields: [
    { name: 'title', label: 'Objet de l’intervention' }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'asset', label: 'Salle ou équipement' }, { name: 'priority', label: 'Priorité', type: 'select', options: [{ value: 'LOW', label: 'Faible' }, { value: 'MEDIUM', label: 'Moyenne' }, { value: 'HIGH', label: 'Élevée' }, { value: 'URGENT', label: 'Urgente' }] }, { name: 'assignedTo', label: 'Responsable', required: false }, { name: 'cost', label: 'Coût estimé', type: 'number', required: false },
  ] },
  { id: 'hr', title: 'Ressources humaines', description: 'Dossiers du personnel, contrats, congés et paie.', endpoint: '/operations/hr/employees', icon: Users, summary: ['matricule', 'department', 'position', 'status'], fields: [
    { name: 'userId', label: 'ID du compte utilisateur' }, { name: 'matricule', label: 'Matricule du personnel' }, { name: 'department', label: 'Service' }, { name: 'position', label: 'Fonction' }, { name: 'hireDate', label: 'Date d’embauche', type: 'date' }, { name: 'baseSalary', label: 'Salaire de base', type: 'number' },
  ] },
  { id: 'health', title: 'Santé des élèves', description: 'Dossiers médicaux confidentiels et consignes d’urgence.', endpoint: '/operations/health', icon: HeartPulse, summary: ['studentId', 'bloodGroup', 'allergies', 'updatedAt'], fields: [
    { name: 'studentId', label: 'ID de l’élève' }, { name: 'bloodGroup', label: 'Groupe sanguin', required: false }, { name: 'allergies', label: 'Allergies', type: 'textarea', required: false }, { name: 'emergencyInstructions', label: 'Consignes d’urgence', type: 'textarea', required: false }, { name: 'medicalNotes', label: 'Notes médicales confidentielles', type: 'textarea', required: false },
  ] },
  { id: 'discipline', title: 'Vie scolaire & discipline', description: 'Signalements et suivi des incidents avec accès restreint.', endpoint: '/operations/discipline', icon: ShieldCheck, summary: ['studentId', 'incidentDate', 'severity', 'status'], fields: [
    { name: 'studentId', label: 'ID de l’élève' }, { name: 'incidentDate', label: 'Date de l’incident', type: 'date' }, { name: 'description', label: 'Description factuelle', type: 'textarea' }, { name: 'severity', label: 'Gravité', type: 'select', options: [{ value: 'MINOR', label: 'Mineure' }, { value: 'MODERATE', label: 'Modérée' }, { value: 'MAJOR', label: 'Majeure' }, { value: 'CRITICAL', label: 'Critique' }] }, { name: 'sanction', label: 'Mesure prise', type: 'textarea', required: false },
  ] },
  { id: 'notifications', title: 'Annonces & notifications', description: 'Messages institutionnels aux comptes actifs de l’établissement.', endpoint: '/operations/notifications', icon: Bell, summary: ['title', 'type', 'isRead', 'createdAt'], fields: [
    { name: 'title', label: 'Titre' }, { name: 'body', label: 'Message', type: 'textarea' }, { name: 'type', label: 'Type', type: 'select', options: [{ value: 'ANNOUNCEMENT', label: 'Annonce' }, { value: 'ATTENDANCE', label: 'Présence' }, { value: 'GRADE', label: 'Notes' }, { value: 'PAYMENT', label: 'Paiement' }, { value: 'ASSIGNMENT', label: 'Devoir' }] }, { name: 'userId', label: 'ID utilisateur (laisser vide pour tous)', required: false }, { name: 'link', label: 'Lien interne', required: false },
  ] },
];

const labels: Record<string, string> = {
  candidateFirstName: 'Prénom', candidateLastName: 'Nom', parentPhone: 'Téléphone parent', status: 'Statut',
  title: 'Titre', author: 'Auteur', category: 'Catégorie', availableCopies: 'Disponibles',
  plateNumber: 'Plaque', model: 'Modèle', driverName: 'Chauffeur', capacity: 'Places',
  weekDate: 'Semaine', dayOfWeek: 'Jour', mealDescription: 'Menu', allergens: 'Allergènes',
  code: 'Code', name: 'Nom', quantity: 'Quantité', asset: 'Équipement', priority: 'Priorité',
  matricule: 'Matricule', department: 'Service', position: 'Fonction', studentId: 'ID élève',
  bloodGroup: 'Groupe sanguin', allergies: 'Allergies', incidentDate: 'Date', severity: 'Gravité',
  type: 'Type', isRead: 'Lu', createdAt: 'Créé le', updatedAt: 'Mis à jour',
};

const SchoolOperations: React.FC = () => {
  const { showToast } = useToast();
  const { language } = useLanguage();
  const [activeId, setActiveId] = useState('admissions');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Record<string, string>>({});
  const active = useMemo(() => modules.find(m => m.id === activeId) || modules[0], [activeId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any[]>(active.endpoint);
      setRows(Array.isArray(data) ? data : []);
    } catch (error: any) {
      setRows([]);
      showToast(error?.message || 'Impossible de charger ce module.', 'error');
    } finally { setLoading(false); }
  }, [active, showToast]);

  useEffect(() => { setForm({}); setShowForm(false); setSearch(''); load(); }, [activeId, load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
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
      await load();
    } catch (error: any) {
      showToast(error?.message || 'Échec de l’enregistrement.', 'error');
    } finally { setSaving(false); }
  };

  const filtered = rows.filter(row => active.summary.some(key => String(row?.[key] ?? '').toLowerCase().includes(search.toLowerCase())));
  const formatValue = (value: any) => {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">{language === 'ht' ? 'Jesyon operasyon lekòl' : 'Opérations scolaires'}</h2>
          <p className="text-xs text-[#69736D]">{language === 'ht' ? 'Dis zouti administratif san entèlijans atifisyèl.' : 'Dix modules de gestion intégrés, sans intelligence artificielle.'}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} disabled={loading} className="p-2.5 bg-white border border-[#E8ECEA] rounded-xl text-[#69736D] hover:bg-[#F7F8F7]" title="Actualiser"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
          <button onClick={() => setShowForm(v => !v)} className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-2"><Plus className="w-4 h-4" />{language === 'ht' ? 'Ajoute' : 'Ajouter'}</button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {modules.map(module => {
          const Icon = module.icon;
          const active = activeId === module.id;
          return <button key={module.id} onClick={() => setActiveId(module.id)} className={`text-left rounded-xl border p-3 transition ${active ? 'bg-[#0B3D2E] text-white border-[#0B3D2E] shadow-sm' : 'bg-white border-[#E8ECEA] text-[#34423A] hover:border-[#18A66A]'}`}>
            <Icon className={`w-4 h-4 mb-2 ${active ? 'text-[#18A66A]' : 'text-[#0B3D2E]'}`} />
            <div className="text-[11px] font-bold">{module.title}</div>
          </button>;
        })}
      </div>

      <div className="bg-white rounded-2xl border border-[#E8ECEA] p-4 md:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div><h3 className="text-sm font-bold text-[#0A0A0A]">{active.title}</h3><p className="text-xs text-[#69736D] mt-1">{active.description}</p></div>
          <div className="relative w-full sm:w-64"><Search className="w-4 h-4 absolute left-3 top-2.5 text-[#69736D]" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher..." className="w-full pl-9 pr-3 py-2 bg-[#F7F8F7] border border-[#E8ECEA] rounded-lg text-xs outline-none focus:border-[#18A66A]" /></div>
        </div>

        {showForm && <form onSubmit={submit} className="p-4 bg-[#F7F8F7] rounded-xl border border-[#E8ECEA] space-y-3">
          <div className="flex items-center justify-between"><h4 className="text-xs font-bold text-[#0B3D2E]">{active.title} — nouvel enregistrement</h4><button type="button" onClick={() => setShowForm(false)} className="text-xs text-[#69736D]">Fermer</button></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {active.fields.map(field => <label key={field.name} className={field.type === 'textarea' ? 'sm:col-span-2 lg:col-span-3 space-y-1' : 'space-y-1'}>
              <span className="text-[11px] font-semibold text-[#46534B]">{field.label}{field.required === false ? ' (facultatif)' : ' *'}</span>
              {field.type === 'textarea' ? <textarea required={field.required !== false} value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} rows={3} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]" /> :
              field.type === 'select' ? <select required={field.required !== false} value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]"><option value="">Choisir...</option>{field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> :
              <input required={field.required !== false} type={field.type || 'text'} value={form[field.name] || ''} onChange={e => setForm(v => ({ ...v, [field.name]: e.target.value }))} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white rounded-lg text-xs outline-none focus:border-[#18A66A]" />}
            </label>)}
          </div>
          <div className="flex justify-end"><button type="submit" disabled={saving} className="px-5 py-2.5 bg-[#0B3D2E] text-white text-xs font-bold rounded-lg disabled:opacity-50">{saving ? 'Enregistrement...' : 'Enregistrer'}</button></div>
        </form>}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((row, index) => <div key={row.id || index} className="border border-[#E8ECEA] rounded-xl p-3 hover:border-[#B8C9BF]">
            <div className="flex items-start justify-between gap-2 mb-2"><div className="text-xs font-bold text-[#0B3D2E]">{formatValue(row[active.summary[0]])}</div><span className="text-[9px] font-semibold px-2 py-1 rounded-full bg-[#EAF4EE] text-[#0B3D2E]">{formatValue(row.status || 'ACTIF')}</span></div>
            <div className="space-y-1">{active.summary.slice(1).map(key => <div key={key} className="flex justify-between gap-2 text-[11px]"><span className="text-[#69736D]">{labels[key] || key}</span><span className="text-[#28352D] text-right break-all">{formatValue(row[key])}</span></div>)}</div>
          </div>)}
          {!filtered.length && <div className="md:col-span-2 xl:col-span-3 text-center py-10 text-xs text-[#69736D]">{loading ? 'Chargement...' : 'Aucun enregistrement trouvé pour le moment.'}</div>}
        </div>
        <div className="text-[10px] text-[#69736D] border-t border-[#E8ECEA] pt-3">{filtered.length} enregistrement(s) affiché(s). Les données sont isolées par établissement et les actions sont journalisées.</div>
      </div>
    </div>
  );
};

export default SchoolOperations;
