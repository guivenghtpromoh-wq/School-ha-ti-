import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest } from '../../api/client.ts';
import { SchoolRequest, Organization } from '../../types/index.ts';
import {
  ShieldAlert,
  Building,
  FileCheck2,
  Users,
  LogOut,
  BarChart3,
  Shield,
  History,
  LifeBuoy,
  Settings,
  Plus,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Search,
  ExternalLink,
  ChevronRight,
  Eye,
  X,
  Lock,
  RefreshCw,
  Clock,
  Sparkles,
  KeyRound,
} from 'lucide-react';

interface PlatformStats {
  totalSchools: number;
  activeSchools: number;
  pendingRequests: number;
  totalUsers: number;
  totalPersonnel: number;
  recentAuditLogs: any[];
}

const getTabFromPath = (path: string): string => {
  const p = path.toLowerCase();
  if (p.startsWith('/platform-admin/schools/new')) return 'SCHOOLS';
  if (p.startsWith('/platform-admin/schools')) return 'SCHOOLS';
  if (p.startsWith('/platform-admin/school-requests') || p.startsWith('/platform-admin/requests')) return 'REQUESTS';
  if (p.startsWith('/platform-admin/users')) return 'USERS';
  if (p.startsWith('/platform-admin/personnel')) return 'PERSONNEL';
  if (p.startsWith('/platform-admin/support')) return 'SUPPORT';
  if (p.startsWith('/platform-admin/reports')) return 'REPORTS';
  if (p.startsWith('/platform-admin/audit')) return 'AUDIT';
  if (p.startsWith('/platform-admin/security')) return 'SECURITY';
  if (p.startsWith('/platform-admin/settings')) return 'SETTINGS';
  if (p.startsWith('/platform-admin/overview')) return 'DASHBOARD';
  return 'DASHBOARD';
};

const getPathFromTab = (tab: string): string => {
  switch (tab) {
    case 'SCHOOLS': return '/platform-admin/schools';
    case 'REQUESTS': return '/platform-admin/school-requests';
    case 'USERS': return '/platform-admin/users';
    case 'PERSONNEL': return '/platform-admin/personnel';
    case 'SUPPORT': return '/platform-admin/support';
    case 'REPORTS': return '/platform-admin/reports';
    case 'AUDIT': return '/platform-admin/audit';
    case 'SECURITY': return '/platform-admin/security';
    case 'SETTINGS': return '/platform-admin/settings';
    default: return '/platform-admin/dashboard';
  }
};

export const PlatformAdminLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<string>(() =>
    typeof window !== 'undefined' ? getTabFromPath(window.location.pathname) : 'DASHBOARD'
  );

  const navigateTab = (tab: string) => {
    setActiveTab(tab);
    const newPath = getPathFromTab(tab);
    if (typeof window !== 'undefined' && window.location.pathname !== newPath) {
      window.history.pushState(null, '', newPath);
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      const tab = getTabFromPath(window.location.pathname);
      setActiveTab(tab);
      if (window.location.pathname.startsWith('/platform-admin/schools/new')) {
        setShowCreateSchoolModal(true);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Stats
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  // Schools state
  const [schools, setSchools] = useState<any[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<any | null>(null);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [schoolStatusFilter, setSchoolStatusFilter] = useState('ALL');

  // Requests state
  const [requests, setRequests] = useState<SchoolRequest[]>([]);
  const [selectedRequest, setSelectedRequest] = useState<SchoolRequest | null>(null);
  const [requestStatusFilter, setRequestStatusFilter] = useState('ALL');
  const [requestSearch, setRequestSearch] = useState('');

  // Approval Result & Invitation Token
  const [approvedResult, setApprovedResult] = useState<any | null>(null);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // Create School Modal
  const [showCreateSchoolModal, setShowCreateSchoolModal] = useState(false);
  const [newSchoolData, setNewSchoolData] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    email: '',
    currency: 'HTG',
    responsibleName: '',
    responsibleEmail: '',
    responsiblePhone: '',
  });

  // Reauth modal
  const [showReauthModal, setShowReauthModal] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [pendingAction, setPendingAction] = useState<(() => Promise<void>) | null>(null);

  // Other tabs data
  const [globalUsers, setGlobalUsers] = useState<any[]>([]);
  const [globalPersonnel, setGlobalPersonnel] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [securityData, setSecurityData] = useState<any | null>(null);
  const [reportsData, setReportsData] = useState<any | null>(null);
  const [supportData, setSupportData] = useState<any | null>(null);

  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Load Dashboard Stats
  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const data = await apiRequest<PlatformStats>('/platform-admin/stats');
      setStats(data);
    } catch (err: any) {
      console.warn('Failed loading platform stats', err);
    } finally {
      setLoadingStats(false);
    }
  };

  // Load Schools
  const loadSchools = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<any[]>(`/platform-admin/schools?status=${schoolStatusFilter}&search=${encodeURIComponent(schoolSearch)}`);
      setSchools(data);
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Load Requests
  const loadRequests = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<SchoolRequest[]>(`/platform-admin/school-requests?status=${requestStatusFilter}&search=${encodeURIComponent(requestSearch)}`);
      setRequests(data);
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  useEffect(() => {
    if (activeTab === 'SCHOOLS') loadSchools();
    if (activeTab === 'REQUESTS') loadRequests();
    if (activeTab === 'USERS') {
      apiRequest<any[]>('/platform-admin/users').then(setGlobalUsers).catch(console.warn);
    }
    if (activeTab === 'PERSONNEL') {
      apiRequest<any[]>('/platform-admin/personnel').then(setGlobalPersonnel).catch(console.warn);
    }
    if (activeTab === 'AUDIT') {
      apiRequest<any[]>('/platform-admin/audit').then(setAuditLogs).catch(console.warn);
    }
    if (activeTab === 'SECURITY') {
      apiRequest<any>('/platform-admin/security').then(setSecurityData).catch(console.warn);
    }
    if (activeTab === 'REPORTS') {
      apiRequest<any>('/platform-admin/reports').then(setReportsData).catch(console.warn);
    }
    if (activeTab === 'SUPPORT') {
      apiRequest<any>('/platform-admin/support').then(setSupportData).catch(console.warn);
    }
  }, [activeTab, schoolStatusFilter, schoolSearch, requestStatusFilter, requestSearch]);

  // Section 8: Atomic Approval of a school request
  const handleApproveRequest = async (requestId: string) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<any>(`/platform-admin/school-requests/${requestId}/approve`, {
        method: 'POST',
      });
      setApprovedResult(res);
      setActionMessage('Établissement approuvé avec succès et invitation Direction générée !');
      loadRequests();
      loadStats();
    } catch (err: any) {
      setErrorMessage(err.message || 'Échec de l’approbation.');
    } finally {
      setLoading(false);
    }
  };

  // Reject Request
  const handleRejectRequest = async () => {
    if (!selectedRequest) return;
    setLoading(true);
    try {
      await apiRequest(`/platform-admin/school-requests/${selectedRequest.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reviewNotes: rejectReason }),
      });
      setActionMessage('La demande a été rejetée.');
      setShowRejectModal(false);
      setSelectedRequest(null);
      setRejectReason('');
      loadRequests();
      loadStats();
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Create School Manually
  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<any>('/platform-admin/schools', {
        method: 'POST',
        body: JSON.stringify(newSchoolData),
      });
      setApprovedResult({
        organization: { name: newSchoolData.name, code: res.code },
        invitation: res.invitation,
      });
      setShowCreateSchoolModal(false);
      setActionMessage('Établissement provisionné avec succès.');
      loadSchools();
      loadStats();
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Re-authentication confirmation for sensitive actions
  const triggerSensitiveAction = (action: () => Promise<void>) => {
    setPendingAction(() => action);
    setShowReauthModal(true);
  };

  const handleVerifyReauth = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/platform-admin/reauth', {
        method: 'POST',
        body: JSON.stringify({ password: reauthPassword }),
      });
      setShowReauthModal(false);
      setReauthPassword('');
      if (pendingAction) {
        await pendingAction();
        setPendingAction(null);
      }
    } catch (err: any) {
      setErrorMessage('Mot de passe administrateur incorrect.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col font-sans selection:bg-[#18A66A]/20 selection:text-[#0B3D2E]">
      {/* Platform Admin Top Header */}
      <header className="bg-[#141816] text-white border-b border-[#1B211E] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-sm border border-[#18A66A]/40 shadow-sm">
              SH
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-tight text-white">SCHOOL HAÏT</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#18A66A] text-[#0A0A0A] uppercase tracking-wider">
                  Platform Admin
                </span>
              </div>
              <span className="text-[11px] text-[#A8B0AC]">Supervision & Gouvernance des Établissements</span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-white">{user?.fullName || 'Super Admin'}</div>
              <div className="text-[10px] text-[#A8B0AC] font-mono">{user?.email}</div>
            </div>
            <button
              onClick={logout}
              className="p-2 rounded-lg bg-[#1B211E] hover:bg-[#252C28] text-[#A8B0AC] hover:text-white transition cursor-pointer"
              title="Déconnexion"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Platform Navigation Bar */}
        <div className="border-t border-[#1B211E] bg-[#141816] overflow-x-auto">
          <div className="max-w-7xl mx-auto px-4 md:px-6 flex items-center gap-1 py-1">
            {[
              { id: 'DASHBOARD', label: 'Tableau de bord', icon: BarChart3 },
              { id: 'SCHOOLS', label: 'Établissements', icon: Building, badge: stats?.totalSchools },
              { id: 'REQUESTS', label: 'Demandes d\'ouverture', icon: FileCheck2, badge: stats?.pendingRequests },
              { id: 'USERS', label: 'Utilisateurs globaux', icon: Users },
              { id: 'PERSONNEL', label: 'Personnel global', icon: Users },
              { id: 'REPORTS', label: 'Rapports & Territoire', icon: BarChart3 },
              { id: 'SUPPORT', label: 'Assistance & Support', icon: LifeBuoy },
              { id: 'SECURITY', label: 'Sécurité & Sessions', icon: Shield },
              { id: 'AUDIT', label: 'Journal d\'audit', icon: History },
              { id: 'SETTINGS', label: 'Paramètres', icon: Settings },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => navigateTab(tab.id)}
                  className={`px-3 py-2 rounded-md text-xs font-medium flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
                    isActive
                      ? 'bg-[#0B3D2E] text-white font-semibold'
                      : 'text-[#A8B0AC] hover:text-white hover:bg-[#1B211E]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-[#18A66A] text-[#0A0A0A]">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl w-full mx-auto px-4 md:px-6 py-6 flex-1 space-y-6">
        {/* Flash Notifications */}
        {actionMessage && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600" />
              <span>{actionMessage}</span>
            </div>
            <button onClick={() => setActionMessage(null)} className="text-emerald-700 hover:text-emerald-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <span>{errorMessage}</span>
            </div>
            <button onClick={() => setErrorMessage(null)} className="text-red-700 hover:text-red-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 1. DASHBOARD OVERVIEW TAB */}
        {activeTab === 'DASHBOARD' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm">
                <span className="text-xs font-semibold text-[#69736D] block">Établissements Actifs</span>
                <div className="text-2xl font-bold text-[#0B3D2E] mt-1 font-mono">
                  {stats?.activeSchools ?? '—'}
                </div>
                <span className="text-[11px] text-[#A8B0AC] mt-0.5 block">Sur {stats?.totalSchools ?? 0} au total</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm">
                <span className="text-xs font-semibold text-[#69736D] block">Demandes en attente</span>
                <div className="text-2xl font-bold text-amber-600 mt-1 font-mono">
                  {stats?.pendingRequests ?? '—'}
                </div>
                <span className="text-[11px] text-[#A8B0AC] mt-0.5 block">À examiner</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm">
                <span className="text-xs font-semibold text-[#69736D] block">Utilisateurs enregistrés</span>
                <div className="text-2xl font-bold text-[#0A0A0A] mt-1 font-mono">
                  {stats?.totalUsers ?? '—'}
                </div>
                <span className="text-[11px] text-[#A8B0AC] mt-0.5 block">Tous rôles confondus</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm">
                <span className="text-xs font-semibold text-[#69736D] block">Personnel & Enseignants</span>
                <div className="text-2xl font-bold text-[#0A0A0A] mt-1 font-mono">
                  {stats?.totalPersonnel ?? '—'}
                </div>
                <span className="text-[11px] text-[#A8B0AC] mt-0.5 block">Équipes scolaires</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm">
                <span className="text-xs font-semibold text-[#69736D] block">Statut Plateforme</span>
                <div className="text-sm font-bold text-emerald-600 mt-2 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>OPÉRATIONNEL</span>
                </div>
                <span className="text-[11px] text-[#A8B0AC] mt-1 block">Toutes instances saines</span>
              </div>
            </div>

            {/* Quick Actions & Recent Platform Logs */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1 bg-white p-5 rounded-xl border border-[#E8ECEA] shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-[#0A0A0A]">Actions Rapides Plateforme</h3>
                <div className="space-y-2">
                  <button
                    onClick={() => setActiveTab('REQUESTS')}
                    className="w-full text-left p-3 rounded-lg border border-[#E8ECEA] hover:bg-[#F7F8F7] transition flex items-center justify-between text-xs cursor-pointer"
                  >
                    <div>
                      <div className="font-semibold text-[#0A0A0A]">Traiter les demandes d'ouverture</div>
                      <div className="text-[#69736D]">{stats?.pendingRequests ?? 0} dossier(s) en attente</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#69736D]" />
                  </button>

                  <button
                    onClick={() => {
                      setActiveTab('SCHOOLS');
                      setShowCreateSchoolModal(true);
                    }}
                    className="w-full text-left p-3 rounded-lg border border-[#E8ECEA] hover:bg-[#F7F8F7] transition flex items-center justify-between text-xs cursor-pointer"
                  >
                    <div>
                      <div className="font-semibold text-[#0A0A0A]">Provisionner un établissement</div>
                      <div className="text-[#69736D]">Création manuelle avec invitation Direction</div>
                    </div>
                    <Plus className="w-4 h-4 text-[#69736D]" />
                  </button>

                  <button
                    onClick={() => setActiveTab('AUDIT')}
                    className="w-full text-left p-3 rounded-lg border border-[#E8ECEA] hover:bg-[#F7F8F7] transition flex items-center justify-between text-xs cursor-pointer"
                  >
                    <div>
                      <div className="font-semibold text-[#0A0A0A]">Auditer les opérations</div>
                      <div className="text-[#69736D]">Traçabilité immuable des actions</div>
                    </div>
                    <History className="w-4 h-4 text-[#69736D]" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-[#E8ECEA] shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0A0A0A]">Dernières opérations d'audit</h3>
                  <button
                    onClick={() => setActiveTab('AUDIT')}
                    className="text-xs text-[#0B3D2E] hover:underline font-semibold cursor-pointer"
                  >
                    Tout voir &rarr;
                  </button>
                </div>

                <div className="divide-y divide-[#E8ECEA] text-xs">
                  {stats?.recentAuditLogs?.length ? (
                    stats.recentAuditLogs.map((log: any) => (
                      <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                        <div>
                          <span className="font-semibold text-[#0B3D2E] font-mono text-[11px]">
                            {log.action}
                          </span>
                          <p className="text-[11px] text-[#69736D] truncate max-w-md">{log.details}</p>
                        </div>
                        <span className="text-[10px] text-[#A8B0AC] font-mono whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="py-4 text-[#69736D]">Aucun événement d'audit récent.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. SCHOOLS TAB */}
        {activeTab === 'SCHOOLS' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#69736D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Rechercher par nom ou code d'établissement..."
                  value={schoolSearch}
                  onChange={(e) => setSchoolSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="flex items-center gap-3">
                <select
                  value={schoolStatusFilter}
                  onChange={(e) => setSchoolStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                >
                  <option value="ALL">Tous les statuts</option>
                  <option value="ACTIVE">Actif</option>
                  <option value="SUSPENDED">Suspendu</option>
                  <option value="ARCHIVED">Archivé</option>
                </select>

                <button
                  onClick={() => setShowCreateSchoolModal(true)}
                  className="px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nouvel Établissement</span>
                </button>
              </div>
            </div>

            {/* Schools Table */}
            <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] font-semibold">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Établissement</th>
                    <th className="py-3 px-4">Utilisateurs</th>
                    <th className="py-3 px-4">Personnel</th>
                    <th className="py-3 px-4">Coordonnées</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEA]">
                  {schools.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F7F8F7]/60 transition">
                      <td className="py-3 px-4 font-mono font-bold text-[#0B3D2E]">{s.code}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0A0A0A]">{s.name}</div>
                        <div className="text-[11px] text-[#69736D]">{s.address || '—'}</div>
                      </td>
                      <td className="py-3 px-4 font-mono font-medium">{s.usersCount ?? 0}</td>
                      <td className="py-3 px-4 font-mono font-medium">{s.personnelCount ?? 0}</td>
                      <td className="py-3 px-4 text-[#69736D]">
                        <div>{s.phone || '—'}</div>
                        <div className="text-[11px] text-[#A8B0AC]">{s.email || ''}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                            s.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : s.status === 'SUSPENDED'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {s.status === 'ACTIVE' ? 'Actif' : s.status === 'SUSPENDED' ? 'Suspendu' : 'Archivé'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={async () => {
                            const detail = await apiRequest<any>(`/platform-admin/schools/${s.id}`);
                            setSelectedSchool(detail);
                          }}
                          className="px-2.5 py-1 text-xs font-semibold text-[#0B3D2E] hover:bg-[#0B3D2E]/10 rounded transition cursor-pointer"
                        >
                          Détails
                        </button>
                        {s.status === 'ACTIVE' ? (
                          <button
                            onClick={() =>
                              triggerSensitiveAction(async () => {
                                await apiRequest(`/platform-admin/schools/${s.id}/suspend`, { method: 'POST' });
                                setActionMessage(`Établissement ${s.name} suspendu.`);
                                loadSchools();
                              })
                            }
                            className="px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 rounded transition cursor-pointer"
                          >
                            Suspendre
                          </button>
                        ) : (
                          <button
                            onClick={async () => {
                              await apiRequest(`/platform-admin/schools/${s.id}/reactivate`, { method: 'POST' });
                              setActionMessage(`Établissement ${s.name} réactivé.`);
                              loadSchools();
                            }}
                            className="px-2 py-1 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 rounded transition cursor-pointer"
                          >
                            Réactiver
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. SCHOOL REQUESTS TAB (Prompt Section 7 & 8) */}
        {activeTab === 'REQUESTS' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#69736D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Rechercher par nom d'établissement, ville ou email..."
                  value={requestSearch}
                  onChange={(e) => setRequestSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <select
                value={requestStatusFilter}
                onChange={(e) => setRequestStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
              >
                <option value="ALL">Tous les statuts de workflow</option>
                <option value="PENDING">PENDING (En attente)</option>
                <option value="UNDER_REVIEW">UNDER_REVIEW (À l'examen)</option>
                <option value="CONTACTED">CONTACTED (Contacté)</option>
                <option value="NEEDS_INFORMATION">NEEDS_INFORMATION (Compléments requis)</option>
                <option value="APPROVED">APPROVED (Approuvé)</option>
                <option value="REJECTED">REJECTED (Rejeté)</option>
                <option value="CANCELLED">CANCELLED (Annulé)</option>
              </select>
            </div>

            {/* Requests Table */}
            <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] font-semibold">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Établissement</th>
                    <th className="py-3 px-4">Localisation</th>
                    <th className="py-3 px-4">Responsable</th>
                    <th className="py-3 px-4">Effectif estimé</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEA]">
                  {requests.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F7F8F7]/60 transition">
                      <td className="py-3 px-4 font-mono text-[#69736D] whitespace-nowrap">
                        {new Date(r.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0A0A0A]">{r.institutionName}</div>
                        <div className="text-[11px] text-[#69736D]">{r.institutionType}</div>
                      </td>
                      <td className="py-3 px-4 text-[#69736D]">
                        <div>{r.city}, {r.department}</div>
                        <div className="text-[11px] text-[#A8B0AC]">{r.address}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0A0A0A]">{r.responsibleName}</div>
                        <div className="text-[11px] text-[#69736D]">{r.responsibleFunction}</div>
                        <div className="text-[11px] text-[#A8B0AC]">{r.phone}</div>
                      </td>
                      <td className="py-3 px-4 font-mono font-medium">{r.estimatedStudentCount} élèves</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                            r.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : r.status === 'PENDING'
                              ? 'bg-amber-50 text-amber-700'
                              : r.status === 'REJECTED'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedRequest(r)}
                          className="px-2.5 py-1 text-xs font-semibold text-[#0B3D2E] hover:bg-[#0B3D2E]/10 rounded transition cursor-pointer"
                        >
                          Examiner
                        </button>
                        {r.status !== 'APPROVED' && r.status !== 'REJECTED' && (
                          <>
                            <button
                              onClick={() => handleApproveRequest(r.id)}
                              className="px-2.5 py-1 text-xs font-semibold bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded transition cursor-pointer"
                              title="Approbation atomique et création"
                            >
                              Approuver
                            </button>
                            <button
                              onClick={() => {
                                setSelectedRequest(r);
                                setShowRejectModal(true);
                              }}
                              className="px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 rounded transition cursor-pointer"
                            >
                              Rejeter
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. USERS TAB */}
        {activeTab === 'USERS' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm">
              <h2 className="text-sm font-bold text-[#0A0A0A]">Comptes Utilisateurs de la Plateforme</h2>
              <p className="text-xs text-[#69736D] mt-0.5">Vue globale des comptes élèves, professeurs, parents et directions.</p>
            </div>

            <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] font-semibold">
                    <th className="py-3 px-4">Identifiant / Matricule</th>
                    <th className="py-3 px-4">Nom complet</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Rôle</th>
                    <th className="py-3 px-4">Établissement</th>
                    <th className="py-3 px-4">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEA]">
                  {globalUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F7F8F7]/60 transition">
                      <td className="py-3 px-4 font-mono font-medium text-[#0B3D2E]">{u.institutionalId}</td>
                      <td className="py-3 px-4 font-semibold text-[#0A0A0A]">{u.fullName}</td>
                      <td className="py-3 px-4 text-[#69736D]">{u.email}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#0B3D2E]/10 text-[#0B3D2E]">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#69736D]">
                        {u.organizationName ? `${u.organizationName} (${u.organizationCode})` : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold ${u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                          {u.isActive ? 'ACTIF' : 'INACTIF'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 5. AUDIT TAB */}
        {activeTab === 'AUDIT' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-sm flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0A0A0A]">Journal d'audit immuable</h2>
                <p className="text-xs text-[#69736D] mt-0.5">Traçabilité complète des opérations critiques, IP et acteurs.</p>
              </div>
              <button
                onClick={() => apiRequest<any[]>('/platform-admin/audit').then(setAuditLogs)}
                className="px-3 py-1.5 border border-[#E8ECEA] text-xs font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#F7F8F7] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#69736D]" />
                <span>Actualiser</span>
              </button>
            </div>

            <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] font-semibold">
                    <th className="py-3 px-4">Horodatage</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Entité</th>
                    <th className="py-3 px-4">Détails</th>
                    <th className="py-3 px-4">Auteur</th>
                    <th className="py-3 px-4">Adresse IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEA]">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#F7F8F7]/60 transition">
                      <td className="py-3 px-4 font-mono text-[#69736D] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#0B3D2E]">{log.action}</td>
                      <td className="py-3 px-4 text-[#69736D]">{log.entity}</td>
                      <td className="py-3 px-4 text-[#0A0A0A] max-w-sm truncate">{log.details}</td>
                      <td className="py-3 px-4 text-[#69736D]">
                        {log.userFullName || log.userId}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#A8B0AC]">{log.ip || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 6. SECURITY TAB */}
        {activeTab === 'SECURITY' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-xl border border-[#E8ECEA] shadow-sm space-y-1">
                <span className="text-xs font-semibold text-[#69736D]">Sessions Actives</span>
                <div className="text-2xl font-bold font-mono text-[#0B3D2E]">{securityData?.activeSessions ?? '—'}</div>
                <span className="text-[11px] text-[#A8B0AC]">Sur {securityData?.totalSessions ?? 0} historiques</span>
              </div>
              <div className="bg-white p-5 rounded-xl border border-[#E8ECEA] shadow-sm space-y-1">
                <span className="text-xs font-semibold text-[#69736D]">Adoption MFA</span>
                <div className="text-2xl font-bold font-mono text-[#18A66A]">{securityData?.mfaAdoptionUsers ?? '—'}</div>
                <span className="text-[11px] text-[#A8B0AC]">Administrateurs & personnels</span>
              </div>
              <div className="bg-white p-5 rounded-xl border border-[#E8ECEA] shadow-sm space-y-1">
                <span className="text-xs font-semibold text-[#69736D]">Posture Globale</span>
                <div className="text-sm font-bold text-emerald-700 flex items-center gap-1.5 mt-2">
                  <Shield className="w-4 h-4 text-emerald-600" />
                  <span>CONFORME & PROTÉGÉ</span>
                </div>
                <span className="text-[11px] text-[#A8B0AC]">Chiffrement en transit & au repos</span>
              </div>
            </div>

            <div className="bg-white p-6 rounded-xl border border-[#E8ECEA] shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-[#0A0A0A]">Politique de Sécurité SCHOOL HAÏT</h3>
              <ul className="space-y-2 text-xs text-[#69736D]">
                <li className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-[#18A66A]" />
                  <span>Isolation stricte multi-tenant vérifiée cryptographiquement côté serveur sur chaque requête.</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-[#18A66A]" />
                  <span>Tokens d'activation à usage unique stockés sous forme de condensat SHA-256 uniquement.</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-[#18A66A]" />
                  <span>Mots de passe hachés avec Bcrypt (12 tours de sel).</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-[#18A66A]" />
                  <span>Protection contre les attaques CSRF et limitation de débit (Rate Limiting) sur tous les points d'entrée d'authentification.</span>
                </li>
              </ul>
            </div>
          </div>
        )}

        {/* 7. SETTINGS TAB */}
        {activeTab === 'SETTINGS' && (
          <div className="bg-white p-6 rounded-xl border border-[#E8ECEA] shadow-sm space-y-4 max-w-2xl">
            <h2 className="text-base font-bold text-[#0A0A0A]">Paramètres de la Plateforme</h2>
            <div className="space-y-3 text-xs">
              <div className="p-3 bg-[#F7F8F7] rounded-lg border border-[#E8ECEA]">
                <span className="font-semibold text-[#0A0A0A] block">Identité autorisée du Platform Admin</span>
                <span className="font-mono text-[#0B3D2E]">michelguiveng@gmail.com</span>
              </div>
              <div className="p-3 bg-[#F7F8F7] rounded-lg border border-[#E8ECEA]">
                <span className="font-semibold text-[#0A0A0A] block">Création publique d'écoles</span>
                <span className="text-red-700 font-semibold">Strictement désactivée</span>
                <p className="text-[11px] text-[#69736D] mt-0.5">Seul le workflow formel de school_requests permet la provision après vérification administrative.</p>
              </div>
              <div className="p-3 bg-[#F7F8F7] rounded-lg border border-[#E8ECEA]">
                <span className="font-semibold text-[#0A0A0A] block">Version du système</span>
                <span className="font-mono text-[#69736D]">1.0.0 Production Core</span>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* APPROVAL RESULT MODAL: Shows Direction invitation token (Prompt Section 8 & 9) */}
      {approvedResult && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA]">
              <h2 className="text-base font-bold text-[#0A0A0A] flex items-center gap-2">
                <CheckCircle className="w-5 h-5 text-emerald-600" />
                <span>Établissement Approuvé</span>
              </h2>
              <button onClick={() => setApprovedResult(null)} className="text-[#69736D] hover:text-[#0A0A0A]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#69736D]">
              L'établissement <strong>{approvedResult.organization.name}</strong> ({approvedResult.organization.code}) a été provisionné avec succès.
            </p>

            <div className="bg-[#F7F8F7] border border-[#E8ECEA] rounded-lg p-4 text-center space-y-2">
              <span className="text-[11px] font-bold text-[#69736D] uppercase tracking-wider block">
                Code d'activation Direction (Usage unique)
              </span>
              <div className="font-mono text-2xl font-bold text-[#0B3D2E] tracking-widest selection:bg-[#18A66A]/20">
                {approvedResult.invitation.rawCode}
              </div>
              <span className="text-[10px] text-[#69736D] block">
                Masqué : {approvedResult.invitation.maskedCode} • Expire le {new Date(approvedResult.invitation.expiresAt).toLocaleDateString()}
              </span>
            </div>

            <div className="text-[11px] text-[#69736D] space-y-1">
              <div className="font-semibold text-[#0A0A0A]">Lien d'activation pour la Direction :</div>
              <code className="block bg-[#F7F8F7] p-2.5 rounded border border-[#E8ECEA] text-[#0A0A0A] select-all break-all text-[11px]">
                {window.location.origin}{approvedResult.invitation.activationUrl}
              </code>
            </div>

            <div className="pt-2">
              <button
                onClick={() => setApprovedResult(null)}
                className="w-full py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg transition cursor-pointer"
              >
                Terminer et fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE SCHOOL MODAL */}
      {showCreateSchoolModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-lg w-full p-6 shadow-xl my-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA]">
              <h2 className="text-base font-bold text-[#0A0A0A] flex items-center gap-2">
                <Building className="w-4 h-4 text-[#0B3D2E]" />
                <span>Créer un établissement manuellement</span>
              </h2>
              <button onClick={() => setShowCreateSchoolModal(false)} className="text-[#69736D] hover:text-[#0A0A0A]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSchool} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom de l'école *</label>
                  <input
                    type="text"
                    required
                    placeholder="Nom officiel"
                    value={newSchoolData.name}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Code institutionnel *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: SCH-2026"
                    value={newSchoolData.code}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, code: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg font-mono focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Adresse complète</label>
                <input
                  type="text"
                  placeholder="Adresse"
                  value={newSchoolData.address}
                  onChange={(e) => setNewSchoolData({ ...newSchoolData, address: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Téléphone</label>
                  <input
                    type="text"
                    placeholder="+509 ..."
                    value={newSchoolData.phone}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email établissement</label>
                  <input
                    type="email"
                    placeholder="contact@ecole.ht"
                    value={newSchoolData.email}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#E8ECEA]">
                <h4 className="font-bold text-[#0B3D2E] text-[11px] uppercase tracking-wider mb-2">
                  Responsable Direction (pour invitation)
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom complet *</label>
                    <input
                      type="text"
                      required
                      placeholder="Nom du Directeur"
                      value={newSchoolData.responsibleName}
                      onChange={(e) => setNewSchoolData({ ...newSchoolData, responsibleName: e.target.value })}
                      className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email Direction *</label>
                    <input
                      type="email"
                      required
                      placeholder="direction@ecole.ht"
                      value={newSchoolData.responsibleEmail}
                      onChange={(e) => setNewSchoolData({ ...newSchoolData, responsibleEmail: e.target.value })}
                      className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowCreateSchoolModal(false)}
                  className="px-3 py-2 border border-[#E8ECEA] text-xs font-semibold rounded-lg"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg"
                >
                  {loading ? 'Création...' : 'Créer et générer invitation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RE-AUTH MODAL FOR SENSITIVE ACTIONS */}
      {showReauthModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-red-600">
              <Lock className="w-5 h-5" />
              <h3 className="text-sm font-bold text-[#0A0A0A]">Action critique — Ré-authentification</h3>
            </div>
            <p className="text-xs text-[#69736D]">
              Cette opération nécessite la confirmation du mot de passe de votre compte Platform Admin.
            </p>

            <form onSubmit={handleVerifyReauth} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Mot de passe Platform Admin</label>
                <input
                  type="password"
                  required
                  placeholder="Confirmez votre mot de passe"
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => {
                    setShowReauthModal(false);
                    setReauthPassword('');
                    setPendingAction(null);
                  }}
                  className="px-3 py-1.5 border border-[#E8ECEA] text-xs font-semibold rounded-lg"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg"
                >
                  Confirmer l'opération
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
