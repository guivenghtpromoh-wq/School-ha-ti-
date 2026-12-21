import React, { useState, useEffect, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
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
  const reduceMotion = useReducedMotion();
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
  const SCHOOL_STATUS: Record<string, { label: string; color: string }> = { ACTIVE: { label: 'Actifs', color: '#059669' }, SUSPENDED: { label: 'Suspendus', color: '#F59E0B' }, ARCHIVED: { label: 'Archivés', color: '#64748B' }, PENDING: { label: 'En attente', color: '#2563EB' } };
  const REQUEST_STATUS: Array<[string, string, string]> = [['PENDING', 'En attente', '#F59E0B'], ['UNDER_REVIEW', 'En examen', '#2563EB'], ['APPROVED', 'Approuvées', '#059669'], ['REJECTED', 'Rejetées', '#EF4444']];
  const TICKET_STATUS: Record<string, { label: string; color: string }> = { OPEN: { label: 'Ouverts', color: '#EF4444' }, IN_PROGRESS: { label: 'En cours', color: '#2563EB' }, WAITING: { label: 'En attente', color: '#F59E0B' }, RESOLVED: { label: 'Résolus', color: '#059669' }, CLOSED: { label: 'Clôturés', color: '#64748B' } };
  const ROLE_NAMES: Record<string, string> = { DIRECTION: 'Direction', ADMINISTRATION: 'Administration', COMPTABILITE: 'Comptabilité', RH: 'RH', SERVICES_SCOLAIRES: 'Services scolaires', PROFESSEUR: 'Enseignants', ELEVE: 'Élèves', PARENT: 'Parents', PLATFORM: 'Plateforme' };
  const openTickets = supportTickets.filter((t) => !['RESOLVED', 'CLOSED'].includes(t.status)).length;
  const pendingRequestsList = requests.filter((r) => r.status === 'PENDING').slice(0, 4);

  return (
    <div className="sh-ws flex min-h-screen text-[#0F172A]">
      {mobileMenuOpen && <button aria-label="Fermer le menu" onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 z-30 bg-[#0B1220]/60 backdrop-blur-[2px] md:hidden" />}
      <aside className={'sh-nav fixed inset-y-0 left-0 z-40 flex w-[280px] max-w-[86vw] flex-col bg-[#0B1220] text-white transition-transform duration-200 md:sticky md:top-0 md:h-screen md:w-[272px] md:max-w-none md:translate-x-0 ' + (mobileMenuOpen ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-[68px] items-center gap-3 border-b border-white/[0.06] px-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-[0_0_0_4px_rgba(255,255,255,.06)]"><img src="/school-haiti.svg" alt="School Haïti" className="h-full w-full object-contain" /></div>
          <div className="min-w-0 flex-1">
            <p className="sh-display truncate text-[14px] font-bold">{platformSettings.platformName || 'School Haïti'}</p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#F5B700]"><ShieldCheck className="h-3 w-3" />Console super-admin</p>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-2 text-[#94A3B8] hover:bg-white/10 md:hidden" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>
        <div className="px-3 pt-4">
          <label className="flex h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 text-[#64748B] focus-within:border-white/25">
            <Search className="h-4 w-4 shrink-0" />
            <input value={menuSearch} onChange={(e) => setMenuSearch(e.target.value)} placeholder="Rechercher une rubrique…" className="w-full min-w-0 bg-transparent text-[13px] text-white placeholder:text-[#64748B] outline-none" />
          </label>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-4" aria-label="Navigation plateforme">
          {navigationGroups.map((group) => {
            const visibleItems = group.items.filter((item) => !normalizedMenuSearch || item.label.toLocaleLowerCase('fr').includes(normalizedMenuSearch));
            if (!visibleItems.length) return null;
            return (
              <div key={group.title} className="mb-4">
                <p className="px-3 pb-1.5 text-[10px] font-bold tracking-[0.14em] text-[#475569]">{group.title}</p>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const selected = activeTab === item.id;
                    return (
                      <button key={item.id} onClick={() => { setActiveTab(item.id as typeof activeTab); setMobileMenuOpen(false); }} aria-current={selected ? 'page' : undefined}
                        className={'relative flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] transition-colors ' + (selected ? 'bg-white/[0.08] font-semibold text-white' : 'text-[#94A3B8] hover:bg-white/[0.05] hover:text-white')}>
                        {selected && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[#F5B700]" />}
                        <Icon className={'h-[18px] w-[18px] shrink-0 ' + (selected ? 'text-[#F5B700]' : '')} strokeWidth={1.8} />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {'count' in item && Number(item.count) > 0 && <span className={'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ' + (selected ? 'bg-[#F5B700] text-[#0B1220]' : 'bg-white/[0.08] text-[#94A3B8]')}>{item.count}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {normalizedMenuSearch && navigationGroups.every((group) => group.items.every((item) => !item.label.toLocaleLowerCase('fr').includes(normalizedMenuSearch))) && <p className="px-3 py-4 text-sm text-[#64748B]">Aucune rubrique trouvée.</p>}
        </nav>
        <div className="border-t border-white/[0.06] p-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#F5B700] to-[#EA580C] text-[12px] font-bold text-[#0B1220]">{platformInitials}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold">{user?.email || 'Super administrateur'}</p>
              <p className="truncate text-[11px] text-[#64748B]">Super administrateur</p>
            </div>
            <button onClick={async () => { await logout(); navigate('/auth/personnel'); }} title="Déconnexion" aria-label="Déconnexion" className="rounded-lg p-2 text-[#94A3B8] transition hover:bg-white/10 hover:text-white">
              <LogOut className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/85 px-3 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="rounded-xl border border-[#E2E8F0] p-2 text-[#334155] hover:bg-[#F1F5F9] md:hidden" aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></button>
            <div className="min-w-0">
              <p className="hidden truncate text-[11.5px] capitalize text-[#94A3B8] sm:block">Administration centrale{activeNavGroup ? ` › ${activeNavGroup.title.toLocaleLowerCase('fr')}` : ''}</p>
              <p className="sh-display truncate text-[15px] font-bold text-[#0F172A] sm:text-base">{activeNavItem?.label || 'Vue générale'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857] sm:inline-flex"><span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />Plateforme opérationnelle</span>
            <button onClick={loadData} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E2E8F0] px-3 text-xs font-semibold text-[#334155] transition hover:bg-[#F1F5F9] disabled:opacity-50" title="Actualiser les données">
              <RefreshCw className={'h-4 w-4 ' + (loading ? 'animate-spin' : '')} /><span className="hidden sm:inline">Actualiser</span>
            </button>
          </div>
        </header>
      {/* Main Content Body */}
      <main className={'mx-auto w-full max-w-[1440px] flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:p-6 md:pb-8 lg:px-8 ' + (activeTab === 'OVERVIEW' ? '' : 'sh-module')}>

        {activeTab === 'PROFILE' && <React.Suspense fallback={<div className="p-6 text-sm">Chargement du profil...</div>}><ProfileSettings /></React.Suspense>}
        {activeTab === 'ACCOUNT' && <React.Suspense fallback={<div className="p-6 text-sm">Chargement de la sécurité...</div>}><AccountSecuritySettings /></React.Suspense>}

        {activeTab === 'OVERVIEW' && (
          <section className="space-y-6">
            <motion.header initial={reduceMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative isolate overflow-hidden rounded-[20px] bg-gradient-to-br from-[#0B1220] via-[#1A1F3A] to-[#3B2A0A] px-5 py-6 text-white shadow-[0_20px_50px_-20px_rgba(11,18,32,.55)] sm:px-8 sm:py-8">
              <div className="sh-grid-bg pointer-events-none absolute inset-0 opacity-60" />
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[#F5B700]/10 blur-3xl" />
              <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-white/15"><ShieldCheck className="h-3.5 w-3.5 text-[#F5B700]" />Administration centrale</span>
                  <h2 className="sh-display mt-4 text-[26px] font-extrabold tracking-tight sm:text-[32px]">Réseau {platformSettings.platformName || 'School Haïti'}</h2>
                  <p className="mt-2 max-w-2xl text-[13px] leading-6 text-white/65">Supervision des établissements, des comptes, des demandes d’adhésion et du support à l’échelle nationale.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setActiveTab('REQUESTS')} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-3.5 text-xs font-bold text-[#0F172A] hover:bg-[#F1F5F9]"><Inbox className="h-4 w-4" />Examiner les demandes</button>
                  <button type="button" onClick={() => { setActiveTab('INSTITUTIONS'); setNewSchoolModal(true); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/10 px-3.5 text-xs font-bold ring-1 ring-white/20 hover:bg-white/15"><Plus className="h-4 w-4" />Provisionner une école</button>
                </div>
              </div>
            </motion.header>

            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-5">
              <KpiCard index={0} label="Établissements" value={typeof stats?.totalSchools === 'number' ? formatNumber(stats.totalSchools) : '—'} hint="Réseau enregistré" icon={GraduationCap} tone="blue" spark={perMonth(schools, 'createdAt').map((m) => m.value)} onClick={() => setActiveTab('INSTITUTIONS')} />
              <KpiCard index={1} label="Établissements actifs" value={typeof stats?.activeSchools === 'number' ? formatNumber(stats.activeSchools) : '—'} hint={typeof stats?.totalSchools === 'number' && stats.totalSchools > 0 ? `${Math.round((stats.activeSchools / stats.totalSchools) * 100)}% du réseau` : 'Instances actives'} icon={Building2} tone="emerald" onClick={() => setActiveTab('INSTITUTIONS')} />
              <KpiCard index={2} label="Demandes en attente" value={typeof stats?.pendingRequests === 'number' ? formatNumber(stats.pendingRequests) : '—'} hint="À examiner" icon={Inbox} tone="amber" badge={stats?.pendingRequests > 0 ? { text: 'Action requise', tone: 'amber' } : undefined} onClick={() => setActiveTab('REQUESTS')} />
              <KpiCard index={3} label="Comptes utilisateurs" value={typeof stats?.totalUsers === 'number' ? formatNumber(stats.totalUsers) : '—'} hint="Tous rôles confondus" icon={Users} tone="violet" onClick={() => setActiveTab('USERS')} />
              <KpiCard index={4} label="Tickets ouverts" value={formatNumber(openTickets)} hint={`${formatNumber(supportTickets.length)} tickets au total`} icon={Headset} tone="rose" onClick={() => setActiveTab('SUPPORT')} />
            </div>

            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-label="Analyses de la plateforme">
              <Panel className="lg:col-span-2" title="Croissance du réseau" subtitle="Nouveaux établissements · 6 derniers mois" action={<LinkAction onClick={() => setActiveTab('INSTITUTIONS')}>Établissements</LinkAction>}>
                <AreaChart bars data={perMonth(schools, 'createdAt')} color="#2563EB" valueFormatter={(v) => formatNumber(v)} />
              </Panel>
              <Panel title="Statut des établissements" subtitle="Répartition actuelle">
                <DonutChart segments={Object.entries(tally(schools, (s) => s.status)).map(([k, v]) => ({ key: k, label: SCHOOL_STATUS[k]?.label || k, value: v as number, color: SCHOOL_STATUS[k]?.color }))} centerLabel="Écoles" />
              </Panel>
              <Panel title="Comptes par rôle" subtitle="Utilisateurs chargés" action={<LinkAction onClick={() => setActiveTab('USERS')}>Comptes</LinkAction>}>
                <BarList items={Object.entries(tally(globalUsers, (u) => u.role || 'PLATFORM')).sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 8).map(([k, v]) => ({ label: ROLE_NAMES[k] || k, value: v as number, color: '#8B5CF6' }))} />
              </Panel>
              <Panel title="Demandes d’adhésion" subtitle="Pipeline de validation" action={<LinkAction onClick={() => setActiveTab('REQUESTS')}>Traiter</LinkAction>}>
                <Pipeline steps={REQUEST_STATUS.map(([k, label, color]) => ({ key: k, label, color, value: requests.filter((r) => r.status === k).length }))} />
                {pendingRequestsList.length > 0 && (
                  <ul className="mt-4 space-y-2 border-t border-[#F1F5F9] pt-3">
                    {pendingRequestsList.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate font-semibold text-[#0F172A]">{r.institutionName}</span>
                        <span className="shrink-0 text-[#94A3B8]">{r.city || r.department}</span>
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
              {(stats?.recentAuditLogs || []).length === 0 ? <p className="rounded-xl bg-[#F8FAFC] p-5 text-center text-xs text-[#64748B]">Aucune activité récente disponible.</p> : (
                <ol className="relative space-y-0">
                  {(stats.recentAuditLogs || []).slice(0, 6).map((log: any) => (
                    <li key={log.id} className="flex gap-3 border-t border-[#F1F5F9] py-3 first:border-t-0">
                      <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F1F5F9] text-[#475569]"><ScrollText className="h-3.5 w-3.5" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[13px] font-semibold text-[#0F172A]">{log.action}</p>
                        <p className="mt-0.5 text-[11.5px] text-[#64748B]">{log.entity || 'Événement plateforme'}</p>
                      </div>
                      <time className="shrink-0 text-[11px] text-[#94A3B8]">{log.createdAt ? new Date(log.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</time>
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
              <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#047857]">Réseau scolaire</p><h2 className="mt-1 text-xl font-bold text-[#0F172A]">Établissements partenaires</h2><p className="mt-1 text-xs text-[#64748B]">Suivi des instances scolaires et de leur statut.</p></div>
              <button
                onClick={() => setNewSchoolModal(true)}
                className="px-4 py-2.5 bg-[#047857] hover:bg-[#10B981] text-white text-xs font-bold rounded-xl flex items-center gap-2 transition cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Provisionner une école</span>
              </button>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3"><label className="block text-xs font-semibold text-[#334155]">Rechercher un établissement<input type="search" value={institutionSearch} onChange={event=>setInstitutionSearch(event.target.value)} placeholder="Nom, code, contact ou statut…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm outline-none focus:border-[#047857]" /></label><p className="mt-2 text-[11px] text-[#64748B]">{filteredSchools.length} résultat(s) sur {schools.length} établissement(s).</p></div>
            <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="p-3.5">Établissement</th>
                      <th className="p-3.5">Code</th>
                      <th className="p-3.5">Contact</th>
                      <th className="p-3.5">Statut</th>
                      <th className="p-3.5">Date de création</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredSchools.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-[#64748B]">
                          Aucun établissement enregistré pour le moment.
                        </td>
                      </tr>
                    ) : (
                      filteredSchools.map((s) => (
                        <tr key={s.id} className="hover:bg-[#F8FAFC]/50">
                          <td className="p-3.5 font-bold text-[#0F172A]">{s.name}</td>
                          <td className="p-3.5 font-mono text-[#047857] font-semibold">{s.code}</td>
                          <td className="p-3.5 text-[#64748B]">{s.email || s.phone || 'Non renseigné'}</td>
                          <td className="p-3.5">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#10B981]/15 text-[#047857]">
                              {s.status}
                            </span>
                          </td>
                          <td className="p-3.5 text-[#64748B]">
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
              {filteredSchools.map(s=><article key={s.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words text-sm font-bold text-[#0F172A]">{s.name}</h3><p className="mt-1 font-mono text-[11px] text-[#047857]">{s.code}</p></div><span className="shrink-0 rounded-md bg-[#F1F5F9] px-2 py-1 text-[10px] font-bold text-[#047857]">{s.status}</span></div><p className="mt-3 break-words text-xs text-[#64748B]">{s.email||s.phone||'Contact non renseigné'}</p><p className="mt-1 text-[10px] text-[#64748B]">Créé le {s.createdAt?new Date(s.createdAt).toLocaleDateString('fr-FR'):'—'}</p></article>)}
              {filteredSchools.length===0&&<div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center text-xs text-[#64748B]">Aucun établissement ne correspond à cette recherche.</div>}
            </div>
          </div>
        )}

        {activeTab === 'REQUESTS' && (
          <div className="space-y-6">
            <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#047857]">Admission des établissements</p><h2 className="mt-1 text-xl font-bold text-[#0F172A]">Demandes d’adhésion</h2><p className="mt-1 text-xs text-[#64748B]">Examinez les dossiers avant tout provisionnement.</p><p className="mt-2 text-[11px] font-semibold text-[#047857]">{requests.filter(r=>r.status==='PENDING').length} demande(s) en attente</p></div>
            <label className="block rounded-xl border border-[#E2E8F0] bg-white p-3 text-xs font-semibold text-[#334155]">Rechercher une demande<input type="search" value={requestSearch} onChange={event=>setRequestSearch(event.target.value)} placeholder="École, responsable, ville, contact…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm outline-none focus:border-[#047857]" /></label>

            <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="p-3.5">École</th>
                      <th className="p-3.5">Département</th>
                      <th className="p-3.5">Responsable</th>
                      <th className="p-3.5">Contact</th>
                      <th className="p-3.5">Effectif</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredRequests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-[#64748B]">
                          Aucune demande en attente.
                        </td>
                      </tr>
                    ) : (
                      filteredRequests.map((r) => (
                        <tr key={r.id} className="hover:bg-[#F8FAFC]/50">
                          <td className="p-3.5 font-bold text-[#0F172A]">{r.institutionName}</td>
                          <td className="p-3.5">{r.department} - {r.city}</td>
                          <td className="p-3.5">
                            <div className="font-semibold">{r.responsibleName}</div>
                            <div className="text-[11px] text-[#64748B]">{r.responsibleFunction}</div>
                          </td>
                          <td className="p-3.5 text-[#64748B]">
                            <div>{r.email}</div>
                            <div>{r.phone}</div>
                          </td>
                          <td className="p-3.5 font-mono">{r.estimatedStudentCount}</td>
                          <td className="p-3.5 text-right space-x-2">
                            {r.status === 'PENDING' ? (
                              <>
                                <button
                                  onClick={() => handleApproveRequest(r.id)}
                                  className="px-3 py-1.5 rounded-lg bg-[#047857] hover:bg-[#10B981] text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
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
                              <span className="font-semibold text-xs text-[#64748B]">{r.status}</span>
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
              {filteredRequests.map(r=><article key={r.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-bold text-[#0F172A]">{r.institutionName}</h3><span className="rounded-md bg-[#F1F5F9] px-2 py-1 text-[10px] font-semibold">{r.status}</span></div><p className="mt-1 text-xs text-[#64748B]">{r.department} · {r.city}</p><p className="mt-3 text-xs font-semibold">{r.responsibleName}</p><p className="text-[11px] text-[#64748B]">{r.email} · {r.phone}</p><p className="mt-2 text-[11px] text-[#64748B]">Effectif estimé : {r.estimatedStudentCount??'—'}</p>{r.status==='PENDING'&&<div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={()=>handleApproveRequest(r.id)} className="min-h-10 rounded-lg bg-[#047857] px-2 text-xs font-bold text-white">Approuver</button><button type="button" onClick={()=>handleRejectRequest(r.id)} className="min-h-10 rounded-lg bg-red-50 px-2 text-xs font-bold text-red-700">Rejeter</button></div>}</article>)}
              {filteredRequests.length===0&&<div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center text-xs text-[#64748B]">Aucune demande correspondante.</div>}
            </div>
          </div>
        )}


        {activeTab === 'USERS' && (
          <section className="space-y-4">
            <header><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#047857]">Identités et accès</p><h2 className="mt-1 text-xl font-bold text-[#0F172A]">Utilisateurs de la plateforme</h2><p className="mt-1 text-xs text-[#64748B]">Supervision globale des comptes. Aucun mot de passe ni secret n’est exposé.</p></header>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3"><label className="block text-xs font-semibold text-[#334155]">Rechercher un utilisateur<input type="search" value={userSearch} onChange={event=>setUserSearch(event.target.value)} placeholder="Nom, email, rôle ou établissement…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm outline-none focus:border-[#047857]" /></label><p className="mt-2 text-[11px] text-[#64748B]">{filteredGlobalUsers.length} résultat(s) sur {globalUsers.length} compte(s).</p></div>
            <div className="hidden overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white md:block"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-[#F1F5F9]"><tr>{['Nom','Identifiant','Rôle','Établissement','État','Action'].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{filteredGlobalUsers.map(item=><tr key={item.id} className="border-t border-[#E2E8F0] hover:bg-[#F8FAFC]"><td className="px-3 py-3 font-semibold">{item.fullName}</td><td className="px-3 py-3">{item.email||item.institutionalId||'—'}</td><td className="px-3 py-3">{item.role||'PLATFORM'}</td><td className="px-3 py-3">{item.organizationName||'Plateforme'}</td><td className="px-3 py-3"><span className={item.isActive?'text-[#047857]':'text-[#B91C1C]'}>{item.isActive?'Actif':'Inactif'}</span></td><td className="px-3 py-3">{item.organizationId?<button type="button" onClick={()=>handleToggleUser(item)} className="min-h-9 rounded-md border border-[#E2E8F0] px-2.5 text-[11px] font-semibold">{item.isActive?'Suspendre':'Réactiver'}</button>:'—'}</td></tr>)}{filteredGlobalUsers.length===0&&<tr><td colSpan={6} className="p-8 text-center text-xs text-[#64748B]">Aucun utilisateur correspondant.</td></tr>}</tbody></table></div>
            <div className="space-y-2 md:hidden">{filteredGlobalUsers.map(item=><article key={item.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words text-sm font-bold text-[#0F172A]">{item.fullName||'Utilisateur'}</h3><p className="mt-1 break-all text-[11px] text-[#64748B]">{item.email||item.institutionalId||'Identifiant non renseigné'}</p></div><span className={item.isActive?'rounded-md bg-[#F1F5F9] px-2 py-1 text-[10px] font-bold text-[#047857]':'rounded-md bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700'}>{item.isActive?'Actif':'Inactif'}</span></div><div className="mt-3 flex flex-wrap gap-2 text-[10px]"><span className="rounded bg-[#F1F5F9] px-2 py-1 font-semibold">{item.role||'PLATFORM'}</span><span className="rounded bg-[#F1F5F9] px-2 py-1">{item.organizationName||'Plateforme'}</span></div>{item.organizationId&&<button type="button" onClick={()=>handleToggleUser(item)} className="mt-3 min-h-10 w-full rounded-lg border border-[#E2E8F0] text-xs font-semibold">{item.isActive?'Suspendre le compte':'Réactiver le compte'}</button>}</article>)}{filteredGlobalUsers.length===0&&<div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center text-xs text-[#64748B]">Aucun utilisateur correspondant.</div>}</div>
          </section>
        )}

        {activeTab === 'PERSONNEL' && (
          <section className="space-y-4">
            <header><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#047857]">Ressources humaines</p><h2 className="mt-1 text-xl font-bold text-[#0F172A]">Personnel des établissements</h2><p className="mt-1 text-xs text-[#64748B]">Vue de supervision en lecture seule à l’échelle de la plateforme.</p></header>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3"><label className="block text-xs font-semibold text-[#334155]">Rechercher un membre du personnel<input type="search" value={personnelSearch} onChange={event=>setPersonnelSearch(event.target.value)} placeholder="Nom, matricule, fonction ou école…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm outline-none focus:border-[#047857]" /></label><p className="mt-2 text-[11px] text-[#64748B]">{filteredPersonnel.length} résultat(s) sur {globalPersonnel.length} membre(s).</p></div>
            <div className="hidden overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white md:block"><table className="w-full min-w-[680px] text-left text-xs"><thead className="bg-[#F1F5F9]"><tr>{['Nom','Matricule','Fonction','Établissement','État'].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{filteredPersonnel.map(item=><tr key={item.id} className="border-t border-[#E2E8F0] hover:bg-[#F8FAFC]"><td className="px-3 py-3 font-semibold">{item.firstName} {item.lastName}</td><td className="px-3 py-3">{item.matricule||'—'}</td><td className="px-3 py-3">{item.functionTitle||'—'}</td><td className="px-3 py-3">{item.organizationName||'—'}</td><td className="px-3 py-3">{item.status||'—'}</td></tr>)}{filteredPersonnel.length===0&&<tr><td colSpan={5} className="p-8 text-center text-xs text-[#64748B]">Aucun membre correspondant.</td></tr>}</tbody></table></div>
            <div className="space-y-2 md:hidden">{filteredPersonnel.map(item=><article key={item.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-bold text-[#0F172A]">{item.firstName} {item.lastName}</h3><span className="rounded-md bg-[#F1F5F9] px-2 py-1 text-[10px] font-semibold">{item.status||'—'}</span></div><p className="mt-2 text-xs text-[#047857]">{item.functionTitle||'Fonction non renseignée'}</p><dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]"><div><dt className="text-[#64748B]">Matricule</dt><dd className="mt-0.5 font-medium">{item.matricule||'—'}</dd></div><div><dt className="text-[#64748B]">Établissement</dt><dd className="mt-0.5 font-medium">{item.organizationName||'—'}</dd></div></dl></article>)}{filteredPersonnel.length===0&&<div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center text-xs text-[#64748B]">Aucun membre correspondant.</div>}</div>
          </section>
        )}

        {activeTab === 'SCHOOL_USERS' && (
          <section className="space-y-5">
            <div>
              <h2 className="text-base font-bold">Création des comptes et dossiers scolaires</h2>
              <p className="text-xs text-[#64748B]">Le Super Admin peut créer un élève ou un membre du personnel dans un établissement sélectionné. Chaque création exige une réauthentification.</p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
              <label className="block text-xs font-semibold">Établissement de destination
                <select value={selectedSchoolId} onChange={(event) => { setSelectedSchoolId(event.target.value); setCreatedActivation(null); }} className="mt-2 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm">
                  <option value="">Sélectionner un établissement</option>
                  {schools.filter((school) => school.status === 'ACTIVE').map((school) => <option key={school.id} value={school.id}>{school.name} · {school.code}</option>)}
                </select>
              </label>
              {schools.filter((school) => school.status === 'ACTIVE').length === 0 && <p className="mt-2 text-xs text-amber-700">Aucun établissement actif disponible. Créez ou réactivez un établissement avant de continuer.</p>}
            </div>
            <div className="grid gap-5 xl:grid-cols-2">
              <form onSubmit={handleCreatePlatformStudent} className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
                <div><h3 className="text-sm font-bold">Créer un élève</h3><p className="text-xs text-[#64748B]">Un dossier réel sera créé dans l’établissement sélectionné.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold">Prénom *
                    <input required minLength={2} value={schoolStudentDraft.firstName} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, firstName: event.target.value }))} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#047857] focus:ring-2 focus:ring-[#047857]/10" />
                  </label>
                  <label className="text-xs font-semibold">Nom *
                    <input required minLength={2} value={schoolStudentDraft.lastName} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, lastName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Sexe *
                    <select value={schoolStudentDraft.gender} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, gender: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"><option value="M">Masculin</option><option value="F">Féminin</option></select>
                  </label>
                  <label className="text-xs font-semibold">Date de naissance *
                    <input required type="date" value={schoolStudentDraft.birthDate} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, birthDate: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Matricule (facultatif)
                    <input value={schoolStudentDraft.matricule} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, matricule: event.target.value.toUpperCase() }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" placeholder="Généré automatiquement si vide" />
                  </label>
                  <label className="text-xs font-semibold">Classe
                    <select value={schoolStudentDraft.classId} onChange={(event) => setSchoolStudentDraft((current) => ({ ...current, classId: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm">
                      <option value="">Non affecté</option>
                      {schoolClasses.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name} · {schoolClass.level}</option>)}
                    </select>
                  </label>
                </div>
                <button type="submit" disabled={!selectedSchoolId || schoolUsersSaving} className="rounded-lg bg-[#047857] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Créer le dossier élève</button>
              </form>
              <form onSubmit={handleCreatePlatformPersonnel} className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
                <div><h3 className="text-sm font-bold">Créer un membre du personnel</h3><p className="text-xs text-[#64748B]">Directeur, professeur et personnel administratif ou technique. Les permissions métier sensibles restent attribuées séparément par la Direction de l’établissement.</p></div>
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
                    }} className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm">
                      <option value="DIRECTION">Directeur / Direction</option><option value="PROFESSEUR">Professeur</option><option value="ADMINISTRATION">Administration scolaire</option><option value="COMPTABILITE">Comptabilité</option><option value="RH">Ressources humaines</option><option value="SERVICES_SCOLAIRES">Services scolaires</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold">Prénom *
                    <input required minLength={2} value={schoolPersonnelDraft.firstName} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, firstName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Nom *
                    <input required minLength={2} value={schoolPersonnelDraft.lastName} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, lastName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Sexe *
                    <select value={schoolPersonnelDraft.gender} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, gender: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"><option value="M">Masculin</option><option value="F">Féminin</option></select>
                  </label>
                  <label className="text-xs font-semibold">Matricule *
                    <input required value={schoolPersonnelDraft.matricule} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, matricule: event.target.value.toUpperCase() }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Email (facultatif)
                    <input type="email" value={schoolPersonnelDraft.email} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, email: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Téléphone
                    <input value={schoolPersonnelDraft.phone} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, phone: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Fonction *
                    <input required value={schoolPersonnelDraft.functionTitle} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, functionTitle: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Département
                    <input value={schoolPersonnelDraft.departmentName} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, departmentName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold">Type de contrat
                    <select value={schoolPersonnelDraft.contractType} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, contractType: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"><option value="CDI">CDI</option><option value="CDD">CDD</option><option value="TEMPORAIRE">Temporaire</option><option value="VACATAIRE">Vacataire</option><option value="STAGIAIRE">Stagiaire</option></select>
                  </label>
                  {schoolPersonnelDraft.role === 'PROFESSEUR' && <label className="text-xs font-semibold">Spécialité
                    <input value={schoolPersonnelDraft.specialty} onChange={(event) => setSchoolPersonnelDraft((current) => ({ ...current, specialty: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
                  </label>}
                </div>
                <button type="submit" disabled={!selectedSchoolId || schoolUsersSaving} className="rounded-lg bg-[#047857] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Créer la fiche du personnel</button>
              </form>
            </div>
            {createdActivation && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                <h3 className="text-sm font-bold">Code d’activation créé — {createdActivation.kind}</h3>
                <p className="mt-1 text-xs text-[#64748B]">Ce code est affiché une seule fois. Remettez-le directement à la personne concernée. Elle devra choisir son propre mot de passe sur la page d’activation.</p>
                <p className="mt-3 rounded-lg bg-[#F8FAFC] p-3 font-mono text-sm font-bold tracking-wider">{createdActivation.activationCode}</p>
                <p className="mt-2 text-xs text-[#64748B]">Matricule : {createdActivation.matricule} · Rôle : {createdActivation.role} · Expiration : {createdActivation.activationExpiresAt ? new Date(createdActivation.activationExpiresAt).toLocaleString('fr-FR') : 'selon la politique d’activation'}</p>
                <button type="button" onClick={() => setCreatedActivation(null)} className="mt-3 rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-semibold">Masquer le code</button>
              </div>
            )}
          </section>
        )}

        {activeTab === 'SUPPORT' && (
          <section className="space-y-5">
            <header className="rounded-2xl border border-[#E2E8F0] bg-gradient-to-br from-[#047857] to-[#065F46] p-5 text-white sm:p-6"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Accompagnement des établissements</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Centre de support</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">Suivez les demandes, échangez avec les établissements et gérez les priorités jusqu’à leur résolution.</p><div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold"><span className="rounded-md bg-white/10 px-2.5 py-1.5">{supportTickets.length} tickets au total</span><span className="rounded-md bg-white/10 px-2.5 py-1.5">{supportTickets.filter(t=>!["RESOLVED","CLOSED"].includes(t.status)).length} à traiter</span></div></header>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div className="min-w-0 space-y-3">
                <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-[#0F172A]">Demandes de support</h3><span className="text-[11px] text-[#64748B]">{filteredSupportTickets.length} résultat(s)</span></div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_170px]"><input type="search" value={supportSearch} onChange={event=>setSupportSearch(event.target.value)} placeholder="Rechercher un ticket…" className="min-h-11 min-w-0 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm outline-none focus:border-[#047857]" /><select value={supportStatusFilter} onChange={event=>setSupportStatusFilter(event.target.value)} className="min-h-11 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm"><option value="ALL">Tous les statuts</option><option value="OPEN">Ouverts</option><option value="IN_PROGRESS">En cours</option><option value="WAITING_SCHOOL">En attente école</option><option value="RESOLVED">Résolus</option><option value="CLOSED">Clôturés</option></select></div>
                <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                  {filteredSupportTickets.map((ticket) => (
                    <button key={ticket.id} type="button" onClick={() => void loadSupportTicket(ticket.id)} className={`block w-full border-b border-[#E2E8F0] p-3 text-left last:border-b-0 hover:bg-[#F8FAFC] ${selectedSupportTicketId === ticket.id ? 'bg-[#F1F5F9]' : ''}`}>
                      <div className="flex items-start justify-between gap-2"><strong className="text-xs">{ticket.subject}</strong><span className="shrink-0 text-[10px] font-semibold text-[#047857]">{ticket.status}</span></div>
                      <p className="mt-1 text-[11px] text-[#64748B]">{ticket.organizationName} · {ticket.requesterName}</p>
                      <p className="mt-1 text-[10px] text-[#64748B]">Priorité : {ticket.priority} · {ticket.category}</p>
                    </button>
                  ))}
                  {filteredSupportTickets.length === 0 && <p className="p-8 text-center text-xs text-[#64748B]">{supportTickets.length?"Aucun ticket ne correspond aux filtres.":"Aucun ticket de support enregistré."}</p>}
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                  <h3 className="text-xs font-bold">Demandes d’ouverture d’établissement</h3>
                  <p className="mt-1 text-[11px] text-[#64748B]">{supportData?.activeRequests?.length || 0} demande(s) nécessitent un suivi.</p>
                  {(supportData?.activeRequests || []).map((item: any) => <p key={item.id} className="mt-2 border-t border-[#E2E8F0] pt-2 text-[11px]">{item.institutionName || item.id} · {item.status}</p>)}
                </div>
              </div>
              <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
                {!selectedSupportTicket ? <p className="py-10 text-center text-xs text-[#64748B]">{supportLoading ? 'Chargement…' : 'Sélectionnez un ticket pour consulter la conversation.'}</p> : (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-bold">{selectedSupportTicket.ticket.subject}</h3>
                      <p className="mt-1 text-[11px] text-[#64748B]">{selectedSupportTicket.ticket.organizationName} · {selectedSupportTicket.ticket.requesterName} · {selectedSupportTicket.ticket.requesterEmail}</p>
                      
                    </div>
                    <div className="max-h-72 space-y-3 overflow-y-auto border-y border-[#E2E8F0] py-3">
                      {(selectedSupportTicket.messages || []).map((message: any) => (
                        <div key={message.id} className={`rounded-lg p-3 text-xs ${message.authorScope === 'PLATFORM' ? 'ml-4 bg-[#F1F5F9]' : 'mr-4 bg-[#F8FAFC]'}`}>
                          <div className="mb-1 flex justify-between gap-2"><strong>{message.authorName || (message.authorScope === 'PLATFORM' ? 'Support SCHOOL HAÏTI' : 'Établissement')}</strong><span className="text-[10px] text-[#64748B]">{new Date(message.createdAt).toLocaleString('fr-FR')}</span></div>
                          <p className="whitespace-pre-wrap">{message.body}</p>
                        </div>
                      ))}
                    </div>
                    <form onSubmit={sendSupportReply} className="space-y-2">
                      <label className="block text-xs font-semibold">Réponse à l’établissement
                        <textarea required maxLength={6000} rows={4} value={supportReply} onChange={(event) => setSupportReply(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border border-[#E2E8F0] p-3 text-sm outline-none focus:border-[#047857]" placeholder="Écrivez une réponse claire et exploitable…" />
                      </label>
                      <div className="flex justify-end"><button type="submit" disabled={supportLoading || !supportReply.trim()} className="rounded-lg bg-[#047857] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Envoyer la réponse</button></div>
                    </form>
                    <div className="grid gap-2 border-t border-[#E2E8F0] pt-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold">Statut
                        <select value={supportStatus} onChange={(event) => setSupportStatus(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En cours</option><option value="WAITING_SCHOOL">En attente de l’établissement</option><option value="RESOLVED">Résolu</option><option value="CLOSED">Clôturé</option></select>
                      </label>
                      <label className="text-xs font-semibold">Priorité
                        <select value={supportPriority} onChange={(event) => setSupportPriority(event.target.value)} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2 py-2 text-xs"><option value="LOW">Basse</option><option value="NORMAL">Normale</option><option value="HIGH">Haute</option><option value="URGENT">Urgente</option></select>
                      </label>
                    </div>
                    <label className="block text-xs font-semibold sm:col-span-2">Note de résolution
                        <textarea rows={2} maxLength={2000} value={supportResolution} onChange={(event) => setSupportResolution(event.target.value)} className="mt-1 min-h-16 w-full rounded-lg border border-[#E2E8F0] p-3 text-sm outline-none focus:border-[#047857]" placeholder="Obligatoire pour marquer le ticket comme résolu ou clôturé." />
                      </label>
                      <div className="flex justify-end sm:col-span-2"><button type="button" onClick={updateSupportTicket} disabled={supportLoading} className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-semibold disabled:opacity-50">Enregistrer le suivi</button></div>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'CAMPUS_MODERATION' && (
          <section className="space-y-5">
            <header className="flex flex-wrap items-end justify-between gap-3">
              <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#047857]">Confiance et sécurité</p><h2 className="mt-1 text-xl font-bold text-[#0F172A]">Modération CampusLink</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-[#64748B]">Examinez les signalements transmis par les membres des établissements. Chaque décision doit être fondée sur le contenu et les règles de la communauté.</p></div>
              <button type="button" onClick={loadCampusReports} disabled={campusReportsLoading} className="inline-flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw className={'h-4 w-4 ' + (campusReportsLoading ? 'animate-spin' : '')}/>Actualiser</button>
            </header>
            {campusReports.length === 0 ? <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-[#94A3B8]"/><h3 className="mt-3 text-sm font-bold text-[#0F172A]">Aucun signalement en attente</h3><p className="mt-1 text-xs text-[#64748B]">Les nouveaux signalements apparaîtront ici lorsqu’ils seront soumis.</p></div> :
              <div className="space-y-3">{campusReports.map((report: any) => <article key={report.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-bold text-[#0F172A]">{report.authorName || 'Auteur inconnu'} <span className="font-normal text-[#64748B]">· {report.institutionName || 'Établissement'}</span></p><p className="mt-1 text-[11px] text-[#64748B]">Signalé par {report.reporterName || 'Membre'} · {report.createdAt ? new Date(report.createdAt).toLocaleString('fr-FR') : ''}</p></div><span className="rounded-md bg-[#FFFBEB] px-2 py-1 text-[10px] font-bold text-[#8A5410]">EN ATTENTE</span></div>
                <div className="mt-3 rounded-lg bg-[#F8FAFC] p-3"><p className="whitespace-pre-wrap break-words text-sm text-[#26362D]">{report.postContent || '[Contenu vide]'}</p></div>
                <p className="mt-3 text-xs font-semibold text-[#334155]">Motif du signalement</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#59665E]">{report.reason}</p>
                <p className="mt-2 text-[11px] text-[#64748B]">État de la publication : {report.postStatus}</p>
                <div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" disabled={campusReportsLoading} onClick={() => decideCampusReport(report.id, 'DISMISS')} className="rounded-md border border-[#E2E8F0] px-3 py-2 text-xs font-semibold text-[#334155] disabled:opacity-50">Classer sans suite</button><button type="button" disabled={campusReportsLoading} onClick={() => decideCampusReport(report.id, 'REMOVE_POST')} className="rounded-md bg-[#8B2635] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Retirer la publication</button></div>
              </article>)}</div>}
            <div className="space-y-3 pt-3">
              <div><h3 className="text-sm font-bold text-[#0F172A]">Historique des décisions</h3><p className="mt-1 text-xs text-[#64748B]">Journal des actions de modération effectuées par l’administration centrale.</p></div>
              {campusModerationHistory.length === 0 ? <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-white p-4 text-center text-xs text-[#64748B]">Aucune décision enregistrée.</p> : <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">{campusModerationHistory.map((entry: any) => {
                let detail: any = {};
                try { detail = JSON.parse(entry.details || '{}'); } catch { detail = {}; }
                return <div key={entry.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F1F5F9] p-3 last:border-b-0"><div><p className="text-xs font-semibold text-[#26362D]">{entry.action === 'CAMPUSLINK_POST_REMOVED' ? 'Publication retirée' : 'Signalement classé sans suite'}</p><p className="mt-1 text-[11px] text-[#64748B]">Par {entry.moderatorName || entry.moderatorEmail || 'Administration'} · Référence {entry.entityId}</p>{detail.note && <p className="mt-1 text-xs text-[#59665E]">{detail.note}</p>}</div><time className="text-[11px] text-[#64748B]">{entry.createdAt ? new Date(entry.createdAt).toLocaleString('fr-FR') : ''}</time></div>;
              })}</div>}
            </div>
          </section>
        )}

        {activeTab === 'REPORTS' && (
          <section className="space-y-5">
            <header><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#047857]">Pilotage et statistiques</p><h2 className="mt-1 text-xl font-bold text-[#0F172A]">Rapports globaux</h2><p className="mt-1 text-xs text-[#64748B]">Répartition des établissements, des utilisateurs et des demandes à partir des données enregistrées.</p></header>
            {!reportsData ? <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center"><BarChart3 className="mx-auto h-8 w-8 text-[#94A3B8]"/><h3 className="mt-3 text-sm font-bold text-[#0F172A]">Rapports indisponibles</h3><p className="mt-1 text-xs text-[#64748B]">Les données ne sont pas accessibles pour cette identité ou le service n’a pas répondu.</p></div> :
              <div className="grid gap-4 xl:grid-cols-3">
                {[
                  {title:'Établissements par statut',items:reportsData.schoolsByStatus||[],name:'status'},
                  {title:'Utilisateurs par rôle',items:reportsData.usersByRole||[],name:'role'},
                  {title:'Demandes par département',items:reportsData.schoolsByDepartment||[],name:'department'}
                ].map((group:any)=> {
                  const max = Math.max(1,...group.items.map((item:any)=>Number(item.count)||0));
                  const total = group.items.reduce((sum:number,item:any)=>sum+(Number(item.count)||0),0);
                  return <article key={group.title} className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2"><div><h3 className="text-sm font-bold text-[#0F172A]">{group.title}</h3><p className="mt-1 text-[11px] text-[#64748B]">Répartition issue des données réelles</p></div><span className="rounded-md bg-[#F1F5F9] px-2 py-1 text-xs font-bold tabular-nums text-[#047857]">{total.toLocaleString('fr-FR')}</span></div>
                    {group.items.length===0?<p className="mt-5 rounded-lg bg-[#F8FAFC] p-4 text-center text-xs text-[#64748B]">Aucune donnée disponible.</p>:<div className="mt-5 space-y-4">{group.items.map((item:any,index:number)=>{const count=Number(item.count)||0;const width=Math.max(0,Math.min(100,count/max*100));return <div key={String(item[group.name]??index)}><div className="mb-1.5 flex items-center justify-between gap-3 text-xs"><span className="min-w-0 break-words font-medium text-[#334155]">{item[group.name]||'Non précisé'}</span><span className="shrink-0 font-bold tabular-nums text-[#0F172A]">{count.toLocaleString('fr-FR')}</span></div><div className="h-2 overflow-hidden rounded-full bg-[#F1F5F9]"><div className="h-full rounded-full bg-[#0B6B4B]" style={{width:width+'%'}}/></div></div>})}</div>}
                  </article>;
                })}
              </div>}
          </section>
        )}

        {activeTab === 'SETTINGS' && (
          <section className="max-w-3xl space-y-5">
            <header><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#047857]">Configuration centrale</p><h2 className="mt-1 text-xl font-bold text-[#0F172A]">Paramètres globaux</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-[#64748B]">Ces réglages s’appliquent à la plateforme. Toute modification est confirmée par réauthentification et enregistrée dans le journal d’audit.</p></header>
            <div className="space-y-5 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
              <label className="block text-xs font-semibold text-[#334155]">Nom de la plateforme
                <input maxLength={80} value={platformSettings.platformName || ''} onChange={(event) => setPlatformSettings((current: any) => ({ ...current, platformName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm" />
              </label>
              <label className="flex items-start gap-3 rounded-lg border border-[#E2E8F0] p-3 text-xs">
                <input type="checkbox" checked={Boolean(platformSettings.allowPublicSchoolRequests)} onChange={(event) => setPlatformSettings((current: any) => ({ ...current, allowPublicSchoolRequests: event.target.checked }))} />
                <span><strong>Autoriser les demandes publiques d’ouverture d’établissement</strong><span className="mt-1 block text-[#64748B]">Si cette option est désactivée, le formulaire public de demande renvoie un refus et aucune demande n’est enregistrée.</span></span>
              </label>
              <div className="flex justify-end">
                <button type="button" onClick={handleSavePlatformSettings} className="min-h-11 rounded-lg bg-[#047857] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#065F46]">Enregistrer les paramètres</button>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'ACCESS' && (
          <section className="space-y-5">
            <header className="rounded-2xl border border-[#E2E8F0] bg-gradient-to-br from-[#047857] to-[#065F46] p-5 text-white sm:p-6"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Gouvernance des accès</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Permissions plateforme</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">Attribuez les droits strictement nécessaires aux identités d’administration centrale.</p><div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold"><span className="rounded-md bg-white/10 px-2.5 py-1.5">{platformIdentities.length} identité(s) administrateur</span><span className="rounded-md bg-white/10 px-2.5 py-1.5">{platformPermissionOptions.length} permissions configurables</span></div></header>
            {platformIdentities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#64748B]">Aucune autre identité plateforme n’est disponible.</div>
            ) : platformIdentities.map((identity: any) => (
              <div key={identity.id} className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">{identity.fullName || 'Administrateur plateforme'}</h3>
                    <p className="text-xs text-[#64748B]">{identity.email} · MFA {identity.mfaEnabled ? 'activée' : 'non activée'} · {identity.status}</p>
                  </div>
                  <span className="text-[10px] text-[#64748B]">{(permissionDrafts[identity.id] || []).length} autorisation(s)</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {platformPermissionOptions.map(([permission, label]) => (
                    <label key={permission} className="flex min-h-11 items-start gap-2 rounded-lg border border-[#E2E8F0] p-3 text-xs transition hover:bg-[#F8FAFC]">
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
                  <button type="button" onClick={() => handleSavePlatformPermissions(identity)} className="min-h-11 rounded-lg bg-[#047857] px-4 py-2.5 text-sm font-bold text-white">Enregistrer les permissions</button>
                </div>
              </div>
            ))}
          </section>
        )}

        {activeTab === 'SECURITY' && (
          <section className="max-w-4xl space-y-5">
            <header className="rounded-2xl border border-[#E2E8F0] bg-gradient-to-br from-[#047857] to-[#065F46] p-5 text-white sm:p-6"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Protection de la plateforme</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Sécurité et sessions</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">Indicateurs issus des sessions et des identités enregistrées. Ils ne remplacent pas les contrôles d’infrastructure ni un audit indépendant.</p></header>
            {securityData ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">Sessions actives</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">{securityData.activeSessions ?? '—'}</p><p className="mt-1 text-[10px] text-[#64748B]">Sur {securityData.totalSessions ?? '—'} sessions enregistrées</p></div>
                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">Identités plateforme actives</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">{securityData.activePlatformIdentityCount ?? '—'}</p></div>
                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">Adoption MFA</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">{securityData.mfaAdoptionRate === null || securityData.mfaAdoptionRate === undefined ? '—' : `${securityData.mfaAdoptionRate}%`}</p><p className="mt-1 text-[10px] text-[#64748B]">{securityData.mfaAdoptionUsers ?? 0} identité(s) avec MFA activée</p></div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                  <h3 className="text-xs font-bold text-[#0F172A]">Contrôles à vérifier dans l’hébergement</h3>
                  <p className="mt-2 text-xs leading-5 text-[#64748B]">La console peut mesurer les comptes et sessions applicatifs. Elle ne peut pas confirmer seule la configuration TLS du reverse proxy, le pare-feu, les sauvegardes, les protections réseau ni l’exécution d’un audit externe.</p>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3"><span className="text-xs text-[#334155]">Vérification TLS / proxy</span><span className="rounded-md bg-[#FFFBEB] px-2 py-1 text-[10px] font-semibold text-[#92400E]">À vérifier côté hébergeur</span></div>
                </div>
                <p className="text-[10px] text-[#64748B]">Données générées le {securityData.generatedAt ? new Date(securityData.generatedAt).toLocaleString('fr-FR') : '—'}. Ces indicateurs ne remplacent pas un audit de sécurité indépendant.</p>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-white p-8 text-center text-xs text-[#64748B]">Les indicateurs de sécurité ne sont pas disponibles pour cette identité.</div>
            )}
          </section>
        )}

        {activeTab === 'AUDIT' && (
          <section className="space-y-4">
            <header><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#047857]">Traçabilité et conformité</p><h2 className="mt-1 text-xl font-bold text-[#0F172A]">Journal d’audit</h2><p className="mt-1 text-xs text-[#64748B]">Historique des actions de sécurité et d’administration enregistrées par la plateforme.</p><p className="mt-2 text-[11px] font-semibold text-[#047857]">{auditLogs.length} événement(s) chargé(s)</p></header>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3"><label className="block text-xs font-semibold text-[#334155]">Rechercher dans le journal<input type="search" value={auditSearch} onChange={event=>setAuditSearch(event.target.value)} placeholder="Action, acteur, adresse IP ou détail…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm outline-none focus:border-[#047857]" /></label><p className="mt-2 text-[11px] text-[#64748B]">{filteredAuditLogs.length} résultat(s) affiché(s).</p></div>
            <div className="hidden overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white md:block"><table className="w-full min-w-[800px] text-left text-xs"><thead className="bg-[#F1F5F9] text-[10px] uppercase tracking-wide text-[#64748B]"><tr>{['Action','Acteur','Détails','Adresse IP','Date'].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{filteredAuditLogs.map(log=><tr key={log.id} className="border-t border-[#E2E8F0] hover:bg-[#F8FAFC]"><td className="px-3 py-3 font-mono font-bold text-[#047857]">{log.action}</td><td className="px-3 py-3">{log.userEmail||log.userFullName||log.userId||'—'}</td><td className="max-w-[360px] break-words px-3 py-3 text-[#64748B]">{typeof log.details==='object'?JSON.stringify(log.details):log.details||'—'}</td><td className="px-3 py-3 font-mono">{log.ip||'—'}</td><td className="px-3 py-3 text-[#64748B]">{log.createdAt?new Date(log.createdAt).toLocaleString('fr-FR'):'—'}</td></tr>)}{filteredAuditLogs.length===0&&<tr><td colSpan={5} className="p-8 text-center text-xs text-[#64748B]">{auditLogs.length?'Aucun événement correspondant à la recherche.':'Aucun journal d’audit enregistré.'}</td></tr>}</tbody></table></div>
            <div className="space-y-2 md:hidden">{filteredAuditLogs.map(log=><article key={log.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-start justify-between gap-2"><h3 className="break-words font-mono text-xs font-bold text-[#047857]">{log.action}</h3><time className="shrink-0 text-[10px] text-[#64748B]">{log.createdAt?new Date(log.createdAt).toLocaleDateString('fr-FR'):'—'}</time></div><p className="mt-2 break-words text-xs font-semibold text-[#0F172A]">{log.userEmail||log.userFullName||log.userId||'Acteur non renseigné'}</p><p className="mt-2 break-words text-[11px] text-[#64748B]">{typeof log.details==='object'?JSON.stringify(log.details):log.details||'Aucun détail'}</p><div className="mt-3 flex flex-wrap gap-2 text-[10px] text-[#64748B]"><span className="rounded bg-[#F1F5F9] px-2 py-1">IP : {log.ip||'—'}</span><span className="rounded bg-[#F1F5F9] px-2 py-1">{log.createdAt?new Date(log.createdAt).toLocaleString('fr-FR'):'Date indisponible'}</span></div></article>)}{filteredAuditLogs.length===0&&<div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center text-xs text-[#64748B]">{auditLogs.length?'Aucun événement correspondant.':'Aucun journal d’audit enregistré.'}</div>}</div>
          </section>
        )}
      </main>

      {/* Provision New School Modal */}
      {newSchoolModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] max-w-lg w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-[#0F172A]">Provisionner un nouvel établissement</h3>
            <form onSubmit={handleCreateSchool} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">Nom de l'école *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Institution Sainte-Rose"
                    value={newSchoolData.name}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">Code unique *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: ISR"
                    value={newSchoolData.code}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-xs font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">Email officiel *</label>
                  <input
                    type="email"
                    required
                    placeholder="direction@isr.ht"
                    value={newSchoolData.email}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">Téléphone</label>
                  <input
                    type="text"
                    placeholder="+509 ..."
                    value={newSchoolData.phone}
                    onChange={(e) => setNewSchoolData({ ...newSchoolData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#E2E8F0]">
                <h4 className="text-[11px] font-bold uppercase text-[#047857] mb-2">Administrateur initial</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">Nom *</label>
                    <input
                      type="text"
                      required
                      placeholder="Directeur"
                      value={newSchoolData.adminName}
                      onChange={(e) => setNewSchoolData({ ...newSchoolData, adminName: e.target.value })}
                      className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">Email admin *</label>
                    <input
                      type="email"
                      required
                      placeholder="directeur@isr.ht"
                      value={newSchoolData.adminEmail}
                      onChange={(e) => setNewSchoolData({ ...newSchoolData, adminEmail: e.target.value })}
                      className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setNewSchoolModal(false)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#047857] hover:bg-[#10B981] text-white text-xs font-bold rounded-xl cursor-pointer"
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
          <div className="bg-white rounded-2xl border border-[#E2E8F0] max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 flex items-center justify-center font-bold">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">Action sensible</h3>
                <p className="text-xs text-[#64748B]">Réauthentification requise</p>
              </div>
            </div>

            <p className="text-xs text-[#64748B] leading-relaxed">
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-xs focus:border-[#10B981] focus:outline-none"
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
                  className="px-3.5 py-2 border border-[#E2E8F0] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#047857] text-white text-xs font-bold rounded-xl hover:bg-[#10B981] cursor-pointer"
                >
                  Confirmer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
      <nav aria-label="Navigation mobile super administrateur" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2E8F0] bg-[#F8FAFC]/95 px-2 pt-2 backdrop-blur-lg md:hidden" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto grid max-w-xl grid-cols-4 gap-1">
          {[
            { id: 'OVERVIEW', label: 'Accueil', icon: LayoutDashboard },
            { id: 'INSTITUTIONS', label: 'Écoles', icon: GraduationCap },
            { id: 'REQUESTS', label: 'Demandes', icon: Inbox },
          ].map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            return <button key={item.id} type="button" onClick={() => { setActiveTab(item.id as typeof activeTab); setMobileMenuOpen(false); }} aria-current={selected ? 'page' : undefined}
              className={'flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold ' + (selected ? 'bg-[#ECFDF5] text-[#047857]' : 'text-[#64748B]')}>
              <Icon className="h-[19px] w-[19px]" /><span>{item.label}</span>
            </button>;
          })}
          <button type="button" onClick={() => setMobileMenuOpen(true)} className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold text-[#64748B]" aria-label="Ouvrir toutes les rubriques">
            <MoreHorizontal className="h-[19px] w-[19px]" /><span>Menu</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

export default PlatformAdminLayout;
