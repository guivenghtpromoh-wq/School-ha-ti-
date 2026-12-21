import React, { useState, useEffect, useMemo } from 'react';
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
  Menu,
  X,
  LayoutDashboard,
  Users,
  UserCog,
  UserPlus,
  Headset,
  Settings,
  KeyRound,
  BarChart3,
  ShieldCheck,
  ScrollText,
  GraduationCap,
  UserRound,
  MoreHorizontal,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AreaChart, BarList, DonutChart, KpiCard, LinkAction, Panel, Pipeline, formatNumber } from '../dashboard/charts';
const ProfileSettings = React.lazy(() => import('../dashboard/ProfileSettings'));
const AccountSecuritySettings = React.lazy(() => import('../dashboard/AccountSecuritySettings'));

const filterPlatformRows = (rows: any[], query: string, fields: string[]) => {
  const term = query.trim().toLocaleLowerCase('fr');
  if (!term) return rows;
  return rows.filter((row) => fields.some((field) => String(field.split('.').reduce((value: any, key) => value?.[key], row) ?? '').toLocaleLowerCase('fr').includes(term)));
};

const platformPermissionOptions = [
  ['platform.schools.read', 'Lire les établissements'],
  ['platform.schools.create', 'Créer un établissement'],
  ['platform.schools.update', 'Modifier un établissement'],
  ['platform.schools.suspend', 'Suspendre un établissement'],
  ['platform.schools.archive', 'Archiver un établissement'],
  ['platform.requests.read', 'Lire les demandes'],
  ['platform.requests.review', 'Examiner les demandes'],
  ['platform.requests.approve', 'Approuver les demandes'],
  ['platform.requests.reject', 'Rejeter les demandes'],
  ['platform.users.read', 'Consulter les utilisateurs'],
  ['platform.users.manage', 'Gérer les comptes scolaires (suspension, réactivation et création)'],
  ['platform.personnel.read', 'Consulter le personnel'],
  ['platform.personnel.manage', 'Gérer le personnel plateforme'],
  ['platform.support.manage', 'Gérer le support'],
  ['platform.reports.read', 'Consulter les rapports'],
  ['platform.audit.read', 'Consulter les journaux d’audit'],
  ['platform.security.manage', 'Gérer la sécurité et les permissions'],
  ['platform.settings.manage', 'Gérer les paramètres globaux'],
] as const;


export const PlatformAdminLayout: React.FC = () => {
  const { user, logout, reauthenticate } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'INSTITUTIONS' | 'REQUESTS' | 'USERS' | 'PERSONNEL' | 'SCHOOL_USERS' | 'SUPPORT' | 'REPORTS' | 'CAMPUS_MODERATION' | 'SECURITY' | 'ACCESS' | 'SETTINGS' | 'AUDIT' | 'PROFILE' | 'ACCOUNT'>('OVERVIEW');
  const [menuSearch, setMenuSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState<any>(null);
  const [securityData, setSecurityData] = useState<any>(null);
  const [schools, setSchools] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [globalUsers, setGlobalUsers] = useState<any[]>([]);
  const [globalPersonnel, setGlobalPersonnel] = useState<any[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState('');
  const [schoolClasses, setSchoolClasses] = useState<any[]>([]);
  const [schoolUsersSaving, setSchoolUsersSaving] = useState(false);
  const [createdActivation, setCreatedActivation] = useState<any>(null);
  const [schoolStudentDraft, setSchoolStudentDraft] = useState({ firstName: '', lastName: '', gender: 'M', birthDate: '', matricule: '', classId: '' });
  const [schoolPersonnelDraft, setSchoolPersonnelDraft] = useState({ role: 'PROFESSEUR', matricule: '', firstName: '', lastName: '', gender: 'M', email: '', phone: '', functionTitle: 'Professeur', departmentName: 'Pédagogie', contractType: 'CDI', contractStartDate: '', contractEndDate: '', specialty: '' });
  const [platformIdentities, setPlatformIdentities] = useState<any[]>([]);
  const [permissionDrafts, setPermissionDrafts] = useState<Record<string, string[]>>({});
  const [supportData, setSupportData] = useState<any>({ activeRequests: [] });
  const [supportTickets, setSupportTickets] = useState<any[]>([]);
  const [selectedSupportTicketId, setSelectedSupportTicketId] = useState<string | null>(null);
  const [selectedSupportTicket, setSelectedSupportTicket] = useState<any>(null);
  const [supportReply, setSupportReply] = useState('');
  const [supportStatus, setSupportStatus] = useState('OPEN');
  const [supportPriority, setSupportPriority] = useState('NORMAL');
  const [supportResolution, setSupportResolution] = useState('');
  const [supportLoading, setSupportLoading] = useState(false);
  const [platformSettings, setPlatformSettings] = useState<any>({ platformName: 'SCHOOL HAÏT', allowPublicSchoolRequests: true });
  const [reportsData, setReportsData] = useState<any>(null);
  const [campusReports, setCampusReports] = useState<any[]>([]);
  const [campusModerationHistory, setCampusModerationHistory] = useState<any[]>([]);
  const [campusReportsLoading, setCampusReportsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [institutionSearch, setInstitutionSearch] = useState('');
  const [requestSearch, setRequestSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [personnelSearch, setPersonnelSearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [supportSearch, setSupportSearch] = useState('');
  const [supportStatusFilter, setSupportStatusFilter] = useState('ALL');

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

  const filteredSchools = useMemo(() => filterPlatformRows(schools, institutionSearch, ['name', 'code', 'email', 'phone', 'status']), [schools, institutionSearch]);
  const filteredRequests = useMemo(() => filterPlatformRows(requests, requestSearch, ['institutionName', 'department', 'city', 'responsibleName', 'email', 'phone', 'status']), [requests, requestSearch]);
  const filteredGlobalUsers = useMemo(() => filterPlatformRows(globalUsers, userSearch, ['fullName', 'email', 'institutionalId', 'role', 'organizationName', 'isActive']), [globalUsers, userSearch]);
  const filteredPersonnel = useMemo(() => filterPlatformRows(globalPersonnel, personnelSearch, ['firstName', 'lastName', 'matricule', 'functionTitle', 'organizationName', 'status']), [globalPersonnel, personnelSearch]);
  const filteredAuditLogs = useMemo(() => filterPlatformRows(auditLogs, auditSearch, ['action', 'userEmail', 'userFullName', 'userId', 'details', 'ip', 'entity']), [auditLogs, auditSearch]);
  const filteredSupportTickets = useMemo(() => filterPlatformRows(supportTickets.filter((ticket) => supportStatusFilter === 'ALL' || ticket.status === supportStatusFilter), supportSearch, ['subject', 'organizationName', 'requesterName', 'requesterEmail', 'category', 'priority', 'status']), [supportTickets, supportSearch, supportStatusFilter]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [statsData, sData, rData, aData, uData, pData, supData, repData, iData, settingsData, ticketData, secData] = await Promise.all([
        apiFetch<any>('/platform-admin/stats').catch(() => null),
        apiFetch<any[]>('/platform/schools').catch(() => []),
        apiFetch<any[]>('/platform-admin/school-requests').catch(() => []),
        apiFetch<any[]>('/platform-admin/audit').catch(() => []),
        apiFetch<any[]>('/platform-admin/users').catch(() => []),
        apiFetch<any[]>('/platform-admin/personnel').catch(() => []),
        apiFetch<any>('/platform-admin/support').catch(() => ({ activeRequests: [] })),
        apiFetch<any>('/platform-admin/reports').catch(() => null),
        apiFetch<any[]>('/platform-admin/identities').catch(() => []),
        apiFetch<any>('/platform-admin/settings').catch(() => null),
        apiFetch<any[]>('/platform-admin/support/tickets?limit=100').catch(() => []),
        apiFetch<any>('/platform-admin/security').catch(() => null),
      ]);
      setStats(statsData);
      setSecurityData(secData);
      setSchools(sData || []);
      if (!selectedSchoolId && Array.isArray(sData) && sData.length > 0) setSelectedSchoolId(sData[0].id);
      setRequests(rData || []);
      setAuditLogs(aData || []);
      setGlobalUsers(uData || []);
      setGlobalPersonnel(pData || []);
      setPlatformIdentities(iData || []);
      setPermissionDrafts(Object.fromEntries((iData || []).map((identity: any) => [identity.id, identity.permissions || []])));
      setSupportData(supData || { activeRequests: [] });
      setSupportTickets(Array.isArray(ticketData) ? ticketData : []);
      if (settingsData) setPlatformSettings(settingsData);
      setReportsData(repData);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des données plateforme.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (activeTab === 'CAMPUS_MODERATION') loadCampusReports();
  }, [activeTab]);

  useEffect(() => {
    if (!selectedSchoolId) {
      setSchoolClasses([]);
      return;
    }
    apiFetch<any[]>(`/platform-admin/schools/${encodeURIComponent(selectedSchoolId)}/classes`)
      .then((rows) => setSchoolClasses(Array.isArray(rows) ? rows : []))
      .catch(() => setSchoolClasses([]));
  }, [selectedSchoolId]);

  const loadCampusReports = async () => {
    setCampusReportsLoading(true);
    try {
      const [rows, history] = await Promise.all([
        apiFetch<any[]>('/platform/campuslink/reports?status=PENDING'),
        apiFetch<any[]>('/platform/campuslink/moderation/history'),
      ]);
      setCampusReports(Array.isArray(rows) ? rows : []);
      setCampusModerationHistory(Array.isArray(history) ? history : []);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger les signalements CampusLink.', 'error');
    } finally {
      setCampusReportsLoading(false);
    }
  };

  const decideCampusReport = async (reportId: string, action: 'DISMISS' | 'REMOVE_POST') => {
    const prompt = action === 'REMOVE_POST'
      ? 'Confirmer le retrait de cette publication et le traitement des signalements associés ?'
      : 'Confirmer le classement de ce signalement sans retrait ?';
    if (!window.confirm(prompt)) return;
    setCampusReportsLoading(true);
    try {
      await apiFetch('/platform/campuslink/reports/' + encodeURIComponent(reportId), {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      await loadCampusReports();
      showToast(action === 'REMOVE_POST' ? 'Publication retirée.' : 'Signalement classé.', 'success');
    } catch (err: any) {
      showToast(err.message || 'La décision de modération a échoué.', 'error');
    } finally {
      setCampusReportsLoading(false);
    }
  };

  const loadSupportTicket = async (ticketId: string) => {
    setSupportLoading(true);
    try {
      const data = await apiFetch<any>(`/platform-admin/support/tickets/${encodeURIComponent(ticketId)}`);
      setSelectedSupportTicketId(ticketId);
      setSelectedSupportTicket(data);
      setSupportStatus(data.ticket?.status || 'OPEN');
      setSupportPriority(data.ticket?.priority || 'NORMAL');
      setSupportResolution(data.ticket?.resolution || '');
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger cette demande.', 'error');
    } finally {
      setSupportLoading(false);
    }
  };

  const sendSupportReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSupportTicketId || !supportReply.trim()) return;
    setSupportLoading(true);
    try {
      await apiFetch(`/platform-admin/support/tickets/${encodeURIComponent(selectedSupportTicketId)}/messages`, {
        method: 'POST', body: JSON.stringify({ body: supportReply.trim() }),
      });
      setSupportReply('');
      await loadSupportTicket(selectedSupportTicketId);
      await loadData();
      showToast('Réponse envoyée à l’établissement.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Impossible d’envoyer la réponse.', 'error');
    } finally {
      setSupportLoading(false);
    }
  };

  const updateSupportTicket = async () => {
    if (!selectedSupportTicketId || !selectedSupportTicket?.ticket) return;
    setSupportLoading(true);
    try {
      await apiFetch(`/platform-admin/support/tickets/${encodeURIComponent(selectedSupportTicketId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: supportStatus, priority: supportPriority,
          resolution: supportResolution,
        }),
      });
      await loadSupportTicket(selectedSupportTicketId);
      await loadData();
      showToast('Demande de support mise à jour.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Impossible de mettre à jour la demande.', 'error');
    } finally {
      setSupportLoading(false);
    }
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
    executeWithReauth(async (reauthToken) => {
      try {
        await apiFetch(`/platform-admin/school-requests/${reqId}/approve`, { method: 'POST', headers: { 'X-Reauth-Token': reauthToken } });
        showToast('Demande approuvée et établissement provisionné !', 'success');
        loadData();
      } catch (err: any) {
        showToast(err.message || 'Erreur lors de l’approbation.', 'error');
      }
    });
  };

  const handleRejectRequest = (reqId: string) => {
    executeWithReauth(async (reauthToken) => {
      try {
        await apiFetch(`/platform-admin/school-requests/${reqId}/reject`, { method: 'POST', headers: { 'X-Reauth-Token': reauthToken } });
        showToast('Demande rejetée.', 'info');
        loadData();
      } catch (err: any) {
        showToast(err.message || 'Erreur lors du rejet.', 'error');
      }
    });
  };

  const handleToggleUser = (target: any) => {
    if (!target?.organizationId) return;
    executeWithReauth(async (reauthToken) => {
      try {
        await apiFetch(`/platform-admin/users/${encodeURIComponent(target.id)}/status`, {
          method: 'PATCH',
          headers: { 'X-Reauth-Token': reauthToken },
          body: JSON.stringify({ isActive: !target.isActive }),
        });
        showToast(target.isActive ? 'Compte suspendu et sessions révoquées.' : 'Compte réactivé.', 'success');
        await loadData();
      } catch (err: any) {
        showToast(err.message || 'Impossible de modifier le compte.', 'error');
      }
    });
  };
  const handleSavePlatformSettings = () => {
    executeWithReauth(async (reauthToken) => {
      try {
        await apiFetch('/platform-admin/settings', {
          method: 'PATCH',
          headers: { 'X-Reauth-Token': reauthToken },
          body: JSON.stringify({ platformName: platformSettings.platformName, allowPublicSchoolRequests: Boolean(platformSettings.allowPublicSchoolRequests) }),
        });
        showToast('Paramètres globaux enregistrés.', 'success');
        await loadData();
      } catch (err: any) {
        showToast(err.message || 'Impossible d’enregistrer les paramètres.', 'error');
      }
    });
  };

  const handleSavePlatformPermissions = (identity: any) => {
    executeWithReauth(async (reauthToken) => {
      try {
        const permissions = permissionDrafts[identity.id] || [];
        await apiFetch(`/platform-admin/identities/${encodeURIComponent(identity.id)}/permissions`, {
          method: 'PATCH',
          headers: { 'X-Reauth-Token': reauthToken },
          body: JSON.stringify({ permissions }),
        });
        showToast('Permissions de la console plateforme mises à jour.', 'success');
        await loadData();
      } catch (err: any) {
        showToast(err.message || 'Impossible de modifier les permissions.', 'error');
      }
    });
  };

  const handleCreatePlatformStudent = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSchoolId) {
      showToast('Sélectionnez d’abord un établissement actif.', 'error');
      return;
    }
    executeWithReauth(async (reauthToken) => {
      setSchoolUsersSaving(true);
      try {
        const result = await apiFetch<any>(`/platform-admin/schools/${encodeURIComponent(selectedSchoolId)}/students`, {
          method: 'POST',
          headers: { 'X-Reauth-Token': reauthToken },
          body: JSON.stringify(schoolStudentDraft),
        });
        setCreatedActivation({ ...result, kind: 'Élève', role: 'ELEVE' });
        setSchoolStudentDraft({ firstName: '', lastName: '', gender: 'M', birthDate: '', matricule: '', classId: '' });
        showToast('Dossier élève créé. Conservez le code d’activation affiché.', 'success');
        await loadData();
      } catch (error: any) {
        showToast(error.message || 'Impossible de créer le dossier élève.', 'error');
      } finally {
        setSchoolUsersSaving(false);
      }
    });
  };

  const handleCreatePlatformPersonnel = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSchoolId) {
      showToast('Sélectionnez d’abord un établissement actif.', 'error');
      return;
    }
    executeWithReauth(async (reauthToken) => {
      setSchoolUsersSaving(true);
      try {
        const result = await apiFetch<any>(`/platform-admin/schools/${encodeURIComponent(selectedSchoolId)}/personnel`, {
          method: 'POST',
          headers: { 'X-Reauth-Token': reauthToken },
          body: JSON.stringify(schoolPersonnelDraft),
        });
        setCreatedActivation({ ...result, kind: 'Personnel', role: result.role });
        setSchoolPersonnelDraft({ role: 'PROFESSEUR', matricule: '', firstName: '', lastName: '', gender: 'M', email: '', phone: '', functionTitle: 'Professeur', departmentName: 'Pédagogie', contractType: 'CDI', contractStartDate: '', contractEndDate: '', specialty: '' });
        showToast('Fiche de personnel créée. Conservez le code d’activation affiché.', 'success');
        await loadData();
      } catch (error: any) {
        showToast(error.message || 'Impossible de créer la fiche du personnel.', 'error');
      } finally {
        setSchoolUsersSaving(false);
      }
    });
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    executeWithReauth(async (reauthToken) => {
      try {
        await apiFetch('/platform-admin/schools', {
          method: 'POST',
          headers: { 'X-Reauth-Token': reauthToken },
          body: JSON.stringify({ ...newSchoolData, responsibleName: newSchoolData.adminName, responsibleEmail: newSchoolData.adminEmail }),
        });
        showToast('Nouvelle école provisionnée avec succès !', 'success');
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

  const navigationGroups = [
    { title: 'GÉNÉRAL', items: [{ id: 'OVERVIEW', label: 'Vue générale', icon: LayoutDashboard }, { id: 'PROFILE', label: 'Mon profil', icon: UserRound }, { id: 'ACCOUNT', label: 'Sécurité du compte', icon: Lock }] },
    { title: 'ÉTABLISSEMENTS', items: [
      { id: 'INSTITUTIONS', label: 'Établissements', icon: GraduationCap, count: schools.length },
      { id: 'REQUESTS', label: 'Demandes d’adhésion', icon: Inbox, count: requests.filter((r) => r.status === 'PENDING').length },
    ]},
    { title: 'GESTION DES COMPTES', items: [
      { id: 'USERS', label: 'Utilisateurs', icon: Users, count: globalUsers.length },
      { id: 'PERSONNEL', label: 'Personnel plateforme', icon: UserCog, count: globalPersonnel.length },
      { id: 'SCHOOL_USERS', label: 'Activation des comptes', icon: UserPlus },
    ]},
    { title: 'ACCOMPAGNEMENT', items: [
      { id: 'SUPPORT', label: 'Support', icon: Headset },
      { id: 'REPORTS', label: 'Rapports', icon: BarChart3 },
      { id: 'CAMPUS_MODERATION', label: 'Modération CampusLink', icon: ShieldAlert, count: campusReports.length },
    ]},
    { title: 'CONFIGURATION', items: [
      { id: 'SETTINGS', label: 'Paramètres', icon: Settings },
      { id: 'ACCESS', label: 'Permissions', icon: KeyRound },
      { id: 'SECURITY', label: 'Sécurité et clés', icon: ShieldCheck },
      { id: 'AUDIT', label: 'Journal d’audit', icon: ScrollText, count: auditLogs.length },
    ]},
  ];
  const normalizedMenuSearch = menuSearch.trim().toLocaleLowerCase('fr');
  const platformInitials = (user?.email || 'SA').slice(0, 2).toUpperCase();
  const activeNavItem = navigationGroups.flatMap((group) => group.items).find((item) => item.id === activeTab);
  const activeNavGroup = navigationGroups.find((group) => group.items.some((item) => item.id === activeTab));
  const monthKeys = (() => { const now = new Date(); return Array.from({ length: 6 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }); })();
  const perMonth = (rows: any[], field: string) => monthKeys.map((month) => ({ month, value: rows.filter((row) => { const d = new Date(row?.[field]); return !Number.isNaN(d.getTime()) && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === month; }).length }));
  const tally = (rows: any[], pick: (row: any) => string) => rows.reduce((acc: Record<string, number>, row) => { const k = pick(row) || '—'; acc[k] = (acc[k] || 0) + 1; return acc; }, {});
  const SCHOOL_STATUS: Record<string, { label: string; color: string }> = { ACTIVE: { label: 'Actifs', color: '#18A66A' }, SUSPENDED: { label: 'Suspendus', color: '#D9B64B' }, ARCHIVED: { label: 'Archivés', color: '#69766F' }, PENDING: { label: 'En attente', color: '#0B3D2E' } };
  const REQUEST_STATUS: Array<[string, string, string]> = [['PENDING', 'En attente', '#D9B64B'], ['UNDER_REVIEW', 'En examen', '#0B3D2E'], ['APPROVED', 'Approuvées', '#18A66A'], ['REJECTED', 'Rejetées', '#EF4444']];
  const TICKET_STATUS: Record<string, { label: string; color: string }> = { OPEN: { label: 'Ouverts', color: '#EF4444' }, IN_PROGRESS: { label: 'En cours', color: '#0B3D2E' }, WAITING: { label: 'En attente', color: '#D9B64B' }, RESOLVED: { label: 'Résolus', color: '#18A66A' }, CLOSED: { label: 'Clôturés', color: '#69766F' } };
  const ROLE_NAMES: Record<string, string> = { DIRECTION: 'Direction', ADMINISTRATION: 'Administration', COMPTABILITE: 'Comptabilité', RH: 'RH', SERVICES_SCOLAIRES: 'Services scolaires', PROFESSEUR: 'Enseignants', ELEVE: 'Élèves', PARENT: 'Parents', PLATFORM: 'Plateforme' };
  const openTickets = supportTickets.filter((t) => !['RESOLVED', 'CLOSED'].includes(t.status)).length;
  const pendingRequestsList = requests.filter((r) => r.status === 'PENDING').slice(0, 4);

  return (
    <div className="sh-ws flex min-h-screen text-[#17251D]">
      {mobileMenuOpen && <button aria-label="Fermer le menu" onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 z-30 bg-[#071C15]/50 md:hidden" />}
      <aside className={'sh-nav fixed inset-y-0 left-0 z-40 flex w-[264px] max-w-[86vw] flex-col border-r border-[#DCE3DE] bg-[#FAFBF9] transition-transform duration-150 md:sticky md:top-0 md:h-screen md:max-w-none md:translate-x-0 ' + (mobileMenuOpen ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-[56px] items-center gap-2.5 border-b border-[#DCE3DE] px-4">
          <img src="/school-haiti.svg" alt="School Haïti" className="h-8 w-8 shrink-0 object-contain" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold text-[#17251D]">{platformSettings.platformName || 'School Haïti'}</p>
            <p className="truncate text-[11.5px] text-[#8A6A12]">Console super-admin</p>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="rounded p-1.5 text-[#5F6B64] hover:bg-[#EEF2EF] md:hidden" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>
        <div className="px-3 pt-3">
          <label className="flex h-8 items-center gap-2 rounded-[4px] border border-[#DCE3DE] bg-white px-2.5 text-[#8A958F] focus-within:border-[#087C4B]">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <input value={menuSearch} onChange={(e) => setMenuSearch(e.target.value)} placeholder="Rechercher une rubrique" className="w-full min-w-0 bg-transparent text-[12.5px] text-[#17251D] placeholder:text-[#8A958F] outline-none" />
          </label>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-3" aria-label="Navigation plateforme">
          {navigationGroups.map((group, gi) => {
            const visibleItems = group.items.filter((item) => !normalizedMenuSearch || item.label.toLocaleLowerCase('fr').includes(normalizedMenuSearch));
            if (!visibleItems.length) return null;
            return (
              <div key={group.title} className={gi ? 'mt-4' : ''}>
                <p className="px-3 pb-0.5 pt-1 text-[12px] font-medium text-[#8A958F]">{group.title.charAt(0) + group.title.slice(1).toLocaleLowerCase('fr')}</p>
                <div className="space-y-px">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const selected = activeTab === item.id;
                    return (
                      <button key={item.id} onClick={() => { setActiveTab(item.id as typeof activeTab); setMobileMenuOpen(false); }} aria-current={selected ? 'page' : undefined}
                        className={'relative flex min-h-[34px] w-full items-center gap-2.5 rounded-[4px] pl-3 pr-2 text-left text-[13.5px] transition-colors ' + (selected ? 'bg-[#EAF7EF] font-semibold text-[#0B3D2E]' : 'text-[#34443A] hover:bg-[#EEF2EF] hover:text-[#17251D]')}>
                        {selected && <span className="absolute inset-y-1 left-0 w-[2px] bg-[#087C4B]" />}
                        <Icon className={'h-4 w-4 shrink-0 ' + (selected ? 'text-[#087C4B]' : 'text-[#8A958F]')} strokeWidth={1.7} />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {'count' in item && Number(item.count) > 0 && <span className="text-[12px] font-semibold tabular-nums text-[#8A6A12]">{item.count}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {normalizedMenuSearch && navigationGroups.every((group) => group.items.every((item) => !item.label.toLocaleLowerCase('fr').includes(normalizedMenuSearch))) && <p className="px-3 py-4 text-[13px] text-[#5F6B64]">Aucune rubrique trouvée.</p>}
        </nav>
        <div className="border-t border-[#DCE3DE] p-2">
          <div className="flex items-center gap-2.5 px-1.5 py-1">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-[#F2C94C] text-[11px] font-semibold text-[#071C15]">{platformInitials}</span>
            <p className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[#17251D]">{user?.email || 'Super administrateur'}</p>
            <button onClick={async () => { await logout(); navigate('/auth/personnel'); }} title="Déconnexion" aria-label="Déconnexion" className="rounded p-1.5 text-[#8A958F] hover:bg-[#EEF2EF] hover:text-[#B42318]">
              <LogOut className="h-4 w-4" strokeWidth={1.7} />
            </button>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b-[3px] border-[#C9A13B] bg-[#0B3D2E] text-white">
          <div className="flex h-9 items-center gap-3 px-3 text-[12px] sm:px-6 lg:px-8">
            <span className="min-w-0 truncate font-semibold">Administration centrale — {platformSettings.platformName || 'School Haïti'}</span>
            <span className="ml-auto hidden shrink-0 items-center gap-1.5 text-[#A9C4B6] sm:inline-flex"><span className="h-1.5 w-1.5 bg-[#F2C94C]" />Plateforme opérationnelle</span>
          </div>
        </div>
        <header className="sticky top-0 z-20 flex h-[56px] items-center justify-between gap-3 border-b border-[#DCE3DE] bg-white px-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button onClick={() => setMobileMenuOpen(true)} className="rounded-[4px] border border-[#DCE3DE] p-1.5 text-[#34443A] hover:bg-[#F3F5F2] md:hidden" aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></button>
            <nav aria-label="Fil d’Ariane" className="flex min-w-0 items-center gap-1.5 text-[13.5px]">
              {activeNavGroup && <><span className="hidden truncate text-[#8A958F] sm:inline">{activeNavGroup.title.charAt(0) + activeNavGroup.title.slice(1).toLocaleLowerCase('fr')}</span><span className="hidden text-[#C3CEC7] sm:inline">/</span></>}
              <span className="truncate font-semibold text-[#17251D]">{activeNavItem?.label || 'Vue générale'}</span>
            </nav>
          </div>
          <button onClick={loadData} disabled={loading} className="sh-btn" title="Actualiser les données">
            <RefreshCw className={'h-4 w-4 ' + (loading ? 'animate-spin' : '')} /><span className="hidden sm:inline">Actualiser</span>
          </button>
        </header>
      {/* Main Content Body */}
      <main className={'mx-auto w-full max-w-[1440px] flex-1 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-5 sm:p-6 md:pb-8 lg:px-8 ' + (activeTab === 'OVERVIEW' ? '' : 'sh-module')}>

        {activeTab === 'PROFILE' && <React.Suspense fallback={<div className="p-6 text-sm">Chargement du profil...</div>}><ProfileSettings /></React.Suspense>}
        {activeTab === 'ACCOUNT' && <React.Suspense fallback={<div className="p-6 text-sm">Chargement de la sécurité...</div>}><AccountSecuritySettings /></React.Suspense>}

        {activeTab === 'OVERVIEW' && (
          <section className="space-y-5">
            <header className="sh-page-head">
              <div className="min-w-0">
                <p className="text-[12.5px] text-[#5F6B64]">Réseau {platformSettings.platformName || 'School Haïti'}</p>
                <h2 className="sh-page-title mt-0.5 first-letter:uppercase">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { setActiveTab('INSTITUTIONS'); setNewSchoolModal(true); }} className="sh-btn"><Plus className="h-4 w-4" />Provisionner une école</button>
                <button type="button" onClick={() => setActiveTab('REQUESTS')} className="sh-btn sh-btn-primary">Examiner les demandes</button>
              </div>
            </header>

            <div className="sh-ledger" aria-label="Indicateurs clés">
              <KpiCard label="Établissements" value={typeof stats?.totalSchools === 'number' ? formatNumber(stats.totalSchools) : '—'} hint="Réseau enregistré" spark={perMonth(schools, 'createdAt').map((m) => m.value)} onClick={() => setActiveTab('INSTITUTIONS')} />
              <KpiCard label="Actifs" value={typeof stats?.activeSchools === 'number' ? formatNumber(stats.activeSchools) : '—'} hint={typeof stats?.totalSchools === 'number' && stats.totalSchools > 0 ? `${Math.round((stats.activeSchools / stats.totalSchools) * 100)} % du réseau` : 'Instances actives'} onClick={() => setActiveTab('INSTITUTIONS')} />
              <KpiCard label="Demandes en attente" value={typeof stats?.pendingRequests === 'number' ? formatNumber(stats.pendingRequests) : '—'} hint="À examiner" tone="amber" badge={stats?.pendingRequests > 0 ? { text: 'À traiter', tone: 'amber' } : undefined} onClick={() => setActiveTab('REQUESTS')} />
              <KpiCard label="Comptes" value={typeof stats?.totalUsers === 'number' ? formatNumber(stats.totalUsers) : '—'} hint="Tous rôles confondus" onClick={() => setActiveTab('USERS')} />
              <KpiCard label="Tickets ouverts" value={formatNumber(openTickets)} hint={`sur ${formatNumber(supportTickets.length)} au total`} tone={openTickets > 0 ? 'rose' : undefined} onClick={() => setActiveTab('SUPPORT')} />
            </div>

            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-label="Analyses de la plateforme">
              <Panel className="lg:col-span-2" title="Croissance du réseau" subtitle="Nouveaux établissements · 6 derniers mois" action={<LinkAction onClick={() => setActiveTab('INSTITUTIONS')}>Établissements</LinkAction>}>
                <AreaChart bars data={perMonth(schools, 'createdAt')} color="#0B3D2E" valueFormatter={(v) => formatNumber(v)} />
              </Panel>
              <Panel title="Statut des établissements" subtitle="Répartition actuelle">
                <DonutChart segments={Object.entries(tally(schools, (s) => s.status)).map(([k, v]) => ({ key: k, label: SCHOOL_STATUS[k]?.label || k, value: v as number, color: SCHOOL_STATUS[k]?.color }))} centerLabel="Écoles" />
              </Panel>
              <Panel title="Comptes par rôle" subtitle="Utilisateurs chargés" action={<LinkAction onClick={() => setActiveTab('USERS')}>Comptes</LinkAction>}>
                <BarList items={Object.entries(tally(globalUsers, (u) => u.role || 'PLATFORM')).sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 8).map(([k, v]) => ({ label: ROLE_NAMES[k] || k, value: v as number, color: '#0B3D2E' }))} />
              </Panel>
              <Panel title="Demandes d’adhésion" subtitle="Pipeline de validation" action={<LinkAction onClick={() => setActiveTab('REQUESTS')}>Traiter</LinkAction>}>
                <Pipeline steps={REQUEST_STATUS.map(([k, label, color]) => ({ key: k, label, color, value: requests.filter((r) => r.status === k).length }))} />
                {pendingRequestsList.length > 0 && (
                  <ul className="mt-4 space-y-2 border-t border-[#F1F6F2] pt-3">
                    {pendingRequestsList.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate font-semibold text-[#17251D]">{r.institutionName}</span>
                        <span className="shrink-0 text-[#9BA59F]">{r.city || r.department}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel title="Support" subtitle="Tickets par statut" action={<LinkAction onClick={() => setActiveTab('SUPPORT')}>Support</LinkAction>}>
                <DonutChart segments={Object.entries(tally(supportTickets, (t) => t.status)).map(([k, v]) => ({ key: k, label: TICKET_STATUS[k]?.label || k, value: v as number, color: TICKET_STATUS[k]?.color }))} centerLabel="Tickets" />
              </Panel>
            </section>

            <Panel title="Activité administrative récente" subtitle="Derniers événements du journal d’audit" action={<LinkAction onClick={() => setActiveTab('AUDIT')}>Journal complet</LinkAction>}>
              {(stats?.recentAuditLogs || []).length === 0 ? <p className="text-[13px] text-[#5F6B64]">Aucune activité récente.</p> : (
                <ol className="relative space-y-0">
                  {(stats.recentAuditLogs || []).slice(0, 6).map((log: any) => (
                    <li key={log.id} className="flex gap-3 border-t border-[#F1F6F2] py-3 first:border-t-0">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[13px] font-semibold text-[#17251D]">{log.action}</p>
                        <p className="mt-0.5 text-[11.5px] text-[#69766F]">{log.entity || 'Événement plateforme'}</p>
                      </div>
                      <time className="shrink-0 text-[11px] text-[#9BA59F]">{log.createdAt ? new Date(log.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</time>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </section>
        )}

        {activeTab === 'INSTITUTIONS' && (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div><h2 className="sh-page-title">Établissements partenaires</h2><p className="sh-page-lede">Suivi des instances scolaires et de leur statut.</p></div>
              <button
                onClick={() => setNewSchoolModal(true)}
                className="px-4 py-2.5 bg-[#087C4B] hover:bg-[#00B96B] text-white text-xs font-bold rounded-xl flex items-center gap-2 transition cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Provisionner une école</span>
              </button>
            </div>

            <div className="rounded-xl border border-[#E3EAE5] bg-white p-3"><label className="block text-xs font-semibold text-[#34443A]">Rechercher un établissement<input type="search" value={institutionSearch} onChange={event=>setInstitutionSearch(event.target.value)} placeholder="Nom, code, contact ou statut…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" /></label><p className="mt-2 text-[11px] text-[#69766F]">{filteredSchools.length} résultat(s) sur {schools.length} établissement(s).</p></div>
            <div className="hidden overflow-hidden rounded-xl border border-[#E3EAE5] bg-white shadow-xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F9F7] border-b border-[#E3EAE5] text-[#69766F] uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="p-3.5">Établissement</th>
                      <th className="p-3.5">Code</th>
                      <th className="p-3.5">Contact</th>
                      <th className="p-3.5">Statut</th>
                      <th className="p-3.5">Date de création</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EAE5]">
                    {filteredSchools.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-[#69766F]">
                          Aucun établissement enregistré pour le moment.
                        </td>
                      </tr>
                    ) : (
                      filteredSchools.map((s) => (
                        <tr key={s.id} className="hover:bg-[#F7F9F7]/50">
                          <td className="p-3.5 font-bold text-[#17251D]">{s.name}</td>
                          <td className="p-3.5 font-mono text-[#087C4B] font-semibold">{s.code}</td>
                          <td className="p-3.5 text-[#69766F]">{s.email || s.phone || 'Non renseigné'}</td>
                          <td className="p-3.5">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#00B96B]/15 text-[#087C4B]">
                              {s.status}
                            </span>
                          </td>
                          <td className="p-3.5 text-[#69766F]">
                            {s.createdAt ? new Date(s.createdAt).toLocaleDateString('fr-FR') : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="space-y-2 md:hidden">
              {filteredSchools.map(s=><article key={s.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words text-sm font-bold text-[#17251D]">{s.name}</h3><p className="mt-1 font-mono text-[11px] text-[#087C4B]">{s.code}</p></div><span className="shrink-0 rounded-md bg-[#F1F6F2] px-2 py-1 text-[10px] font-bold text-[#087C4B]">{s.status}</span></div><p className="mt-3 break-words text-xs text-[#69766F]">{s.email||s.phone||'Contact non renseigné'}</p><p className="mt-1 text-[10px] text-[#69766F]">Créé le {s.createdAt?new Date(s.createdAt).toLocaleDateString('fr-FR'):'—'}</p></article>)}
              {filteredSchools.length===0&&<div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white p-8 text-center text-xs text-[#69766F]">Aucun établissement ne correspond à cette recherche.</div>}
            </div>
          </div>
        )}

        {activeTab === 'REQUESTS' && (
          <div className="space-y-6">
            <div><h2 className="sh-page-title">Demandes d’adhésion</h2><p className="sh-page-lede">Examinez les dossiers avant tout provisionnement.</p><p className="mt-1.5 text-[12.5px] font-semibold text-[#087C4B]">{requests.filter(r=>r.status==='PENDING').length} demande(s) en attente</p></div>
            <label className="block rounded-xl border border-[#E3EAE5] bg-white p-3 text-xs font-semibold text-[#34443A]">Rechercher une demande<input type="search" value={requestSearch} onChange={event=>setRequestSearch(event.target.value)} placeholder="École, responsable, ville, contact…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" /></label>

            <div className="hidden overflow-hidden rounded-xl border border-[#E3EAE5] bg-white shadow-xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F9F7] border-b border-[#E3EAE5] text-[#69766F] uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="p-3.5">École</th>
                      <th className="p-3.5">Département</th>
                      <th className="p-3.5">Responsable</th>
                      <th className="p-3.5">Contact</th>
                      <th className="p-3.5">Effectif</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EAE5]">
                    {filteredRequests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-[#69766F]">
                          Aucune demande en attente.
                        </td>
                      </tr>
                    ) : (
                      filteredRequests.map((r) => (
                        <tr key={r.id} className="hover:bg-[#F7F9F7]/50">
                          <td className="p-3.5 font-bold text-[#17251D]">{r.institutionName}</td>
                          <td className="p-3.5">{r.department} - {r.city}</td>
                          <td className="p-3.5">
                            <div className="font-semibold">{r.responsibleName}</div>
                            <div className="text-[11px] text-[#69766F]">{r.responsibleFunction}</div>
                          </td>
                          <td className="p-3.5 text-[#69766F]">
                            <div>{r.email}</div>
                            <div>{r.phone}</div>
                          </td>
                          <td className="p-3.5 font-mono">{r.estimatedStudentCount}</td>
                          <td className="p-3.5 text-right space-x-2">
                            {r.status === 'PENDING' ? (
                              <>
                                <button
                                  onClick={() => handleApproveRequest(r.id)}
                                  className="px-3 py-1.5 rounded-lg bg-[#087C4B] hover:bg-[#00B96B] text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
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
                              <span className="font-semibold text-xs text-[#69766F]">{r.status}</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="space-y-2 md:hidden">
              {filteredRequests.map(r=><article key={r.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-bold text-[#17251D]">{r.institutionName}</h3><span className="rounded-md bg-[#F1F6F2] px-2 py-1 text-[10px] font-semibold">{r.status}</span></div><p className="sh-page-lede">{r.department} · {r.city}</p><p className="mt-3 text-xs font-semibold">{r.responsibleName}</p><p className="text-[11px] text-[#69766F]">{r.email} · {r.phone}</p><p className="mt-2 text-[11px] text-[#69766F]">Effectif estimé : {r.estimatedStudentCount??'—'}</p>{r.status==='PENDING'&&<div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={()=>handleApproveRequest(r.id)} className="min-h-10 rounded-lg bg-[#087C4B] px-2 text-xs font-bold text-white">Approuver</button><button type="button" onClick={()=>handleRejectRequest(r.id)} className="min-h-10 rounded-lg bg-red-50 px-2 text-xs font-bold text-red-700">Rejeter</button></div>}</article>)}
              {filteredRequests.length===0&&<div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white p-8 text-center text-xs text-[#69766F]">Aucune demande correspondante.</div>}
            </div>
          </div>
        )}


        {activeTab === 'USERS' && (
          <section className="space-y-4">
            <header><h2 className="sh-page-title">Utilisateurs de la plateforme</h2><p className="sh-page-lede">Supervision globale des comptes. Aucun mot de passe ni secret n’est exposé.</p></header>
            <div className="rounded-xl border border-[#E3EAE5] bg-white p-3"><label className="block text-xs font-semibold text-[#34443A]">Rechercher un utilisateur<input type="search" value={userSearch} onChange={event=>setUserSearch(event.target.value)} placeholder="Nom, email, rôle ou établissement…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" /></label><p className="mt-2 text-[11px] text-[#69766F]">{filteredGlobalUsers.length} résultat(s) sur {globalUsers.length} compte(s).</p></div>
            <div className="hidden overflow-x-auto rounded-xl border border-[#E3EAE5] bg-white md:block"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-[#F1F6F2]"><tr>{['Nom','Identifiant','Rôle','Établissement','État','Action'].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{filteredGlobalUsers.map(item=><tr key={item.id} className="border-t border-[#E3EAE5] hover:bg-[#F7F9F7]"><td className="px-3 py-3 font-semibold">{item.fullName}</td><td className="px-3 py-3">{item.email||item.institutionalId||'—'}</td><td className="px-3 py-3">{item.role||'PLATFORM'}</td><td className="px-3 py-3">{item.organizationName||'Plateforme'}</td><td className="px-3 py-3"><span className={item.isActive?'text-[#087C4B]':'text-[#B91C1C]'}>{item.isActive?'Actif':'Inactif'}</span></td><td className="px-3 py-3">{item.organizationId?<button type="button" onClick={()=>handleToggleUser(item)} className="min-h-9 rounded-md border border-[#E3EAE5] px-2.5 text-[11px] font-semibold">{item.isActive?'Suspendre':'Réactiver'}</button>:'—'}</td></tr>)}{filteredGlobalUsers.length===0&&<tr><td colSpan={6} className="p-8 text-center text-xs text-[#69766F]">Aucun utilisateur correspondant.</td></tr>}</tbody></table></div>
            <div className="space-y-2 md:hidden">{filteredGlobalUsers.map(item=><article key={item.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words text-sm font-bold text-[#17251D]">{item.fullName||'Utilisateur'}</h3><p className="mt-1 break-all text-[11px] text-[#69766F]">{item.email||item.institutionalId||'Identifiant non renseigné'}</p></div><span className={item.isActive?'rounded-md bg-[#F1F6F2] px-2 py-1 text-[10px] font-bold text-[#087C4B]':'rounded-md bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700'}>{item.isActive?'Actif':'Inactif'}</span></div><div className="mt-3 flex flex-wrap gap-2 text-[10px]"><span className="rounded bg-[#F1F6F2] px-2 py-1 font-semibold">{item.role||'PLATFORM'}</span><span className="rounded bg-[#F1F6F2] px-2 py-1">{item.organizationName||'Plateforme'}</span></div>{item.organizationId&&<button type="button" onClick={()=>handleToggleUser(item)} className="mt-3 min-h-10 w-full rounded-lg border border-[#E3EAE5] text-xs font-semibold">{item.isActive?'Suspendre le compte':'Réactiver le compte'}</button>}</article>)}{filteredGlobalUsers.length===0&&<div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white p-8 text-center text-xs text-[#69766F]">Aucun utilisateur correspondant.</div>}</div>
          </section>
        )}

        {activeTab === 'PERSONNEL' && (
          <section className="space-y-4">
            <header><h2 className="sh-page-title">Personnel des établissements</h2><p className="sh-page-lede">Vue de supervision en lecture seule à l’échelle de la plateforme.</p></header>
            <div className="rounded-xl border border-[#E3EAE5] bg-white p-3"><label className="block text-xs font-semibold text-[#34443A]">Rechercher un membre du personnel<input type="search" value={personnelSearch} onChange={event=>setPersonnelSearch(event.target.value)} placeholder="Nom, matricule, fonction ou école…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" /></label><p className="mt-2 text-[11px] text-[#69766F]">{filteredPersonnel.length} résultat(s) sur {globalPersonnel.length} membre(s).</p></div>
            <div className="hidden overflow-x-auto rounded-xl border border-[#E3EAE5] bg-white md:block"><table className="w-full min-w-[680px] text-left text-xs"><thead className="bg-[#F1F6F2]"><tr>{['Nom','Matricule','Fonction','Établissement','État'].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{filteredPersonnel.map(item=><tr key={item.id} className="border-t border-[#E3EAE5] hover:bg-[#F7F9F7]"><td className="px-3 py-3 font-semibold">{item.firstName} {item.lastName}</td><td className="px-3 py-3">{item.matricule||'—'}</td><td className="px-3 py-3">{item.functionTitle||'—'}</td><td className="px-3 py-3">{item.organizationName||'—'}</td><td className="px-3 py-3">{item.status||'—'}</td></tr>)}{filteredPersonnel.length===0&&<tr><td colSpan={5} className="p-8 text-center text-xs text-[#69766F]">Aucun membre correspondant.</td></tr>}</tbody></table></div>
            <div className="space-y-2 md:hidden">{filteredPersonnel.map(item=><article key={item.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-bold text-[#17251D]">{item.firstName} {item.lastName}</h3><span className="rounded-md bg-[#F1F6F2] px-2 py-1 text-[10px] font-semibold">{item.status||'—'}</span></div><p className="mt-2 text-xs text-[#087C4B]">{item.functionTitle||'Fonction non renseignée'}</p><dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]"><div><dt className="text-[#69766F]">Matricule</dt><dd className="mt-0.5 font-medium">{item.matricule||'—'}</dd></div><div><dt className="text-[#69766F]">Établissement</dt><dd className="mt-0.5 font-medium">{item.organizationName||'—'}</dd></div></dl></article>)}{filteredPersonnel.length===0&&<div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white p-8 text-center text-xs text-[#69766F]">Aucun membre correspondant.</div>}</div>
          </section>
        )}

        {activeTab === 'SCHOOL_USERS' && (
          <section className="space-y-5">
            <div>
              <h2 className="text-base font-bold">Création des comptes et dossiers scolaires</h2>
              <p className="text-xs text-[#69766F]">Le Super Admin peut créer un élève ou un membre du personnel dans un établissement sélectionné. Chaque création exige une réauthentification.</p>
            </div>
            <div className="rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
              <label className="block text-xs font-semibold">Établissement de destination
                <select value={selectedSchoolId} onChange={(event) => { setSelectedSchoolId(event.target.value); setCreatedActivation(null); }} className="mt-2 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 py-2 text-sm">
                  <option value="">Sélectionner un établissement</option>
                  {schools.filter((school) => school.status === 'ACTIVE').map((school) => <option key={school.id} value={school.id}>{school.name} · {school.code}</option>)}
                </select>
              </label>
              {schools.filter((school) => school.status === 'ACTIVE').length === 0 && <p className="mt-2 text-xs text-amber-700">Aucun établissement actif disponible. Créez ou réactivez un établissement avant de continuer.</p>}
            </div>
            <div className="grid gap-5 xl:grid-cols-2">
              <form onSubmit={handleCreatePlatformStudent} className="space-y-3 rounded-xl border border-[#E3EAE5] bg-white p-4">
                <div><h3 className="text-sm font-bold">Créer un élève</h3><p className="text-xs text-[#69766F]">Un dossier réel sera créé dans l’établissement sélectionné.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold">Prénom *
                    <input required minLength={2} value={schoolStudentDraft.firstName} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, firstName: event.target.value }))} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm outline-none focus:border-[#087C4B] focus:ring-2 focus:ring-[#087C4B]/10" />
                  </label>
                  <label className="text-xs font-semibold">Nom *
                    <input required minLength={2} value={schoolStudentDraft.lastName} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, lastName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Sexe *
                    <select value={schoolStudentDraft.gender} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, gender: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm"><option value="M">Masculin</option><option value="F">Féminin</option></select>
                  </label>
                  <label className="text-xs font-semibold">Date de naissance *
                    <input required type="date" value={schoolStudentDraft.birthDate} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, birthDate: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Matricule (facultatif)
                    <input value={schoolStudentDraft.matricule} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, matricule: event.target.value.toUpperCase() }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" placeholder="Généré automatiquement si vide" />
                  </label>
                  <label className="text-xs font-semibold">Classe
                    <select value={schoolStudentDraft.classId} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, classId: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 py-2 text-sm">
                      <option value="">Non affecté</option>
                      {schoolClasses.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name} · {schoolClass.level}</option>)}
                    </select>
                  </label>
                </div>
                <button type="submit" disabled={!selectedSchoolId || schoolUsersSaving} className="rounded-lg bg-[#087C4B] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Créer le dossier élève</button>
              </form>
              <form onSubmit={handleCreatePlatformPersonnel} className="space-y-3 rounded-xl border border-[#E3EAE5] bg-white p-4">
                <div><h3 className="text-sm font-bold">Créer un membre du personnel</h3><p className="text-xs text-[#69766F]">Directeur, professeur et personnel administratif ou technique. Les permissions métier sensibles restent attribuées séparément par la Direction de l’établissement.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold sm:col-span-2">Rôle du compte *
                    <select value={schoolPersonnelDraft.role} onChange={(event) => {
                      const role = event.target.value;
                      const defaults: Record<string, { title: string; department: string }> = {
                        DIRECTION: { title: 'Directeur', department: 'Direction' },
                        PROFESSEUR: { title: 'Professeur', department: 'Pédagogie' },
                        ADMINISTRATION: { title: 'Administration scolaire', department: 'Administration' },
                        COMPTABILITE: { title: 'Comptable', department: 'Finance & Comptabilité' },
                        RH: { title: 'Responsable RH', department: 'Ressources humaines' },
                        SERVICES_SCOLAIRES: { title: 'Responsable des services scolaires', department: 'Services généraux' },
                      };
                      setSchoolPersonnelDraft((current) => ({ ...current, role, functionTitle: defaults[role]?.title || current.functionTitle, departmentName: defaults[role]?.department || current.departmentName }));
                    }} className="mt-1 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 py-2 text-sm">
                      <option value="DIRECTION">Directeur / Direction</option><option value="PROFESSEUR">Professeur</option><option value="ADMINISTRATION">Administration scolaire</option><option value="COMPTABILITE">Comptabilité</option><option value="RH">Ressources humaines</option><option value="SERVICES_SCOLAIRES">Services scolaires</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold">Prénom *
                    <input required minLength={2} value={schoolPersonnelDraft.firstName} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, firstName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Nom *
                    <input required minLength={2} value={schoolPersonnelDraft.lastName} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, lastName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Sexe *
                    <select value={schoolPersonnelDraft.gender} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, gender: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm"><option value="M">Masculin</option><option value="F">Féminin</option></select>
                  </label>
                  <label className="text-xs font-semibold">Matricule *
                    <input required value={schoolPersonnelDraft.matricule} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, matricule: event.target.value.toUpperCase() }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Email (facultatif)
                    <input type="email" value={schoolPersonnelDraft.email} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, email: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Téléphone
                    <input value={schoolPersonnelDraft.phone} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, phone: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Fonction *
                    <input required value={schoolPersonnelDraft.functionTitle} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, functionTitle: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Département
                    <input value={schoolPersonnelDraft.departmentName} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, departmentName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Type de contrat
                    <select value={schoolPersonnelDraft.contractType} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, contractType: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm"><option value="CDI">CDI</option><option value="CDD">CDD</option><option value="TEMPORAIRE">Temporaire</option><option value="VACATAIRE">Vacataire</option><option value="STAGIAIRE">Stagiaire</option></select>
                  </label>
                  {schoolPersonnelDraft.role === 'PROFESSEUR' && <label className="text-xs font-semibold">Spécialité
                    <input value={schoolPersonnelDraft.specialty} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, specialty: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
                  </label>}
                </div>
                <button type="submit" disabled={!selectedSchoolId || schoolUsersSaving} className="rounded-lg bg-[#087C4B] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Créer la fiche du personnel</button>
              </form>
            </div>
            {createdActivation && (
              <div className="rounded-xl border border-[#E3EAE5] bg-white p-4">
                <h3 className="text-sm font-bold">Code d’activation créé — {createdActivation.kind}</h3>
                <p className="sh-page-lede">Ce code est affiché une seule fois. Remettez-le directement à la personne concernée. Elle devra choisir son propre mot de passe sur la page d’activation.</p>
                <p className="mt-3 rounded-lg bg-[#F7F9F7] p-3 font-mono text-sm font-bold tracking-wider">{createdActivation.activationCode}</p>
                <p className="mt-2 text-xs text-[#69766F]">Matricule : {createdActivation.matricule} · Rôle : {createdActivation.role} · Expiration : {createdActivation.activationExpiresAt ? new Date(createdActivation.activationExpiresAt).toLocaleString('fr-FR') : 'selon la politique d’activation'}</p>
                <button type="button" onClick={() => setCreatedActivation(null)} className="mt-3 rounded-lg border border-[#E3EAE5] px-3 py-2 text-xs font-semibold">Masquer le code</button>
              </div>
            )}
          </section>
        )}

        {activeTab === 'SUPPORT' && (
          <section className="space-y-5">
            <header className="sh-page-head"><h2 className="sh-page-title">Centre de support</h2><p className="sh-page-lede">Suivez les demandes, échangez avec les établissements et gérez les priorités jusqu’à leur résolution.</p><div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold"><span className="rounded-[3px] border border-[#DCE3DE] bg-white px-2.5 py-1.5 text-[#34443A]">{supportTickets.length} tickets au total</span><span className="rounded-[3px] border border-[#DCE3DE] bg-white px-2.5 py-1.5 text-[#34443A]">{supportTickets.filter(t=>!["RESOLVED","CLOSED"].includes(t.status)).length} à traiter</span></div></header>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div className="min-w-0 space-y-3">
                <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-[#17251D]">Demandes de support</h3><span className="text-[11px] text-[#69766F]">{filteredSupportTickets.length} résultat(s)</span></div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_170px]"><input type="search" value={supportSearch} onChange={event=>setSupportSearch(event.target.value)} placeholder="Rechercher un ticket…" className="min-h-11 min-w-0 rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm outline-none focus:border-[#087C4B]" /><select value={supportStatusFilter} onChange={event=>setSupportStatusFilter(event.target.value)} className="min-h-11 rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm"><option value="ALL">Tous les statuts</option><option value="OPEN">Ouverts</option><option value="IN_PROGRESS">En cours</option><option value="WAITING_SCHOOL">En attente école</option><option value="RESOLVED">Résolus</option><option value="CLOSED">Clôturés</option></select></div>
                <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white">
                  {filteredSupportTickets.map((ticket) => (
                    <button key={ticket.id} type="button" onClick={() => void loadSupportTicket(ticket.id)} className={`block w-full border-b border-[#E3EAE5] p-3 text-left last:border-b-0 hover:bg-[#F7F9F7] ${selectedSupportTicketId === ticket.id ? 'bg-[#F1F6F2]' : ''}`}>
                      <div className="flex items-start justify-between gap-2"><strong className="text-xs">{ticket.subject}</strong><span className="shrink-0 text-[10px] font-semibold text-[#087C4B]">{ticket.status}</span></div>
                      <p className="mt-1 text-[11px] text-[#69766F]">{ticket.organizationName} · {ticket.requesterName}</p>
                      <p className="mt-1 text-[10px] text-[#69766F]">Priorité : {ticket.priority} · {ticket.category}</p>
                    </button>
                  ))}
                  {filteredSupportTickets.length === 0 && <p className="p-8 text-center text-xs text-[#69766F]">{supportTickets.length?"Aucun ticket ne correspond aux filtres.":"Aucun ticket de support enregistré."}</p>}
                </div>
                <div className="rounded-xl border border-[#E3EAE5] bg-white p-3">
                  <h3 className="text-xs font-bold">Demandes d’ouverture d’établissement</h3>
                  <p className="mt-1 text-[11px] text-[#69766F]">{supportData?.activeRequests?.length || 0} demande(s) nécessitent un suivi.</p>
                  {(supportData?.activeRequests || []).map((item: any) => <p key={item.id} className="mt-2 border-t border-[#E3EAE5] pt-2 text-[11px]">{item.institutionName || item.id} · {item.status}</p>)}
                </div>
              </div>
              <div className="min-w-0 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
                {!selectedSupportTicket ? <p className="py-10 text-center text-xs text-[#69766F]">{supportLoading ? 'Chargement…' : 'Sélectionnez un ticket pour consulter la conversation.'}</p> : (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-bold">{selectedSupportTicket.ticket.subject}</h3>
                      <p className="mt-1 text-[11px] text-[#69766F]">{selectedSupportTicket.ticket.organizationName} · {selectedSupportTicket.ticket.requesterName} · {selectedSupportTicket.ticket.requesterEmail}</p>
                      
                    </div>
                    <div className="max-h-72 space-y-3 overflow-y-auto border-y border-[#E3EAE5] py-3">
                      {(selectedSupportTicket.messages || []).map((message: any) => (
                        <div key={message.id} className={`rounded-lg p-3 text-xs ${message.authorScope === 'PLATFORM' ? 'ml-4 bg-[#F1F6F2]' : 'mr-4 bg-[#F7F9F7]'}`}>
                          <div className="mb-1 flex justify-between gap-2"><strong>{message.authorName || (message.authorScope === 'PLATFORM' ? 'Support SCHOOL HAÏTI' : 'Établissement')}</strong><span className="text-[10px] text-[#69766F]">{new Date(message.createdAt).toLocaleString('fr-FR')}</span></div>
                          <p className="whitespace-pre-wrap">{message.body}</p>
                        </div>
                      ))}
                    </div>
                    <form onSubmit={sendSupportReply} className="space-y-2">
                      <label className="block text-xs font-semibold">Réponse à l’établissement
                        <textarea required maxLength={6000} rows={4} value={supportReply} onChange={(event) => setSupportReply(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border border-[#E3EAE5] p-3 text-sm outline-none focus:border-[#087C4B]" placeholder="Écrivez une réponse claire et exploitable…" />
                      </label>
                      <div className="flex justify-end"><button type="submit" disabled={supportLoading || !supportReply.trim()} className="rounded-lg bg-[#087C4B] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Envoyer la réponse</button></div>
                    </form>
                    <div className="grid gap-2 border-t border-[#E3EAE5] pt-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold">Statut
                        <select value={supportStatus} onChange={(event) => setSupportStatus(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm"><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En cours</option><option value="WAITING_SCHOOL">En attente de l’établissement</option><option value="RESOLVED">Résolu</option><option value="CLOSED">Clôturé</option></select>
                      </label>
                      <label className="text-xs font-semibold">Priorité
                        <select value={supportPriority} onChange={(event) => setSupportPriority(event.target.value)} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-2 py-2 text-xs"><option value="LOW">Basse</option><option value="NORMAL">Normale</option><option value="HIGH">Haute</option><option value="URGENT">Urgente</option></select>
                      </label>
                    </div>
                    <label className="block text-xs font-semibold sm:col-span-2">Note de résolution
                        <textarea rows={2} maxLength={2000} value={supportResolution} onChange={(event) => setSupportResolution(event.target.value)} className="mt-1 min-h-16 w-full rounded-lg border border-[#E3EAE5] p-3 text-sm outline-none focus:border-[#087C4B]" placeholder="Obligatoire pour marquer le ticket comme résolu ou clôturé." />
                      </label>
                      <div className="flex justify-end sm:col-span-2"><button type="button" onClick={updateSupportTicket} disabled={supportLoading} className="rounded-lg border border-[#E3EAE5] px-3 py-2 text-xs font-semibold disabled:opacity-50">Enregistrer le suivi</button></div>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'CAMPUS_MODERATION' && (
          <section className="space-y-5">
            <header className="flex flex-wrap items-end justify-between gap-3">
              <div><h2 className="sh-page-title">Modération CampusLink</h2><p className="sh-page-lede">Examinez les signalements transmis par les membres des établissements. Chaque décision doit être fondée sur le contenu et les règles de la communauté.</p></div>
              <button type="button" onClick={loadCampusReports} disabled={campusReportsLoading} className="inline-flex items-center gap-2 rounded-md border border-[#E3EAE5] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw className={'h-4 w-4 ' + (campusReportsLoading ? 'animate-spin' : '')}/>Actualiser</button>
            </header>
            {campusReports.length === 0 ? <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white p-10 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-[#9BA59F]"/><h3 className="mt-3 text-sm font-bold text-[#17251D]">Aucun signalement en attente</h3><p className="sh-page-lede">Les nouveaux signalements apparaîtront ici lorsqu’ils seront soumis.</p></div> :
              <div className="space-y-3">{campusReports.map((report: any) => <article key={report.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-bold text-[#17251D]">{report.authorName || 'Auteur inconnu'} <span className="font-normal text-[#69766F]">· {report.institutionName || 'Établissement'}</span></p><p className="mt-1 text-[11px] text-[#69766F]">Signalé par {report.reporterName || 'Membre'} · {report.createdAt ? new Date(report.createdAt).toLocaleString('fr-FR') : ''}</p></div><span className="rounded-md bg-[#FFFBEB] px-2 py-1 text-[10px] font-bold text-[#8A5410]">EN ATTENTE</span></div>
                <div className="mt-3 rounded-lg bg-[#F7F9F7] p-3"><p className="whitespace-pre-wrap break-words text-sm text-[#26362D]">{report.postContent || '[Contenu vide]'}</p></div>
                <p className="mt-3 text-xs font-semibold text-[#34443A]">Motif du signalement</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#59665E]">{report.reason}</p>
                <p className="mt-2 text-[11px] text-[#69766F]">État de la publication : {report.postStatus}</p>
                <div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" disabled={campusReportsLoading} onClick={() => decideCampusReport(report.id, 'DISMISS')} className="rounded-md border border-[#E3EAE5] px-3 py-2 text-xs font-semibold text-[#34443A] disabled:opacity-50">Classer sans suite</button><button type="button" disabled={campusReportsLoading} onClick={() => decideCampusReport(report.id, 'REMOVE_POST')} className="rounded-md bg-[#8B2635] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Retirer la publication</button></div>
              </article>)}</div>}
            <div className="space-y-3 pt-3">
              <div><h3 className="text-sm font-bold text-[#17251D]">Historique des décisions</h3><p className="sh-page-lede">Journal des actions de modération effectuées par l’administration centrale.</p></div>
              {campusModerationHistory.length === 0 ? <p className="rounded-lg border border-dashed border-[#C9D6CD] bg-white p-4 text-center text-xs text-[#69766F]">Aucune décision enregistrée.</p> : <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white">{campusModerationHistory.map((entry: any) => {
                let detail: any = {};
                try { detail = JSON.parse(entry.details || '{}'); } catch { detail = {}; }
                return <div key={entry.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F1F6F2] p-3 last:border-b-0"><div><p className="text-xs font-semibold text-[#26362D]">{entry.action === 'CAMPUSLINK_POST_REMOVED' ? 'Publication retirée' : 'Signalement classé sans suite'}</p><p className="mt-1 text-[11px] text-[#69766F]">Par {entry.moderatorName || entry.moderatorEmail || 'Administration'} · Référence {entry.entityId}</p>{detail.note && <p className="mt-1 text-xs text-[#59665E]">{detail.note}</p>}</div><time className="text-[11px] text-[#69766F]">{entry.createdAt ? new Date(entry.createdAt).toLocaleString('fr-FR') : ''}</time></div>;
              })}</div>}
            </div>
          </section>
        )}

        {activeTab === 'REPORTS' && (
          <section className="space-y-5">
            <header><h2 className="sh-page-title">Rapports globaux</h2><p className="sh-page-lede">Répartition des établissements, des utilisateurs et des demandes à partir des données enregistrées.</p></header>
            {!reportsData ? <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white p-8 text-center"><BarChart3 className="mx-auto h-8 w-8 text-[#9BA59F]"/><h3 className="mt-3 text-sm font-bold text-[#17251D]">Rapports indisponibles</h3><p className="sh-page-lede">Les données ne sont pas accessibles pour cette identité ou le service n’a pas répondu.</p></div> :
              <div className="grid gap-4 xl:grid-cols-3">
                {[
                  {title:'Établissements par statut',items:reportsData.schoolsByStatus||[],name:'status'},
                  {title:'Utilisateurs par rôle',items:reportsData.usersByRole||[],name:'role'},
                  {title:'Demandes par département',items:reportsData.schoolsByDepartment||[],name:'department'}
                ].map((group:any)=> {
                  const max = Math.max(1,...group.items.map((item:any)=>Number(item.count)||0));
                  const total = group.items.reduce((sum:number,item:any)=>sum+(Number(item.count)||0),0);
                  return <article key={group.title} className="rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2"><div><h3 className="text-sm font-bold text-[#17251D]">{group.title}</h3><p className="mt-1 text-[11px] text-[#69766F]">Répartition issue des données réelles</p></div><span className="rounded-md bg-[#F1F6F2] px-2 py-1 text-xs font-bold tabular-nums text-[#087C4B]">{total.toLocaleString('fr-FR')}</span></div>
                    {group.items.length===0?<p className="mt-5 rounded-lg bg-[#F7F9F7] p-4 text-center text-xs text-[#69766F]">Aucune donnée disponible.</p>:<div className="mt-5 space-y-4">{group.items.map((item:any,index:number)=>{const count=Number(item.count)||0;const width=Math.max(0,Math.min(100,count/max*100));return <div key={String(item[group.name]??index)}><div className="mb-1.5 flex items-center justify-between gap-3 text-xs"><span className="min-w-0 break-words font-medium text-[#34443A]">{item[group.name]||'Non précisé'}</span><span className="shrink-0 font-bold tabular-nums text-[#17251D]">{count.toLocaleString('fr-FR')}</span></div><div className="h-2 overflow-hidden rounded-full bg-[#F1F6F2]"><div className="h-full rounded-full bg-[#0B6B4B]" style={{width:width+'%'}}/></div></div>})}</div>}
                  </article>;
                })}
              </div>}
          </section>
        )}

        {activeTab === 'SETTINGS' && (
          <section className="max-w-3xl space-y-5">
            <header><h2 className="sh-page-title">Paramètres globaux</h2><p className="sh-page-lede">Ces réglages s’appliquent à la plateforme. Toute modification est confirmée par réauthentification et enregistrée dans le journal d’audit.</p></header>
            <div className="space-y-5 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
              <label className="block text-xs font-semibold text-[#34443A]">Nom de la plateforme
                <input maxLength={80} value={platformSettings.platformName || ''} onChange={(event) => setPlatformSettings((current: any) => ({ ...current, platformName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" />
              </label>
              <label className="flex items-start gap-3 rounded-lg border border-[#E3EAE5] p-3 text-xs">
                <input type="checkbox" checked={Boolean(platformSettings.allowPublicSchoolRequests)} onChange={(event) => setPlatformSettings((current: any) => ({ ...current, allowPublicSchoolRequests: event.target.checked }))} />
                <span><strong>Autoriser les demandes publiques d’ouverture d’établissement</strong><span className="mt-1 block text-[#69766F]">Si cette option est désactivée, le formulaire public de demande renvoie un refus et aucune demande n’est enregistrée.</span></span>
              </label>
              <div className="flex justify-end">
                <button type="button" onClick={handleSavePlatformSettings} className="min-h-11 rounded-lg bg-[#087C4B] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#0B3D2E]">Enregistrer les paramètres</button>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'ACCESS' && (
          <section className="space-y-5">
            <header className="sh-page-head"><h2 className="sh-page-title">Permissions plateforme</h2><p className="sh-page-lede">Attribuez les droits strictement nécessaires aux identités d’administration centrale.</p><div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold"><span className="rounded-[3px] border border-[#DCE3DE] bg-white px-2.5 py-1.5 text-[#34443A]">{platformIdentities.length} identité(s) administrateur</span><span className="rounded-[3px] border border-[#DCE3DE] bg-white px-2.5 py-1.5 text-[#34443A]">{platformPermissionOptions.length} permissions configurables</span></div></header>
            {platformIdentities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E3EAE5] bg-white p-8 text-center text-sm text-[#69766F]">Aucune autre identité plateforme n’est disponible.</div>
            ) : platformIdentities.map((identity: any) => (
              <div key={identity.id} className="space-y-4 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">{identity.fullName || 'Administrateur plateforme'}</h3>
                    <p className="text-xs text-[#69766F]">{identity.email} · MFA {identity.mfaEnabled ? 'activée' : 'non activée'} · {identity.status}</p>
                  </div>
                  <span className="text-[10px] text-[#69766F]">{(permissionDrafts[identity.id] || []).length} autorisation(s)</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {platformPermissionOptions.map(([permission, label]) => (
                    <label key={permission} className="flex min-h-11 items-start gap-2 rounded-lg border border-[#E3EAE5] p-3 text-xs transition hover:bg-[#F7F9F7]">
                      <input
                        type="checkbox"
                        checked={(permissionDrafts[identity.id] || []).includes(permission)}
                        onChange={(event) => setPermissionDrafts((current) => ({
                          ...current,
                          [identity.id]: event.target.checked
                            ? [...new Set([...(current[identity.id] || []), permission])]
                            : (current[identity.id] || []).filter((item) => item !== permission),
                        }))}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button type="button" onClick={() => handleSavePlatformPermissions(identity)} className="min-h-11 rounded-lg bg-[#087C4B] px-4 py-2.5 text-sm font-bold text-white">Enregistrer les permissions</button>
                </div>
              </div>
            ))}
          </section>
        )}

        {activeTab === 'SECURITY' && (
          <section className="max-w-4xl space-y-5">
            <header className="sh-page-head"><h2 className="sh-page-title">Sécurité et sessions</h2><p className="sh-page-lede">Indicateurs issus des sessions et des identités enregistrées. Ils ne remplacent pas les contrôles d’infrastructure ni un audit indépendant.</p></header>
            {securityData ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#69766F]">Sessions actives</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#17251D]">{securityData.activeSessions ?? '—'}</p><p className="mt-1 text-[10px] text-[#69766F]">Sur {securityData.totalSessions ?? '—'} sessions enregistrées</p></div>
                  <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#69766F]">Identités plateforme actives</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#17251D]">{securityData.activePlatformIdentityCount ?? '—'}</p></div>
                  <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#69766F]">Adoption MFA</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#17251D]">{securityData.mfaAdoptionRate === null || securityData.mfaAdoptionRate === undefined ? '—' : `${securityData.mfaAdoptionRate}%`}</p><p className="mt-1 text-[10px] text-[#69766F]">{securityData.mfaAdoptionUsers ?? 0} identité(s) avec MFA activée</p></div>
                </div>
                <div className="rounded-xl border border-[#E3EAE5] bg-white p-4">
                  <h3 className="text-xs font-bold text-[#17251D]">Contrôles à vérifier dans l’hébergement</h3>
                  <p className="mt-2 text-xs leading-5 text-[#69766F]">La console peut mesurer les comptes et sessions applicatifs. Elle ne peut pas confirmer seule la configuration TLS du reverse proxy, le pare-feu, les sauvegardes, les protections réseau ni l’exécution d’un audit externe.</p>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#E3EAE5] pt-3"><span className="text-xs text-[#34443A]">Vérification TLS / proxy</span><span className="rounded-md bg-[#FFFBEB] px-2 py-1 text-[10px] font-semibold text-[#92400E]">À vérifier côté hébergeur</span></div>
                </div>
                <p className="text-[10px] text-[#69766F]">Données générées le {securityData.generatedAt ? new Date(securityData.generatedAt).toLocaleString('fr-FR') : '—'}. Ces indicateurs ne remplacent pas un audit de sécurité indépendant.</p>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-[#E3EAE5] bg-white p-8 text-center text-xs text-[#69766F]">Les indicateurs de sécurité ne sont pas disponibles pour cette identité.</div>
            )}
          </section>
        )}

        {activeTab === 'AUDIT' && (
          <section className="space-y-4">
            <header><h2 className="sh-page-title">Journal d’audit</h2><p className="sh-page-lede">Historique des actions de sécurité et d’administration enregistrées par la plateforme.</p><p className="mt-1.5 text-[12.5px] font-semibold text-[#087C4B]">{auditLogs.length} événement(s) chargé(s)</p></header>
            <div className="rounded-xl border border-[#E3EAE5] bg-white p-3"><label className="block text-xs font-semibold text-[#34443A]">Rechercher dans le journal<input type="search" value={auditSearch} onChange={event=>setAuditSearch(event.target.value)} placeholder="Action, acteur, adresse IP ou détail…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" /></label><p className="mt-2 text-[11px] text-[#69766F]">{filteredAuditLogs.length} résultat(s) affiché(s).</p></div>
            <div className="hidden overflow-x-auto rounded-xl border border-[#E3EAE5] bg-white md:block"><table className="w-full min-w-[800px] text-left text-xs"><thead className="bg-[#F1F6F2] text-[10px] uppercase tracking-wide text-[#69766F]"><tr>{['Action','Acteur','Détails','Adresse IP','Date'].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{filteredAuditLogs.map(log=><tr key={log.id} className="border-t border-[#E3EAE5] hover:bg-[#F7F9F7]"><td className="px-3 py-3 font-mono font-bold text-[#087C4B]">{log.action}</td><td className="px-3 py-3">{log.userEmail||log.userFullName||log.userId||'—'}</td><td className="max-w-[360px] break-words px-3 py-3 text-[#69766F]">{typeof log.details==='object'?JSON.stringify(log.details):log.details||'—'}</td><td className="px-3 py-3 font-mono">{log.ip||'—'}</td><td className="px-3 py-3 text-[#69766F]">{log.createdAt?new Date(log.createdAt).toLocaleString('fr-FR'):'—'}</td></tr>)}{filteredAuditLogs.length===0&&<tr><td colSpan={5} className="p-8 text-center text-xs text-[#69766F]">{auditLogs.length?'Aucun événement correspondant à la recherche.':'Aucun journal d’audit enregistré.'}</td></tr>}</tbody></table></div>
            <div className="space-y-2 md:hidden">{filteredAuditLogs.map(log=><article key={log.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-2"><h3 className="break-words font-mono text-xs font-bold text-[#087C4B]">{log.action}</h3><time className="shrink-0 text-[10px] text-[#69766F]">{log.createdAt?new Date(log.createdAt).toLocaleDateString('fr-FR'):'—'}</time></div><p className="mt-2 break-words text-xs font-semibold text-[#17251D]">{log.userEmail||log.userFullName||log.userId||'Acteur non renseigné'}</p><p className="mt-2 break-words text-[11px] text-[#69766F]">{typeof log.details==='object'?JSON.stringify(log.details):log.details||'Aucun détail'}</p><div className="mt-3 flex flex-wrap gap-2 text-[10px] text-[#69766F]"><span className="rounded bg-[#F1F6F2] px-2 py-1">IP : {log.ip||'—'}</span><span className="rounded bg-[#F1F6F2] px-2 py-1">{log.createdAt?new Date(log.createdAt).toLocaleString('fr-FR'):'Date indisponible'}</span></div></article>)}{filteredAuditLogs.length===0&&<div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white p-8 text-center text-xs text-[#69766F]">{auditLogs.length?'Aucun événement correspondant.':'Aucun journal d’audit enregistré.'}</div>}</div>
          </section>
        )}
      </main>

      {/* Provision New School Modal */}
      {newSchoolModal && (
        <div className="fixed inset-0 z-50 bg-[#071C15]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E3EAE5] max-w-lg w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-[#17251D]">Provisionner un nouvel établissement</h3>
            <form onSubmit={handleCreateSchool} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#17251D] mb-1">Nom de l'école *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Institution Sainte-Rose"
                    value={newSchoolData.name}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3EAE5] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#17251D] mb-1">Code unique *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: ISR"
                    value={newSchoolData.code}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-[#E3EAE5] rounded-lg text-xs font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#17251D] mb-1">Email officiel *</label>
                  <input
                    type="email"
                    required
                    placeholder="direction@isr.ht"
                    value={newSchoolData.email}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3EAE5] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#17251D] mb-1">Téléphone</label>
                  <input
                    type="text"
                    placeholder="+509 ..."
                    value={newSchoolData.phone}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E3EAE5] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#E3EAE5]">
                <h4 className="text-[11px] font-bold uppercase text-[#087C4B] mb-2">Administrateur initial</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#17251D] mb-1">Nom *</label>
                    <input
                      type="text"
                      required
                      placeholder="Directeur"
                      value={newSchoolData.adminName}
                      onChange={(e) => setNewSchoolData({ ...newSchoolData, adminName: e.target.value })}
                      className="w-full px-3 py-2 border border-[#E3EAE5] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#17251D] mb-1">Email admin *</label>
                    <input
                      type="email"
                      required
                      placeholder="directeur@isr.ht"
                      value={newSchoolData.adminEmail}
                      onChange={(e) => setNewSchoolData({ ...newSchoolData, adminEmail: e.target.value })}
                      className="w-full px-3 py-2 border border-[#E3EAE5] rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E3EAE5]">
                <button
                  type="button"
                  onClick={() => setNewSchoolModal(false)}
                  className="px-4 py-2 border border-[#E3EAE5] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#087C4B] hover:bg-[#00B96B] text-white text-xs font-bold rounded-xl cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-[#071C15]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E3EAE5] max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 flex items-center justify-center font-bold">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#17251D]">Action sensible</h3>
                <p className="text-xs text-[#69766F]">Réauthentification requise</p>
              </div>
            </div>

            <p className="text-xs text-[#69766F] leading-relaxed">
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E3EAE5] text-xs focus:border-[#00B96B] focus:outline-none"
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
                  className="px-3.5 py-2 border border-[#E3EAE5] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#087C4B] text-white text-xs font-bold rounded-xl hover:bg-[#00B96B] cursor-pointer"
                >
                  Confirmer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
      <nav aria-label="Navigation mobile super administrateur" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#DCE3DE] bg-white md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="mx-auto grid max-w-xl grid-cols-4">
          {[
            { id: 'OVERVIEW', label: 'Accueil', icon: LayoutDashboard },
            { id: 'INSTITUTIONS', label: 'Écoles', icon: GraduationCap },
            { id: 'REQUESTS', label: 'Demandes', icon: Inbox },
          ].map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            return <button key={item.id} type="button" onClick={() => { setActiveTab(item.id as typeof activeTab); setMobileMenuOpen(false); }} aria-current={selected ? 'page' : undefined}
              className={'relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] ' + (selected ? 'font-semibold text-[#0B3D2E]' : 'text-[#5F6B64]')}>
              {selected && <span className="absolute inset-x-4 top-0 h-[2px] bg-[#087C4B]" />}
              <Icon className={'h-5 w-5 ' + (selected ? 'text-[#087C4B]' : '')} strokeWidth={1.7} /><span>{item.label}</span>
            </button>;
          })}
          <button type="button" onClick={() => setMobileMenuOpen(true)} className="flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] text-[#5F6B64]" aria-label="Ouvrir toutes les rubriques">
            <MoreHorizontal className="h-5 w-5" strokeWidth={1.7} /><span>Menu</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

export default PlatformAdminLayout;
