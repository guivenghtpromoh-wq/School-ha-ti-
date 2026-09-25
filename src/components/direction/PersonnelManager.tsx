import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/client.ts';
import { Personnel, PersonnelFunction, PersonnelDepartment } from '../../types/index.ts';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import {
  Users,
  UserPlus,
  Search,
  Filter,
  Shield,
  FileText,
  Clock,
  Send,
  MoreVertical,
  CheckCircle,
  AlertCircle,
  X,
  Plus,
  Briefcase,
  Building,
  Upload,
  Lock,
} from 'lucide-react';

interface ExtendedPersonnelDetail {
  personnel: Personnel;
  documents: Array<{ id: string; title: string; documentType: string; fileUrl: string; createdAt: string }>;
  history: Array<{ id: string; action: string; details?: string; createdAt: string; authorName?: string }>;
  permissions: string[];
  user: { id: string; email: string; role: string; isActive: boolean } | null;
  teacher: any | null;
}

const AVAILABLE_PERMISSIONS = [
  { id: 'academic.grades.manage', label: 'Saisie & gestion des notes' },
  { id: 'academic.attendance.take', label: 'Prise des présences' },
  { id: 'academic.courses.manage', label: 'Gestion des devoirs & cours' },
  { id: 'academic.bulletins.view', label: 'Consultation des bulletins' },
  { id: 'academic.bulletins.publish', label: 'Publication des bulletins' },
  { id: 'direction.students.read', label: 'Consulter la liste des élèves' },
  { id: 'direction.students.manage', label: 'Inscrire & modifier les élèves' },
  { id: 'direction.guardians.read', label: 'Consulter les parents/tuteurs' },
  { id: 'direction.teachers.read', label: 'Consulter les enseignants' },
  { id: 'finance.invoices.create', label: 'Émettre des factures de scolarité' },
  { id: 'finance.caisse.record', label: 'Encaisser les paiements au comptoir' },
  { id: 'finance.reports.view', label: 'Consulter les rapports de caisse' },
  { id: 'admin.documents.manage', label: 'Téléverser et gérer les documents' },
  { id: 'communication.broadcast', label: 'Envoyer des communiqués' },
];

export const PersonnelManager: React.FC = () => {
  const { language } = useLanguage();
  const { showToast } = useToast();

  const [personnelList, setPersonnelList] = useState<Personnel[]>([]);
  const [functions, setFunctions] = useState<PersonnelFunction[]>([]);
  const [departments, setDepartments] = useState<PersonnelDepartment[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedFunc, setSelectedFunc] = useState('ALL');
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');

  // Modals & Panels
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showFunctionModal, setShowFunctionModal] = useState(false);
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [showDocUploadModal, setShowDocUploadModal] = useState(false);
  const [showInvitationModal, setShowInvitationModal] = useState(false);
  const [activePersonnel, setActivePersonnel] = useState<ExtendedPersonnelDetail | null>(null);

  // Invitation generated state
  const [generatedInvitation, setGeneratedInvitation] = useState<any | null>(null);

  // Form states
  const [formData, setFormData] = useState({
    matricule: '',
    firstName: '',
    lastName: '',
    gender: 'M' as 'M' | 'F',
    email: '',
    phone: '',
    nationalId: '',
    address: '',
    functionTitle: 'Professeur',
    departmentName: 'Pédagogie',
    contractType: 'CDI' as any,
    contractStartDate: new Date().toISOString().slice(0, 10),
    contractEndDate: '',
    salary: '',
    specialty: '',
    notes: '',
  });

  const [newFunc, setNewFunc] = useState({ name: '', description: '', isTeaching: false });
  const [newDept, setNewDept] = useState({ name: '', description: '' });
  const [newDoc, setNewDoc] = useState({ title: '', documentType: 'CONTRAT', fileUrl: '' });
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Fetch initial data
  const fetchData = async () => {
    setLoading(true);
    try {
      const [pRes, fRes, dRes] = await Promise.all([
        apiRequest<Personnel[]>(`/direction/personnel?functionTitle=${selectedFunc}&department=${selectedDept}&status=${selectedStatus}&search=${encodeURIComponent(search)}`),
        apiRequest<PersonnelFunction[]>('/direction/personnel/functions'),
        apiRequest<PersonnelDepartment[]>('/direction/personnel/departments'),
      ]);
      setPersonnelList(pRes);
      setFunctions(fRes);
      setDepartments(dRes);
    } catch (err: any) {
      showToast('Erreur lors du chargement du personnel: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedFunc, selectedDept, selectedStatus, search]);

  const loadPersonnelDetail = async (id: string) => {
    try {
      const res = await apiRequest<ExtendedPersonnelDetail>(`/direction/personnel/${id}`);
      setActivePersonnel(res);
      setSelectedPerms(res.permissions || []);
      setShowDetailModal(true);
    } catch (err: any) {
      showToast('Impossible de charger le dossier: ' + err.message, 'error');
    }
  };

  const handleCreatePersonnel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/direction/personnel', {
        method: 'POST',
        body: JSON.stringify(formData),
      });
      showToast('Membre du personnel enregistré avec succès.', 'success');
      setShowCreateModal(false);
      // Reset form
      setFormData({
        matricule: '',
        firstName: '',
        lastName: '',
        gender: 'M',
        email: '',
        phone: '',
        nationalId: '',
        address: '',
        functionTitle: functions[0]?.name || 'Professeur',
        departmentName: departments[0]?.name || 'Pédagogie',
        contractType: 'CDI',
        contractStartDate: new Date().toISOString().slice(0, 10),
        contractEndDate: '',
        salary: '',
        specialty: '',
        notes: '',
      });
      fetchData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateFunction = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/direction/personnel/functions', {
        method: 'POST',
        body: JSON.stringify(newFunc),
      });
      showToast('Fonction créée avec succès.', 'success');
      setNewFunc({ name: '', description: '', isTeaching: false });
      setShowFunctionModal(false);
      fetchData();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/direction/personnel/departments', {
        method: 'POST',
        body: JSON.stringify(newDept),
      });
      showToast('Département créé avec succès.', 'success');
      setNewDept({ name: '', description: '' });
      setShowDeptModal(false);
      fetchData();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleUpdatePermissions = async () => {
    if (!activePersonnel) return;
    try {
      await apiRequest(`/direction/personnel/${activePersonnel.personnel.id}/permissions`, {
        method: 'POST',
        body: JSON.stringify({ permissions: selectedPerms }),
      });
      showToast('Permissions mises à jour avec succès.', 'success');
      loadPersonnelDetail(activePersonnel.personnel.id);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePersonnel) return;
    try {
      await apiRequest(`/direction/personnel/${activePersonnel.personnel.id}/documents`, {
        method: 'POST',
        body: JSON.stringify(newDoc),
      });
      showToast('Document ajouté avec succès.', 'success');
      setNewDoc({ title: '', documentType: 'CONTRAT', fileUrl: '' });
      setShowDocUploadModal(false);
      loadPersonnelDetail(activePersonnel.personnel.id);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleGenerateInvitation = async (personnelId: string) => {
    try {
      const res = await apiRequest<{ invitation: any }>(`/direction/personnel/${personnelId}/invitation`, {
        method: 'POST',
      });
      setGeneratedInvitation(res.invitation);
      setShowInvitationModal(true);
      showToast('Invitation sécurisée générée.', 'success');
      if (activePersonnel?.personnel.id === personnelId) {
        loadPersonnelDetail(personnelId);
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleToggleStatus = async (p: Personnel) => {
    const isSuspending = p.status === 'ACTIVE';
    const action = isSuspending ? 'suspend' : 'reactivate';
    if (!confirm(`Confirmez-vous vouloir ${isSuspending ? 'suspendre' : 'réactiver'} ce membre du personnel ?`)) return;

    try {
      await apiRequest(`/direction/personnel/${p.id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ reason: isSuspending ? 'Action administrative' : undefined }),
      });
      showToast(`Statut mis à jour (${isSuspending ? 'Suspendu' : 'Actif'}).`, 'success');
      fetchData();
      if (activePersonnel?.personnel.id === p.id) {
        loadPersonnelDetail(p.id);
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Stats */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#0A0A0A] flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#0B3D2E]" />
            <span>Module Personnel & Équipe</span>
          </h1>
          <p className="text-xs text-[#69736D] mt-1">
            Gérez les personnes travaillant dans l'établissement, leurs fonctions, contrats, permissions et accès sécurisés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setShowFunctionModal(true)}
            className="px-3.5 py-2 border border-[#E8ECEA] hover:bg-[#F7F8F7] text-xs font-semibold text-[#0A0A0A] rounded-lg transition flex items-center gap-1.5 cursor-pointer"
          >
            <Briefcase className="w-3.5 h-3.5 text-[#69736D]" />
            <span>Fonctions</span>
          </button>
          <button
            onClick={() => setShowDeptModal(true)}
            className="px-3.5 py-2 border border-[#E8ECEA] hover:bg-[#F7F8F7] text-xs font-semibold text-[#0A0A0A] rounded-lg transition flex items-center gap-1.5 cursor-pointer"
          >
            <Building className="w-3.5 h-3.5 text-[#69736D]" />
            <span>Départements</span>
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Nouveau Membre</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] p-4 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#69736D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Rechercher par nom, prénom ou matricule..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedFunc}
            onChange={(e) => setSelectedFunc(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
          >
            <option value="ALL">Toutes les fonctions</option>
            {functions.map((f) => (
              <option key={f.id} value={f.name}>
                {f.name}
              </option>
            ))}
          </select>

          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
          >
            <option value="ALL">Tous les départements</option>
            {departments.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
          >
            <option value="ALL">Tous les statuts</option>
            <option value="ACTIVE">Actif</option>
            <option value="SUSPENDED">Suspendu</option>
            <option value="ARCHIVED">Archivé</option>
          </select>
        </div>
      </div>

      {/* Main Personnel Table */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-12 text-center text-xs text-[#69736D] animate-pulse">
            Chargement des fiches du personnel...
          </div>
        ) : personnelList.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Users className="w-8 h-8 text-[#A8B0AC] mx-auto" />
            <p className="text-sm font-semibold text-[#0A0A0A]">Aucun membre du personnel trouvé</p>
            <p className="text-xs text-[#69736D]">
              {search || selectedFunc !== 'ALL' || selectedDept !== 'ALL'
                ? 'Aucun résultat ne correspond à vos filtres.'
                : 'Commencez par ajouter votre premier membre ou enseignant.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] font-semibold">
                  <th className="py-3 px-4">Matricule</th>
                  <th className="py-3 px-4">Nom complet</th>
                  <th className="py-3 px-4">Fonction</th>
                  <th className="py-3 px-4">Département</th>
                  <th className="py-3 px-4">Contrat</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8ECEA]">
                {personnelList.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F7F8F7]/60 transition">
                    <td className="py-3 px-4 font-mono font-medium text-[#0B3D2E]">{p.matricule}</td>
                    <td className="py-3 px-4 font-semibold text-[#0A0A0A]">
                      {p.firstName} {p.lastName}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#0B3D2E]/10 text-[#0B3D2E]">
                        {p.functionTitle}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#69736D]">{p.departmentName || '—'}</td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-[11px] text-[#0A0A0A]">{p.contractType}</span>
                    </td>
                    <td className="py-3 px-4 text-[#69736D]">
                      <div>{p.phone || '—'}</div>
                      <div className="text-[11px] text-[#A8B0AC]">{p.email || ''}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          p.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700'
                            : p.status === 'SUSPENDED'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {p.status === 'ACTIVE' ? 'Actif' : p.status === 'SUSPENDED' ? 'Suspendu' : 'Archivé'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => loadPersonnelDetail(p.id)}
                        className="px-2.5 py-1 text-xs font-semibold text-[#0B3D2E] hover:bg-[#0B3D2E]/10 rounded transition cursor-pointer"
                        title="Dossier complet"
                      >
                        Dossier
                      </button>
                      <button
                        onClick={() => handleGenerateInvitation(p.id)}
                        className="px-2 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded transition cursor-pointer"
                        title="Générer invitation / code d'activation"
                      >
                        Invitation
                      </button>
                      <button
                        onClick={() => handleToggleStatus(p)}
                        className={`px-2 py-1 text-xs font-semibold rounded transition cursor-pointer ${
                          p.status === 'ACTIVE'
                            ? 'text-red-600 hover:bg-red-50'
                            : 'text-emerald-600 hover:bg-emerald-50'
                        }`}
                        title={p.status === 'ACTIVE' ? 'Suspendre' : 'Réactiver'}
                      >
                        {p.status === 'ACTIVE' ? 'Suspendre' : 'Activer'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CREATE PERSONNEL MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-2xl w-full p-6 shadow-xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA] mb-4">
              <h2 className="text-base font-bold text-[#0A0A0A] flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#0B3D2E]" />
                <span>Nouveau membre du personnel</span>
              </h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePersonnel} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Matricule *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: ENS-2026-001"
                    value={formData.matricule}
                    onChange={(e) => setFormData({ ...formData, matricule: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs font-mono focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Prénom *</label>
                  <input
                    type="text"
                    required
                    placeholder="Prénom"
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom *</label>
                  <input
                    type="text"
                    required
                    placeholder="Nom de famille"
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Genre *</label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value as any })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  >
                    <option value="M">Masculin</option>
                    <option value="F">Féminin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Fonction *</label>
                  <select
                    value={formData.functionTitle}
                    onChange={(e) => setFormData({ ...formData, functionTitle: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  >
                    {functions.map((f) => (
                      <option key={f.id} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Département *</label>
                  <select
                    value={formData.departmentName}
                    onChange={(e) => setFormData({ ...formData, departmentName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formData.functionTitle.toLowerCase().includes('prof') && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Spécialité / Discipline d'enseignement</label>
                  <input
                    type="text"
                    placeholder="ex: Mathématiques, Physique, Littérature..."
                    value={formData.specialty}
                    onChange={(e) => setFormData({ ...formData, specialty: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Type de contrat</label>
                  <select
                    value={formData.contractType}
                    onChange={(e) => setFormData({ ...formData, contractType: e.target.value as any })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  >
                    <option value="CDI">CDI (Durée indéterminée)</option>
                    <option value="CDD">CDD (Durée déterminée)</option>
                    <option value="VACATAIRE">Vacataire</option>
                    <option value="TEMPORAIRE">Temporaire</option>
                    <option value="STAGIAIRE">Stagiaire</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Début du contrat</label>
                  <input
                    type="date"
                    value={formData.contractStartDate}
                    onChange={(e) => setFormData({ ...formData, contractStartDate: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Rémunération / Salaire (HTG)</label>
                  <input
                    type="text"
                    placeholder="0.00"
                    value={formData.salary}
                    onChange={(e) => setFormData({ ...formData, salary: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs font-mono focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Téléphone</label>
                  <input
                    type="text"
                    placeholder="+509 ..."
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email</label>
                  <input
                    type="email"
                    placeholder="employe@etablissement.ht"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Numéro CIN / NIF</label>
                  <input
                    type="text"
                    placeholder="Pièce d'identité"
                    value={formData.nationalId}
                    onChange={(e) => setFormData({ ...formData, nationalId: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs font-mono focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-[#E8ECEA] hover:bg-[#F7F8F7] text-xs font-semibold text-[#0A0A0A] rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Enregistrement...' : 'Enregistrer le membre'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETAIL & DOSSIER MODAL */}
      {showDetailModal && activePersonnel && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-4xl w-full p-6 shadow-xl my-8 space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA]">
              <div>
                <h2 className="text-base font-bold text-[#0A0A0A]">
                  Dossier : {activePersonnel.personnel.firstName} {activePersonnel.personnel.lastName}
                </h2>
                <div className="flex items-center gap-3 text-xs text-[#69736D] mt-0.5">
                  <span className="font-mono">Matricule: {activePersonnel.personnel.matricule}</span>
                  <span>•</span>
                  <span>Fonction: {activePersonnel.personnel.functionTitle}</span>
                  <span>•</span>
                  <span>Statut: {activePersonnel.personnel.status}</span>
                </div>
              </div>
              <button
                onClick={() => setShowDetailModal(false)}
                className="text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Dossier Tabs / Sections */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Left Column: Administrative Info */}
              <div className="space-y-4 md:col-span-1 border-r border-[#E8ECEA] pr-4">
                <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-[#0B3D2E]" />
                  <span>Données Administratives</span>
                </h3>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-[#69736D] block">Département:</span>
                    <span className="font-medium text-[#0A0A0A]">{activePersonnel.personnel.departmentName || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D] block">Type de contrat:</span>
                    <span className="font-mono text-[#0A0A0A]">{activePersonnel.personnel.contractType}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D] block">Période:</span>
                    <span className="text-[#0A0A0A]">{activePersonnel.personnel.contractStartDate || '—'} au {activePersonnel.personnel.contractEndDate || 'Indéterminée'}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D] block">Téléphone:</span>
                    <span className="text-[#0A0A0A]">{activePersonnel.personnel.phone || 'Non renseigné'}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D] block">Email:</span>
                    <span className="text-[#0A0A0A]">{activePersonnel.personnel.email || 'Non renseigné'}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D] block">CIN / NIF:</span>
                    <span className="font-mono text-[#0A0A0A]">{activePersonnel.personnel.nationalId || '—'}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E8ECEA]">
                  <button
                    onClick={() => handleGenerateInvitation(activePersonnel.personnel.id)}
                    className="w-full py-2 px-3 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Générer invitation d'accès</span>
                  </button>
                </div>
              </div>

              {/* Middle Column: Permissions & Documents */}
              <div className="space-y-4 md:col-span-1 border-r border-[#E8ECEA] pr-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[#0B3D2E]" />
                    <span>Permissions</span>
                  </h3>
                  <button
                    onClick={handleUpdatePermissions}
                    className="text-[11px] font-semibold text-[#18A66A] hover:underline cursor-pointer"
                  >
                    Sauvegarder
                  </button>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {AVAILABLE_PERMISSIONS.map((perm) => (
                    <label key={perm.id} className="flex items-start gap-2 text-[11px] text-[#0A0A0A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedPerms.includes(perm.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedPerms([...selectedPerms, perm.id]);
                          } else {
                            setSelectedPerms(selectedPerms.filter((p) => p !== perm.id));
                          }
                        }}
                        className="rounded border-[#E8ECEA] text-[#0B3D2E] mt-0.5"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>

                <div className="pt-4 border-t border-[#E8ECEA]">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#0B3D2E]" />
                      <span>Documents</span>
                    </h3>
                    <button
                      onClick={() => setShowDocUploadModal(true)}
                      className="text-[11px] font-semibold text-[#18A66A] hover:underline cursor-pointer flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Ajouter</span>
                    </button>
                  </div>

                  {activePersonnel.documents.length === 0 ? (
                    <p className="text-[11px] text-[#69736D]">Aucun document joint.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {activePersonnel.documents.map((doc) => (
                        <div key={doc.id} className="p-2 rounded border border-[#E8ECEA] bg-[#F7F8F7] flex items-center justify-between text-xs">
                          <div>
                            <div className="font-semibold text-[#0A0A0A]">{doc.title}</div>
                            <div className="text-[10px] text-[#69736D] uppercase">{doc.documentType}</div>
                          </div>
                          <a
                            href={doc.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#0B3D2E] hover:underline text-[11px] font-medium"
                          >
                            Voir
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: History & Audit */}
              <div className="space-y-4 md:col-span-1">
                <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#0B3D2E]" />
                  <span>Historique Administratif</span>
                </h3>

                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {activePersonnel.history.length === 0 ? (
                    <p className="text-xs text-[#69736D]">Aucun historique enregistré.</p>
                  ) : (
                    activePersonnel.history.map((h) => (
                      <div key={h.id} className="p-2.5 rounded-lg border border-[#E8ECEA] bg-[#F7F8F7] text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#0B3D2E] text-[11px]">{h.action}</span>
                          <span className="text-[10px] text-[#69736D] font-mono">
                            {new Date(h.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-[#0A0A0A] text-[11px]">{h.details}</p>
                        {h.authorName && (
                          <div className="text-[10px] text-[#69736D]">Par : {h.authorName}</div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INVITATION DISPLAY MODAL */}
      {showInvitationModal && generatedInvitation && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA]">
              <h2 className="text-base font-bold text-[#0A0A0A] flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600" />
                <span>Invitation sécurisée générée</span>
              </h2>
              <button onClick={() => setShowInvitationModal(false)} className="text-[#69736D] hover:text-[#0A0A0A]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#69736D]">
              Remettez ce code d'activation à <strong>{generatedInvitation.recipient}</strong>. Ce code est à usage unique et permettra de définir son mot de passe en toute sécurité.
            </p>

            <div className="bg-[#F7F8F7] border border-[#E8ECEA] rounded-lg p-4 text-center space-y-2">
              <span className="text-[11px] font-bold text-[#69736D] uppercase tracking-wider block">Code d'activation unique</span>
              <div className="font-mono text-xl font-bold text-[#0B3D2E] tracking-widest selection:bg-[#18A66A]/20">
                {generatedInvitation.rawCode}
              </div>
              <span className="text-[10px] text-[#69736D] block">
                Expire le : {new Date(generatedInvitation.expiresAt).toLocaleDateString()}
              </span>
            </div>

            <div className="text-[11px] text-[#69736D] space-y-1">
              <div>Lien d'activation public :</div>
              <code className="block bg-[#F7F8F7] p-2 rounded border border-[#E8ECEA] text-[#0A0A0A] select-all break-all">
                {window.location.origin}/auth/activate?code={generatedInvitation.rawCode}
              </code>
            </div>

            <div className="pt-2">
              <button
                onClick={() => setShowInvitationModal(false)}
                className="w-full py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE FUNCTION MODAL */}
      {showFunctionModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-sm w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E8ECEA]">
              <h2 className="text-sm font-bold text-[#0A0A0A]">Ajouter une fonction</h2>
              <button onClick={() => setShowFunctionModal(false)} className="text-[#69736D] hover:text-[#0A0A0A]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateFunction} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Titre de la fonction</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Coordonnateur pédagogique"
                  value={newFunc.name}
                  onChange={(e) => setNewFunc({ ...newFunc, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Description</label>
                <textarea
                  placeholder="Rôle et responsabilités..."
                  value={newFunc.description}
                  onChange={(e) => setNewFunc({ ...newFunc, description: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  rows={2}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newFunc.isTeaching}
                  onChange={(e) => setNewFunc({ ...newFunc, isTeaching: e.target.checked })}
                  className="rounded border-[#E8ECEA] text-[#0B3D2E]"
                />
                <span>Fonction d'enseignement (professeur)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowFunctionModal(false)}
                  className="px-3 py-1.5 border border-[#E8ECEA] text-xs font-semibold rounded-lg"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg"
                >
                  Ajouter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE DEPARTMENT MODAL */}
      {showDeptModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-sm w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E8ECEA]">
              <h2 className="text-sm font-bold text-[#0A0A0A]">Ajouter un département</h2>
              <button onClick={() => setShowDeptModal(false)} className="text-[#69736D] hover:text-[#0A0A0A]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDepartment} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom du département</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Département des Sciences"
                  value={newDept.name}
                  onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Description</label>
                <textarea
                  placeholder="Description..."
                  value={newDept.description}
                  onChange={(e) => setNewDept({ ...newDept, description: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  rows={2}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowDeptModal(false)}
                  className="px-3 py-1.5 border border-[#E8ECEA] text-xs font-semibold rounded-lg"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg"
                >
                  Ajouter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DOCUMENT UPLOAD MODAL */}
      {showDocUploadModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-sm w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E8ECEA]">
              <h2 className="text-sm font-bold text-[#0A0A0A]">Joindre un document administratif</h2>
              <button onClick={() => setShowDocUploadModal(false)} className="text-[#69736D] hover:text-[#0A0A0A]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUploadDocument} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Titre du document</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Contrat de travail 2026-2027"
                  value={newDoc.title}
                  onChange={(e) => setNewDoc({ ...newDoc, title: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Catégorie</label>
                <select
                  value={newDoc.documentType}
                  onChange={(e) => setNewDoc({ ...newDoc, documentType: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                >
                  <option value="CONTRAT">Contrat de travail</option>
                  <option value="DIPLOME">Diplôme / Titre</option>
                  <option value="IDENTITE">Pièce d'identité</option>
                  <option value="CERTIFICAT">Certificat médical / Autre</option>
                  <option value="CV">Curriculum Vitae</option>
                  <option value="AUTRE">Autre document</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Lien / URL du document</label>
                <input
                  type="text"
                  required
                  placeholder="https://..."
                  value={newDoc.fileUrl}
                  onChange={(e) => setNewDoc({ ...newDoc, fileUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs font-mono focus:border-[#18A66A] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowDocUploadModal(false)}
                  className="px-3 py-1.5 border border-[#E8ECEA] text-xs font-semibold rounded-lg"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
