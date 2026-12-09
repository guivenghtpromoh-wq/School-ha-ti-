import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../api/client';
import {
  ShieldAlert,
  Building2,
  Inbox,
  Lock,
  LogOut,
  CheckCircle2,
  XCircle,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const PlatformAdminLayout: React.FC = () => {
  const { user, logout, reauthenticate } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'DASHBOARD' | 'INSTITUTIONS' | 'REQUESTS' | 'USERS' | 'PERSONNEL' | 'SUPPORT' | 'REPORTS' | 'SECURITY' | 'AUDIT' | 'SETTINGS'>('DASHBOARD');

  const [stats, setStats] = useState<any>(null);
  const [schools, setSchools] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [personnelList, setPersonnelList] = useState<any[]>([]);
  const [supportData, setSupportData] = useState<any>({ activeTickets: [] });
  const [reports, setReports] = useState<any>(null);
  const [security, setSecurity] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);
  const [schoolDetail, setSchoolDetail] = useState<any>(null);
  const [schoolDetailLoading, setSchoolDetailLoading] = useState(false);
  const [directorInviteData, setDirectorInviteData] = useState({ fullName: '', email: '', phone: '' });
  const [directorInvitation, setDirectorInvitation] = useState<any>(null);

  // New school modal
  const [newSchoolModal, setNewSchoolModal] = useState(false);
  const [newSchoolData, setNewSchoolData] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    email: '',
    adminName: '',
    adminEmail: '',
  });

  // Reauth modal
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [pendingAction, setPendingAction] = useState<((reauthToken: string) => Promise<void>) | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [statsData, sData, rData, aData, uData, pData, support, reportData, securityData, settingsData] = await Promise.all([
        apiFetch<any>('/platform-admin/stats'),
        apiFetch<any[]>('/platform-admin/schools'),
        apiFetch<any[]>('/platform-admin/school-requests'),
        apiFetch<any[]>('/platform-admin/audit'),
        apiFetch<any[]>('/platform-admin/users'),
        apiFetch<any[]>('/platform-admin/personnel'),
        apiFetch<any>('/platform-admin/support'),
        apiFetch<any>('/platform-admin/reports'),
        apiFetch<any>('/platform-admin/security'),
        apiFetch<any>('/platform-admin/settings'),
      ]);
      setStats(statsData || null);
      setSchools(sData || []);
      setRequests(rData || []);
      setAuditLogs(aData || []);
      setUsersList(uData || []);
      setPersonnelList(pData || []);
      setSupportData(support || { activeTickets: [] });
      setReports(reportData || null);
      setSecurity(securityData || null);
      setSettings(settingsData || null);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des données plateforme.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openSchoolDetails = async (schoolId: string) => {
    setSelectedSchoolId(schoolId);
    setSchoolDetail(null);
    setSchoolDetailLoading(true);
    try {
      const detail = await apiFetch<any>(`/platform-admin/schools/${encodeURIComponent(schoolId)}`);
      setSchoolDetail(detail);
    } catch (err: any) {
      showToast(err.message || "Impossible de charger les détails de cet établissement.", "error");
      setSelectedSchoolId(null);
    } finally {
      setSchoolDetailLoading(false);
    }
  };

  const closeSchoolDetails = () => {
    setSelectedSchoolId(null);
    setSchoolDetail(null);
  };

  const handleCreateDirectorInvitation = () => {
    if (!selectedSchoolId) return;
    executeWithReauth(async (reauthToken) => {
      try {
        const result = await apiFetch<any>(`/platform-admin/schools/${encodeURIComponent(selectedSchoolId)}/direction-invitation`, {
          method: 'POST',
          headers: { 'X-Reauth-Token': reauthToken },
          body: JSON.stringify(directorInviteData),
        });
        setDirectorInvitation(result.invitation);
        setDirectorInviteData({ fullName: '', email: '', phone: '' });
        showToast('Invitation du Directeur générée. Copiez le code avant de quitter cette page.', 'success');
        await openSchoolDetails(selectedSchoolId);
      } catch (err: any) {
        showToast(err.message || 'Impossible de générer l’invitation du Directeur.', 'error');
      }
    });
  };

  const executeWithReauth = (action: (reauthToken: string) => Promise<void>) => {
    setPendingAction(() => action);
    setReauthOpen(true);
  };

  const handleReauthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const reauthToken = await reauthenticate(reauthPassword);
      setReauthOpen(false);
      setReauthPassword('');
      if (pendingAction) {
        await pendingAction(reauthToken);
        setPendingAction(null);
      }
    } catch (err: any) {
      showToast(err.message || 'Mot de passe incorrect pour la réauthentification.', 'error');
    }
  };

  const handleApproveRequest = (reqId: string) => {
    executeWithReauth(async () => {
      try {
        await apiFetch(`/platform/school-requests/${reqId}/approve`, { method: 'POST' });
        showToast('Demande approuvée et établissement provisionné !', 'success');
        loadData();
      } catch (err: any) {
        showToast(err.message || 'Erreur lors de l’approbation.', 'error');
      }
    });
  };

  const handleRejectRequest = (reqId: string) => {
    executeWithReauth(async () => {
      try {
        await apiFetch(`/platform/school-requests/${reqId}/reject`, { method: 'POST' });
        showToast('Demande rejetée.', 'info');
        loadData();
      } catch (err: any) {
        showToast(err.message || 'Erreur lors du rejet.', 'error');
      }
    });
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    executeWithReauth(async () => {
      try {
        const created = await apiFetch<any>('/platform-admin/schools', {
          method: 'POST',
          body: JSON.stringify({
            name: newSchoolData.name,
            code: newSchoolData.code,
            address: newSchoolData.address,
            phone: newSchoolData.phone,
            email: newSchoolData.email,
            responsibleName: newSchoolData.adminName,
            responsibleEmail: newSchoolData.adminEmail,
            responsiblePhone: newSchoolData.phone,
            currency: 'HTG',
          }),
        });
        const invitationCode = created?.invitation?.rawCode;
        showToast(
          invitationCode
            ? `École créée. Code d’activation Direction (à usage unique) : ${invitationCode}`
            : 'Nouvelle école créée. Vérifiez les détails de l’invitation.',
          'success'
        );
        setNewSchoolModal(false);
        setNewSchoolData({
          name: '',
          code: '',
          address: '',
          phone: '',
          email: '',
          adminName: '',
          adminEmail: '',
        });
        loadData();
      } catch (err: any) {
        showToast(err.message || 'Erreur lors de la création de l’établissement.', 'error');
      }
    });
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col text-[#0A0A0A]">
      {/* Platform Header */}
      <header className="bg-[#0B3D2E] text-white px-6 py-4 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#18A66A] text-[#0B3D2E] flex items-center justify-center font-black text-lg">
            SH
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight">Platform Admin Console</h1>
              <span className="px-2 py-0.5 rounded-full bg-[#18A66A]/20 text-[#18A66A] text-[10px] font-mono font-bold uppercase tracking-wider">
                Root Authority
              </span>
            </div>
            <p className="text-xs text-white/70">Gestionnaire central des établissements SCHOOL HAÏT</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <div className="text-xs font-semibold">{user?.email}</div>
            <div className="text-[10px] text-[#18A66A] font-mono">Super-Administrateur</div>
          </div>
          <button
            onClick={async () => {
              await logout();
              navigate('/auth/personnel');
            }}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer transition"
            title="Déconnexion"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Navigation Bar */}
      <div className="bg-white border-b border-[#E8ECEA] px-6 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button onClick={() => setActiveTab('DASHBOARD')} className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap ${activeTab === 'DASHBOARD' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-[#F7F8F7]'}`}>Vue générale</button>
          <button
            onClick={() => setActiveTab('INSTITUTIONS')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'INSTITUTIONS'
                ? 'bg-[#0B3D2E] text-white'
                : 'text-[#69736D] hover:bg-[#F7F8F7]'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Établissements ({schools.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('REQUESTS')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'REQUESTS'
                ? 'bg-[#0B3D2E] text-white'
                : 'text-[#69736D] hover:bg-[#F7F8F7]'
            }`}
          >
            <Inbox className="w-4 h-4" />
            <span>Demandes d'adhésion ({requests.filter((r) => r.status === 'PENDING').length})</span>
          </button>

          <button
            onClick={() => setActiveTab('SECURITY')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'SECURITY'
                ? 'bg-[#0B3D2E] text-white'
                : 'text-[#69736D] hover:bg-[#F7F8F7]'
            }`}
          >
            <Lock className="w-4 h-4" />
            <span>Sécurité & Clés</span>
          </button>

          <button
            onClick={() => setActiveTab('AUDIT')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'AUDIT'
                ? 'bg-[#0B3D2E] text-white'
                : 'text-[#69736D] hover:bg-[#F7F8F7]'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Audit Système ({auditLogs.length})</span>
          </button>
          {([
            ['USERS', 'Comptes'],
            ['PERSONNEL', 'Personnel'],
            ['SUPPORT', 'Assistance'],
            ['REPORTS', 'Rapports'],
            ['SETTINGS', 'Paramètres'],
          ] as const).map(([tab, label]) => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap ${activeTab === tab ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-[#F7F8F7]'}`}>{label}</button>
          ))}
        </div>

        <button
          onClick={loadData}
          disabled={loading}
          className="p-2 border border-[#E8ECEA] rounded-xl hover:bg-[#F7F8F7] text-[#69736D] cursor-pointer"
          title="Actualiser"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#18A66A]' : ''}`} />
        </button>
      </div>

      {/* Main Content Body */}
      <main className="flex-1 p-6 max-w-7xl mx-auto w-full">
        {activeTab === 'DASHBOARD' && (
          <div className="space-y-6">
            <div><h2 className="text-xl font-bold">Vue générale de SCHOOL HAÏTI</h2><p className="text-sm text-[#69736D]">Indicateurs consolidés issus de la base de données de la plateforme.</p></div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                ['Établissements', stats?.totalSchools ?? 0],
                ['Écoles actives', stats?.activeSchools ?? 0],
                ['Demandes en attente', stats?.pendingRequests ?? 0],
                ['Comptes utilisateurs', stats?.totalUsers ?? 0],
                ['Personnel', stats?.totalPersonnel ?? 0],
              ].map(([label, value]) => <div key={String(label)} className="bg-white border border-[#E8ECEA] rounded-xl p-4"><p className="text-xs text-[#69736D]">{label}</p><p className="text-2xl font-bold mt-2">{value}</p></div>)}
            </div>
            <div className="bg-white border border-[#E8ECEA] rounded-xl p-5"><h3 className="font-bold text-sm mb-3">Dernières activités</h3>
              {(stats?.recentAuditLogs || []).length === 0 ? <p className="text-sm text-[#69736D]">Aucune activité enregistrée.</p> : (stats.recentAuditLogs || []).map((log:any) => <div key={log.id} className="py-2 border-t border-[#E8ECEA] text-xs"><strong>{log.action}</strong><span className="text-[#69736D]"> — {log.details} — {log.createdAt ? new Date(log.createdAt).toLocaleString('fr-FR') : ''}</span></div>)}
            </div>
          </div>
        )}
        {activeTab === 'USERS' && (
          <div className="space-y-4"><div><h2 className="text-base font-bold">Comptes de la plateforme</h2><p className="text-xs text-[#69736D]">Vue globale des comptes et de leur établissement.</p></div>
            <div className="bg-white border border-[#E8ECEA] rounded-xl overflow-x-auto"><table className="w-full text-xs text-left"><thead className="bg-[#F7F8F7]"><tr>{['Nom','Email','Rôle','Établissement','Statut','Création'].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{usersList.length===0?<tr><td colSpan={6} className="p-6 text-center text-[#69736D]">Aucun compte trouvé.</td></tr>:usersList.map(u=><tr key={u.id} className="border-t border-[#E8ECEA]"><td className="p-3 font-semibold">{u.fullName}</td><td className="p-3">{u.email}</td><td className="p-3">{u.role || 'Plateforme'}</td><td className="p-3">{u.organizationName || 'Plateforme'}</td><td className="p-3">{u.isActive?'Actif':'Inactif'}</td><td className="p-3">{u.createdAt?new Date(u.createdAt).toLocaleDateString('fr-FR'):'—'}</td></tr>)}</tbody></table></div>
          </div>
        )}
        {activeTab === 'PERSONNEL' && (
          <div className="space-y-4"><div><h2 className="text-base font-bold">Personnel des établissements</h2><p className="text-xs text-[#69736D]">Consultation transversale du personnel enregistré.</p></div>
            <div className="bg-white border border-[#E8ECEA] rounded-xl overflow-x-auto"><table className="w-full text-xs text-left"><thead className="bg-[#F7F8F7]"><tr>{['Matricule','Nom','Fonction','Département','Établissement','Statut'].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{personnelList.length===0?<tr><td colSpan={6} className="p-6 text-center text-[#69736D]">Aucun personnel trouvé.</td></tr>:personnelList.map(p=><tr key={p.id} className="border-t border-[#E8ECEA]"><td className="p-3">{p.matricule}</td><td className="p-3 font-semibold">{p.firstName} {p.lastName}</td><td className="p-3">{p.functionTitle}</td><td className="p-3">{p.departmentName}</td><td className="p-3">{p.organizationName}</td><td className="p-3">{p.status}</td></tr>)}</tbody></table></div>
          </div>
        )}
        {activeTab === 'SUPPORT' && (
          <div className="space-y-4"><div><h2 className="text-base font-bold">Assistance et demandes de suivi</h2><p className="text-xs text-[#69736D]">Demandes nécessitant un contact ou des informations complémentaires.</p></div>
            <div className="bg-white border border-[#E8ECEA] rounded-xl overflow-x-auto"><table className="w-full text-xs text-left"><thead className="bg-[#F7F8F7]"><tr>{['Établissement','Contact','Ville','Statut','Dernière mise à jour'].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{(supportData?.activeTickets||[]).length===0?<tr><td colSpan={5} className="p-6 text-center text-[#69736D]">Aucun dossier d’assistance actif.</td></tr>:(supportData.activeTickets||[]).map((t:any)=><tr key={t.id} className="border-t border-[#E8ECEA]"><td className="p-3 font-semibold">{t.institutionName}</td><td className="p-3">{t.email}<br/>{t.phone}</td><td className="p-3">{t.city}</td><td className="p-3">{t.status}</td><td className="p-3">{t.updatedAt?new Date(t.updatedAt).toLocaleString('fr-FR'):'—'}</td></tr>)}</tbody></table></div>
            <p className="text-xs text-[#69736D]">Contact assistance : {supportData?.supportEmail || 'Non configuré'} · État : {supportData?.systemSupportStatus || '—'}</p>
          </div>
        )}
        {activeTab === 'REPORTS' && (
          <div className="space-y-4"><div><h2 className="text-base font-bold">Rapports de la plateforme</h2><p className="text-xs text-[#69736D]">Répartition calculée à partir des données disponibles.</p></div>
            <div className="grid md:grid-cols-3 gap-4">{[
              ['Établissements par statut', reports?.schoolsByStatus || [], 'status'],
              ['Comptes par rôle', reports?.usersByRole || [], 'role'],
              ['Demandes par département', reports?.schoolsByDepartment || [], 'department'],
            ].map(([title, rows, key]:any)=><div key={title} className="bg-white border border-[#E8ECEA] rounded-xl p-4"><h3 className="font-bold text-sm mb-3">{title}</h3>{rows.length===0?<p className="text-xs text-[#69736D]">Aucune donnée.</p>:rows.map((row:any,i:number)=><div key={i} className="flex justify-between py-2 border-t border-[#E8ECEA] text-xs"><span>{row[key]}</span><strong>{row.count}</strong></div>)}</div>)}</div>
            <p className="text-[11px] text-[#69736D]">Généré le {reports?.generatedAt?new Date(reports.generatedAt).toLocaleString('fr-FR'):'—'}</p>
          </div>
        )}
        {activeTab === 'SETTINGS' && (
          <div className="space-y-4"><div><h2 className="text-base font-bold">Paramètres de la plateforme</h2><p className="text-xs text-[#69736D]">Configuration actuellement exposée par le serveur.</p></div>
            <div className="bg-white border border-[#E8ECEA] rounded-xl p-5 grid md:grid-cols-2 gap-4 text-sm">{Object.entries(settings||{}).map(([key,value])=><div key={key} className="border-b border-[#E8ECEA] py-2"><p className="text-xs text-[#69736D]">{key}</p><p className="font-semibold break-words">{String(value)}</p></div>)}</div>
          </div>
        )}
        {activeTab === 'INSTITUTIONS' && selectedSchoolId && (
          <section className="space-y-5">
            <button
              type="button"
              onClick={closeSchoolDetails}
              className="inline-flex items-center gap-2 rounded-lg border border-[#DDE4E0] bg-white px-4 py-2 text-xs font-semibold text-[#0B3D2E] hover:bg-[#F3F7F5]"
            >
              ← Retour aux établissements
            </button>

            {schoolDetailLoading ? (
              <div className="rounded-xl border border-[#E8ECEA] bg-white p-8 text-center text-sm text-[#69736D]">
                Chargement des informations de l’établissement…
              </div>
            ) : schoolDetail ? (
              <>
                <div className="rounded-2xl border border-[#E8ECEA] bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#69736D]">Fiche établissement</p>
                      <h2 className="mt-1 text-xl font-bold text-[#0A0A0A]">{schoolDetail.school?.name || "Établissement"}</h2>
                      <p className="mt-1 text-xs text-[#69736D]">Code : <strong className="font-mono text-[#0B3D2E]">{schoolDetail.school?.code || "—"}</strong></p>
                    </div>
                    <span className="rounded-full bg-[#E5F5EC] px-3 py-1 text-xs font-bold text-[#0B3D2E]">
                      {schoolDetail.school?.status || "Statut inconnu"}
                    </span>
                  </div>
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      ["Comptes utilisateurs", schoolDetail.totalUsers ?? 0],
                      ["Personnel", schoolDetail.totalPersonnel ?? 0],
                      ["Campus", schoolDetail.campuses?.length ?? 0],
                      ["Années scolaires", schoolDetail.academicYears?.length ?? 0],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="rounded-xl bg-[#F7F8F7] p-4">
                        <p className="text-xs text-[#69736D]">{label}</p>
                        <p className="mt-1 text-xl font-bold">{value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                    <div><p className="text-xs text-[#69736D]">Email</p><p className="font-medium break-all">{schoolDetail.school?.email || "Non renseigné"}</p></div>
                    <div><p className="text-xs text-[#69736D]">Téléphone</p><p className="font-medium">{schoolDetail.school?.phone || "Non renseigné"}</p></div>
                    <div className="sm:col-span-2"><p className="text-xs text-[#69736D]">Adresse</p><p className="font-medium">{schoolDetail.school?.address || "Non renseignée"}</p></div>
                    <div><p className="text-xs text-[#69736D]">Date de création</p><p className="font-medium">{schoolDetail.school?.createdAt ? new Date(schoolDetail.school.createdAt).toLocaleDateString("fr-FR") : "—"}</p></div>
                    <div><p className="text-xs text-[#69736D]">Devise configurée</p><p className="font-medium">{schoolDetail.school?.currency || "—"}</p></div>
                  </div>
                </div>

                <div className="grid gap-5 lg:grid-cols-2">
                  <div className="rounded-xl border border-[#E8ECEA] bg-white p-5">
                    <h3 className="text-sm font-bold">Compte(s) Direction</h3>
                    {(schoolDetail.directionUsers || []).length === 0 ? (
                      <>
                        <p className="mt-3 text-xs text-[#69736D]">Aucun compte Direction enregistré. Créez une invitation sécurisée pour le Directeur.</p>
                        <form
                          className="mt-4 space-y-3"
                          onSubmit={(e) => { e.preventDefault(); handleCreateDirectorInvitation(); }}
                        >
                          <div>
                            <label className="mb-1 block text-xs font-semibold">Nom complet du Directeur *</label>
                            <input
                              required
                              minLength={2}
                              value={directorInviteData.fullName}
                              onChange={(e) => setDirectorInviteData({ ...directorInviteData, fullName: e.target.value })}
                              className="w-full rounded-lg border border-[#DDE4E0] px-3 py-2 text-xs"
                              placeholder="Nom et prénom"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold">Adresse email du Directeur *</label>
                            <input
                              required
                              type="email"
                              value={directorInviteData.email}
                              onChange={(e) => setDirectorInviteData({ ...directorInviteData, email: e.target.value })}
                              className="w-full rounded-lg border border-[#DDE4E0] px-3 py-2 text-xs"
                              placeholder="directeur@ecole.ht"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold">Téléphone (facultatif)</label>
                            <input
                              value={directorInviteData.phone}
                              onChange={(e) => setDirectorInviteData({ ...directorInviteData, phone: e.target.value })}
                              className="w-full rounded-lg border border-[#DDE4E0] px-3 py-2 text-xs"
                              placeholder="+509 ..."
                            />
                          </div>
                          <button type="submit" className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white hover:bg-[#18A66A]">
                            Générer l’invitation sécurisée
                          </button>
                        </form>
                        {directorInvitation && (
                          <div className="mt-4 rounded-xl border border-[#E5B13D] bg-[#FFF9E8] p-4">
                            <p className="text-xs font-bold text-[#704D00]">Code d’activation — à usage unique</p>
                            <p className="mt-2 break-all font-mono text-lg font-bold tracking-wider text-[#14213D]">{directorInvitation.rawCode}</p>
                            <p className="mt-2 text-xs text-[#704D00]">Destinataire : {directorInvitation.recipient} · {directorInvitation.email}</p>
                            <p className="mt-1 text-xs text-[#704D00]">Expiration : {new Date(directorInvitation.expiresAt).toLocaleString('fr-FR')}</p>
                            <p className="mt-2 text-xs text-[#704D00]">Notez ou copiez ce code maintenant. Il ne sera plus affiché après avoir quitté cette fiche.</p>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {schoolDetail.directionUsers.map((director: any) => (
                          <div key={director.id} className="border-t border-[#E8ECEA] pt-3">
                            <p className="text-sm font-semibold">{director.fullName}</p>
                            <p className="text-xs text-[#69736D] break-all">{director.email}</p>
                            <p className="text-xs text-[#69736D]">{director.phone || "Téléphone non renseigné"} · {director.isActive ? "Actif" : "Inactif"}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-[#E8ECEA] bg-white p-5">
                    <h3 className="text-sm font-bold">Campus</h3>
                    {(schoolDetail.campuses || []).length === 0 ? (
                      <p className="mt-3 text-xs text-[#69736D]">Aucun campus enregistré.</p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {schoolDetail.campuses.map((campus: any) => (
                          <li key={campus.id} className="border-t border-[#E8ECEA] pt-2 text-xs">
                            <strong>{campus.name || campus.code || "Campus"}</strong>
                            <span className="text-[#69736D]"> · {campus.status || "Statut non précisé"}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E8ECEA] bg-white p-5">
                  <h3 className="text-sm font-bold">Années scolaires</h3>
                  {(schoolDetail.academicYears || []).length === 0 ? (
                    <p className="mt-3 text-xs text-[#69736D]">Aucune année scolaire configurée.</p>
                  ) : (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {schoolDetail.academicYears.map((year: any) => (
                        <div key={year.id} className="rounded-lg bg-[#F7F8F7] p-3 text-xs">
                          <strong>{year.name || year.label || "Année scolaire"}</strong>
                          <span className="block text-[#69736D]">{year.status || (year.isActive ? "Active" : "Non active")}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </section>
        )}

        {activeTab === 'INSTITUTIONS' && !selectedSchoolId && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#0A0A0A]">Établissements scolaires partenaires</h2>
                <p className="text-xs text-[#69736D]">Instances scolaires déployées et isolées</p>
              </div>
              <button
                onClick={() => setNewSchoolModal(true)}
                className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-2 transition cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Provisionner une école</span>
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="p-3.5">Établissement</th>
                      <th className="p-3.5">Code</th>
                      <th className="p-3.5">Contact</th>
                      <th className="p-3.5">Statut</th>
                      <th className="p-3.5">Date de création</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8ECEA]">
                    {schools.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-[#69736D]">
                          Aucun établissement enregistré pour le moment.
                        </td>
                      </tr>
                    ) : (
                      schools.map((s) => (
                        <tr key={s.id} className="hover:bg-[#F7F8F7]/50">
                          <td className="p-3.5">
                            <button
                              type="button"
                              onClick={() => openSchoolDetails(s.id)}
                              className="text-left font-bold text-[#0B3D2E] underline-offset-2 hover:underline focus:outline-none focus:ring-2 focus:ring-[#18A66A] rounded"
                              aria-label={`Voir les détails de ${s.name}`}
                            >
                              {s.name}
                              <span className="mt-1 block text-[10px] font-medium text-[#69736D]">Voir les détails</span>
                            </button>
                          </td>
                          <td className="p-3.5 font-mono text-[#0B3D2E] font-semibold">{s.code}</td>
                          <td className="p-3.5 text-[#69736D]">{s.email || s.phone || 'Non renseigné'}</td>
                          <td className="p-3.5">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#18A66A]/15 text-[#0B3D2E]">
                              {s.status}
                            </span>
                          </td>
                          <td className="p-3.5 text-[#69736D]">
                            {s.createdAt ? new Date(s.createdAt).toLocaleDateString('fr-FR') : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'REQUESTS' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-bold text-[#0A0A0A]">Demandes d'adhésion en attente</h2>
              <p className="text-xs text-[#69736D]">Vérification préalable avant création d'instance</p>
            </div>

            <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="p-3.5">École</th>
                      <th className="p-3.5">Département</th>
                      <th className="p-3.5">Responsable</th>
                      <th className="p-3.5">Contact</th>
                      <th className="p-3.5">Effectif</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8ECEA]">
                    {requests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-[#69736D]">
                          Aucune demande en attente.
                        </td>
                      </tr>
                    ) : (
                      requests.map((r) => (
                        <tr key={r.id} className="hover:bg-[#F7F8F7]/50">
                          <td className="p-3.5 font-bold text-[#0A0A0A]">{r.institutionName}</td>
                          <td className="p-3.5">{r.department} - {r.city}</td>
                          <td className="p-3.5">
                            <div className="font-semibold">{r.responsibleName}</div>
                            <div className="text-[11px] text-[#69736D]">{r.responsibleFunction}</div>
                          </td>
                          <td className="p-3.5 text-[#69736D]">
                            <div>{r.email}</div>
                            <div>{r.phone}</div>
                          </td>
                          <td className="p-3.5 font-mono">{r.estimatedStudentCount}</td>
                          <td className="p-3.5 text-right space-x-2">
                            {r.status === 'PENDING' ? (
                              <>
                                <button
                                  onClick={() => handleApproveRequest(r.id)}
                                  className="px-3 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Approuver
                                </button>
                                <button
                                  onClick={() => handleRejectRequest(r.id)}
                                  className="px-3 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                                >
                                  <XCircle className="w-3.5 h-3.5" /> Rejeter
                                </button>
                              </>
                            ) : (
                              <span className="font-semibold text-xs text-[#69736D]">{r.status}</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'SECURITY' && (
          <div className="space-y-6 max-w-2xl">
            <div className="grid grid-cols-2 gap-3">{[
              ['Sessions totales', security?.totalSessions ?? '—'],
              ['Sessions actives', security?.activeSessions ?? '—'],
              ['Comptes MFA', security?.mfaAdoptionUsers ?? '—'],
              ['Comptes utilisateurs', security?.totalUsers ?? '—'],
            ].map(([label,value])=><div key={String(label)} className="bg-white border border-[#E8ECEA] rounded-xl p-4"><p className="text-xs text-[#69736D]">{label}</p><p className="text-xl font-bold mt-2">{value}</p></div>)}</div>
            <div>
              <h2 className="text-base font-bold text-[#0A0A0A]">Invariants et Sécurité Plateforme</h2>
              <p className="text-xs text-[#69736D]">Contrôles cryptographiques et durcissement des accès</p>
            </div>

            <div className="bg-white rounded-2xl border border-[#E8ECEA] p-6 space-y-4 shadow-xs">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#18A66A] shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-[#0A0A0A]">MFA Obligatoire pour Platform Admin</h4>
                  <p className="text-xs text-[#69736D] mt-0.5">
                    Chiffrement AES-256-GCM au repos des secrets TOTP. Zero plaintext dans les bases ou journaux.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 pt-3 border-t border-[#E8ECEA]">
                <CheckCircle2 className="w-5 h-5 text-[#18A66A] shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-[#0A0A0A]">Isolation Multi-Tenant Complète</h4>
                  <p className="text-xs text-[#69736D] mt-0.5">
                    Toutes les requêtes institutionnelles sont strictement scoped par organizationId côté serveur.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 pt-3 border-t border-[#E8ECEA]">
                <CheckCircle2 className="w-5 h-5 text-[#18A66A] shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-[#0A0A0A]">Messagerie Chiffrée E2EE (P-256 / AES-GCM)</h4>
                  <p className="text-xs text-[#69736D] mt-0.5">
                    Stockage local des clés privées dans IndexedDB. Empreintes cryptographiques vérifiées.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'AUDIT' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-bold text-[#0A0A0A]">Journal d'audit immuable</h2>
              <p className="text-xs text-[#69736D]">Traçabilité de toutes les actions de sécurité de la plateforme</p>
            </div>

            <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="p-3.5">Action</th>
                      <th className="p-3.5">Acteur</th>
                      <th className="p-3.5">Détails</th>
                      <th className="p-3.5">IP</th>
                      <th className="p-3.5">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8ECEA]">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-[#69736D]">
                          Aucun journal d'audit enregistré.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#F7F8F7]/50 font-mono text-[11px]">
                          <td className="p-3.5 font-bold text-[#0B3D2E]">{log.action}</td>
                          <td className="p-3.5">{log.userEmail || log.userFullName || log.userId}</td>
                          <td className="p-3.5 text-[#69736D]">
                            {typeof log.details === 'object' ? JSON.stringify(log.details) : log.details}
                          </td>
                          <td className="p-3.5">{log.ip || '—'}</td>
                          <td className="p-3.5 text-[#69736D]">
                            {log.createdAt ? new Date(log.createdAt).toLocaleString('fr-FR') : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Provision New School Modal */}
      {newSchoolModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-lg w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-[#0A0A0A]">Provisionner un nouvel établissement</h3>
            <form onSubmit={handleCreateSchool} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom de l'école *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Institution Sainte-Rose"
                    value={newSchoolData.name}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Code unique *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: ISR"
                    value={newSchoolData.code}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email officiel *</label>
                  <input
                    type="email"
                    required
                    placeholder="direction@isr.ht"
                    value={newSchoolData.email}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Téléphone</label>
                  <input
                    type="text"
                    placeholder="+509 ..."
                    value={newSchoolData.phone}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#E8ECEA]">
                <h4 className="text-[11px] font-bold uppercase text-[#0B3D2E] mb-2">Administrateur initial</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom *</label>
                    <input
                      type="text"
                      required
                      placeholder="Directeur"
                      value={newSchoolData.adminName}
                      onChange={(e) => setNewSchoolData({ ...newSchoolData, adminName: e.target.value })}
                      className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email admin *</label>
                    <input
                      type="email"
                      required
                      placeholder="directeur@isr.ht"
                      value={newSchoolData.adminEmail}
                      onChange={(e) => setNewSchoolData({ ...newSchoolData, adminEmail: e.target.value })}
                      className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setNewSchoolModal(false)}
                  className="px-4 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Créer l'établissement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reauthentication Modal */}
      {reauthOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 flex items-center justify-center font-bold">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0A0A0A]">Action sensible</h3>
                <p className="text-xs text-[#69736D]">Réauthentification requise</p>
              </div>
            </div>

            <p className="text-xs text-[#69736D] leading-relaxed">
              Pour des raisons de sécurité, veuillez ressaisir votre mot de passe administrateur pour confirmer cette action.
            </p>

            <form onSubmit={handleReauthSubmit} className="space-y-4">
              <div>
                <input
                  type="password"
                  required
                  placeholder="Mot de passe"
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReauthOpen(false);
                    setReauthPassword('');
                    setPendingAction(null);
                  }}
                  className="px-3.5 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0B3D2E] text-white text-xs font-bold rounded-xl hover:bg-[#18A66A] cursor-pointer"
                >
                  Confirmer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PlatformAdminLayout;
