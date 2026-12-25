import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Plus, KeyRound, UserX, UserCheck, ShieldCheck, Link2 } from 'lucide-react';
import { BulkDirectoryImport } from './BulkDirectoryImport';

type PersonnelRecord = {
  id: string;
  matricule: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  functionTitle: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  userId?: string | null;
};

type PersonnelForm = {
  matricule: string;
  firstName: string;
  lastName: string;
  gender: 'M' | 'F' | 'N';
  email: string;
  phone: string;
  functionTitle: string;
  departmentName: string;
  contractType: 'CDI' | 'CDD' | 'TEMPORAIRE' | 'VACATAIRE' | 'STAGIAIRE';
};

const PERMISSION_GROUPS = [
  { title: 'Administration scolaire', permissions: [
    ['admissions.read', 'Consulter les dossiers de candidature et d’admission'],
    ['admissions.manage', 'Créer et traiter les admissions'],
    ['students.read', 'Consulter les dossiers des élèves'],
    ['students.manage', 'Créer, modifier et gérer les dossiers des élèves'],
    ['guardians.read', 'Consulter les dossiers des parents et tuteurs'],
    ['guardians.manage', 'Créer et gérer les comptes parents et les liens familiaux'],
    ['documents.read', 'Consulter les documents scolaires de l’établissement'],
    ['documents.manage', 'Téléverser et gérer les documents scolaires'],
    ['personnel.read', 'Consulter les dossiers administratifs du personnel'],
    ['personnel.create', 'Créer les fiches administratives du personnel'],
    ['personnel.update', 'Modifier les fiches administratives du personnel'],
    ['personnel.documents.read', 'Consulter les documents administratifs autorisés'],
    ['personnel.documents.manage', 'Gérer les documents administratifs autorisés'],
  ] },
  { title: 'Services scolaires', permissions: [
    ['library.read', 'Consulter le catalogue et les prêts de la bibliothèque'],
    ['library.manage', 'Gérer le catalogue et les prêts de la bibliothèque'],
    ['transport.read', 'Consulter les véhicules, circuits et affectations'],
    ['transport.manage', 'Gérer le transport scolaire'],
    ['canteen.read', 'Consulter les menus et inscriptions à la cantine'],
    ['canteen.manage', 'Gérer les menus et inscriptions à la cantine'],
    ['inventory.read', 'Consulter les stocks et mouvements'],
    ['inventory.manage', 'Gérer les stocks et mouvements'],
    ['maintenance.read', 'Consulter les demandes de maintenance'],
    ['maintenance.manage', 'Gérer les demandes de maintenance'],
    ['boarding.read', 'Consulter les chambres et affectations de l’internat'],
    ['boarding.manage', 'Gérer les chambres, lits et affectations de l’internat'],
  ] },
  { title: 'Ressources humaines', permissions: [
    ['hr.records.read', 'Consulter les dossiers RH, contrats et congés'],
    ['hr.records.manage', 'Créer et modifier les dossiers RH, contrats et congés'],
  ] },
  { title: 'Paie', permissions: [
    ['hr.payroll.read', 'Consulter les salaires et la paie'],
    ['hr.payroll.manage', 'Créer et modifier les éléments de paie'],
  ] },
  { title: 'Dossiers médicaux', permissions: [
    ['student.health.read', 'Consulter les dossiers médicaux des élèves'],
    ['student.health.manage', 'Créer et modifier les dossiers médicaux'],
  ] },
  { title: 'Discipline et protection des élèves', permissions: [
    ['student.discipline.read', 'Consulter les incidents disciplinaires'],
    ['student.discipline.manage', 'Enregistrer et modifier les incidents'],
  ] },
  { title: 'Fonctions scolaires', permissions: [
    ['academic.grades.manage', 'Gérer les notes'],
    ['academic.attendance.take', 'Effectuer les présences'],
    ['academic.courses.manage', 'Gérer les cours'],
    ['academic.timetables.manage', 'Gérer les emplois du temps'],
    ['academic.report_cards.manage', 'Gérer les bulletins'],
  ] },
  { title: 'Finances', permissions: [
    ['finance.cash.read', 'Consulter la caisse et les soldes'],
    ['finance.cash.manage', 'Gérer la caisse'],
    ['finance.invoices.read', 'Consulter les factures'],
    ['finance.invoices.manage', 'Créer et modifier les factures'],
    ['finance.payments.manage', 'Enregistrer les paiements et reçus'],
    ['finance.accounting.read', 'Consulter le journal comptable'],
  ] },
] as const;

const EMPTY_FORM: PersonnelForm = {
  matricule: '',
  firstName: '',
  lastName: '',
  gender: 'F',
  email: '',
  phone: '',
  functionTitle: '',
  departmentName: '',
  contractType: 'CDI',
};

export const PersonnelManager: React.FC = () => {
  const { showToast } = useToast();
  const [personnel, setPersonnel] = useState<PersonnelRecord[]>([]);
  const [directorPermissions, setDirectorPermissions] = useState<string[]>([]);
  const can = (permission: string) => directorPermissions.includes(permission);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPersonnelId, setEditingPersonnelId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState<PersonnelForm>(EMPTY_FORM);
  const [invitationRole, setInvitationRole] = useState<'PROFESSEUR' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES'>('ADMINISTRATION');
  const [createdInvite, setCreatedInvite] = useState<{ code: string; recipient: string; role: string } | null>(null);
  const [permissionsTarget, setPermissionsTarget] = useState<PersonnelRecord | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [permissionsSaving, setPermissionsSaving] = useState(false);
  const [personnelSearch, setPersonnelSearch] = useState('');
  const [personnelStatusFilter, setPersonnelStatusFilter] = useState('ALL');

  const filteredPersonnel = useMemo(() => { const term=personnelSearch.trim().toLocaleLowerCase('fr'); return personnel.filter((person) => (personnelStatusFilter==='ALL'||person.status===personnelStatusFilter) && (!term || [person.firstName,person.lastName,person.matricule,person.email,person.phone,person.functionTitle].some(value=>String(value||'').toLocaleLowerCase('fr').includes(term)))); }, [personnel, personnelSearch, personnelStatusFilter]);
  const loadPersonnel = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<PersonnelRecord[]>('/personnel');
      setPersonnel(Array.isArray(data) ? data : []);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement du personnel.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = async (person: PersonnelRecord) => {
    try {
      const detail = await apiFetch<{ personnel: any }>('/direction/personnel/' + person.id);
      const record = detail.personnel;
      setEditingPersonnelId(person.id);
      setCreatedInvite(null);
      setFormData({
        matricule: record.matricule || '',
        firstName: record.firstName || '',
        lastName: record.lastName || '',
        gender: record.gender || 'N',
        email: record.email || '',
        phone: record.phone || '',
        functionTitle: record.functionTitle || '',
        departmentName: record.departmentName || '',
        contractType: record.contractType || 'CDI',
      });
      setModalOpen(true);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger cette fiche.', 'error');
    }
  };

  useEffect(() => {
    loadPersonnel();
    apiFetch<{ permissions: string[] }>('/direction/permissions')
      .then((result) => setDirectorPermissions(Array.isArray(result.permissions) ? result.permissions : []))
      .catch(() => setDirectorPermissions([]));
  }, []);

  const handleLinkAccount = async (person: PersonnelRecord) => {
    const email = window.prompt('Adresse email du compte scolaire existant à lier :');
    if (email === null || !email.trim()) return;
    try {
      await apiFetch('/direction/personnel/' + person.id + '/link-account', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      showToast('Compte scolaire lié à la fiche.', 'success');
      await loadPersonnel();
    } catch (err: any) {
      showToast(err.message || 'Impossible de lier ce compte.', 'error');
    }
  };

  const openPermissions = async (person: PersonnelRecord) => {
    setPermissionsTarget(person);
    setPermissionsLoading(true);
    try {
      const current = await apiFetch<Array<{ permission: string }>>('/direction/personnel/' + person.id + '/permissions');
      setSelectedPermissions(Array.isArray(current) ? current.map((item) => item.permission) : []);
    } catch (err: any) {
      setPermissionsTarget(null);
      showToast(err.message || 'Impossible de charger les permissions.', 'error');
    } finally {
      setPermissionsLoading(false);
    }
  };

  const savePermissions = async () => {
    if (!permissionsTarget || permissionsSaving) return;
    setPermissionsSaving(true);
    try {
      await apiFetch('/direction/personnel/' + permissionsTarget.id + '/permissions', {
        method: 'POST',
        body: JSON.stringify({ permissions: selectedPermissions }),
      });
      showToast('Permissions enregistrées.', 'success');
      setPermissionsTarget(null);
    } catch (err: any) {
      showToast(err.message || 'Impossible d’enregistrer les permissions.', 'error');
    } finally {
      setPermissionsSaving(false);
    }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setCreatedInvite(null);
    try {
      if (editingPersonnelId) {
        const updatePayload: Record<string, unknown> = {
          ...formData,
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          departmentName: formData.departmentName.trim(),
        };
        if (!can('hr.records.manage')) delete updatePayload.contractType;
        await apiFetch('/direction/personnel/' + editingPersonnelId, {
          method: 'PUT',
          body: JSON.stringify(updatePayload),
        });
        setModalOpen(false);
        setEditingPersonnelId(null);
        setFormData(EMPTY_FORM);
        showToast('Fiche de personnel mise à jour.', 'success');
        await loadPersonnel();
        return;
      }
      const created = await apiFetch<{ personnelId: string }>('/personnel', {
        method: 'POST',
        body: JSON.stringify({
          ...formData,
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          departmentName: formData.departmentName.trim(),
        }),
      });
      setModalOpen(false);
      setFormData(EMPTY_FORM);
      await loadPersonnel();

      // Account invitations are a separate privilege from creating a personnel
      // profile. Never attempt to issue an invitation without that grant.
      if (can('personnel.invitations.manage')) {
        try {
          const result = await apiFetch<any>('/direction/personnel/' + created.personnelId + '/invitation', {
          method: 'POST',
          body: JSON.stringify({ role: invitationRole }),
        });
        if (result?.invitation?.rawCode) {
          setCreatedInvite({
            code: result.invitation.rawCode,
            recipient: result.invitation.recipient || formData.firstName + ' ' + formData.lastName,
            role: result.invitation.role || 'PROFESSEUR',
          });
          showToast('Fiche créée et invitation de connexion générée.', 'success');
        } else {
          showToast('Fiche créée. Aucun code d’activation n’a été retourné.', 'info');
        }
        } catch (inviteError: any) {
          showToast(
            'Fiche créée. Aucun compte n’a été créé pour cette fonction : ' +
              (inviteError.message || 'profil enseignant non disponible.'),
            'info',
          );
        }
      } else {
        showToast('Fiche créée. La création du compte et l’invitation nécessitent une habilitation distincte.', 'info');
      }
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la fiche.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuspend = async (id: string) => {
    if (!window.confirm('Suspendre cette fiche de personnel ?')) return;
    const reason = window.prompt('Motif de suspension :');
    if (reason === null) return;
    if (!reason.trim()) {
      showToast('Le motif de suspension est requis.', 'error');
      return;
    }
    try {
      await apiFetch('/direction/personnel/' + id + '/suspend', {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      showToast('Membre du personnel suspendu.', 'info');
      await loadPersonnel();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la suspension.', 'error');
    }
  };

  const handleReactivate = async (id: string) => {
    if (!window.confirm('Réactiver cette fiche de personnel ?')) return;
    try {
      await apiFetch('/direction/personnel/' + id + '/reactivate', { method: 'POST' });
      showToast('Membre du personnel réactivé.', 'success');
      await loadPersonnel();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la réactivation.', 'error');
    }
  };

  const handleCopyCode = async () => {
    if (!createdInvite) return;
    try {
      await navigator.clipboard.writeText(createdInvite.code);
      showToast('Code d’activation copié.', 'info');
    } catch {
      showToast('Impossible de copier le code sur cet appareil.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Ressources humaines</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Annuaire du personnel</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/75">Consultez les fiches du personnel de l’établissement. Les actions administratives apparaissent uniquement après attribution d’une habilitation.</p></div>
        {can('personnel.create') && (
          <button
            onClick={() => {
              setCreatedInvite(null);
              setFormData(EMPTY_FORM);
              setModalOpen(true);
            }}
            className="min-h-11 self-start rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#F0F5F1]"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter un membre</span>
          </button>
        )}
      </header>
      {can('hr.records.manage') && <BulkDirectoryImport kind="personnel" />}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">Membres enregistrés</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{personnel.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">Comptes actifs</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0B3D2E]">{personnel.filter(person=>person.status==='ACTIVE'&&person.userId).length}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-[11px] font-semibold text-[#69736D]">Fiches sans compte</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{personnel.filter(person=>person.status==='ACTIVE'&&!person.userId).length}</p></div>
      </div>
      <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#E3EAE5] bg-white p-3 sm:grid-cols-[minmax(0,1fr)_190px_auto]">
        <input type="search" value={personnelSearch} onChange={event=>setPersonnelSearch(event.target.value)} placeholder="Rechercher par nom, matricule, fonction…" className="min-h-11 min-w-0 rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" />
        <select value={personnelStatusFilter} onChange={event=>setPersonnelStatusFilter(event.target.value)} className="min-h-11 rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="ALL">Tous les statuts</option><option value="ACTIVE">Actifs</option><option value="SUSPENDED">Suspendus</option><option value="ARCHIVED">Archivés</option></select>
        <button type="button" onClick={loadPersonnel} disabled={loading} className="min-h-11 rounded-lg border border-[#D8E1DA] px-3 text-xs font-semibold text-[#0B3D2E] disabled:opacity-50">Actualiser</button>
        <p className="text-[11px] text-[#69736D] sm:col-span-3">{filteredPersonnel.length} résultat(s) sur {personnel.length} fiche(s).</p>
      </div>

      {createdInvite && (
        <div className="p-4 rounded-2xl bg-[#18A66A]/10 border border-[#18A66A]/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <KeyRound className="w-5 h-5 text-[#0B3D2E] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#0B3D2E]">Code d’activation — {createdInvite.recipient}</div>
              <div className="text-[10px] text-[#69736D]">Rôle attribué : {createdInvite.role}</div>
              <div className="text-sm font-mono font-black text-[#0A0A0A] tracking-wider break-all">{createdInvite.code}</div>
            </div>
          </div>
          <button onClick={handleCopyCode} className="px-3 py-1.5 rounded-lg bg-white border border-[#E8ECEA] text-xs font-semibold text-[#0B3D2E] cursor-pointer shrink-0">
            Copier
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="p-3.5">Collaborateur</th>
                <th className="p-3.5">Matricule</th>
                <th className="p-3.5">Fonction</th>
                <th className="p-3.5">Contact</th>
                <th className="p-3.5">Statut</th>
                <th className="p-3.5">Compte</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {filteredPersonnel.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-[#69736D]">
                    {loading ? 'Chargement...' : 'Aucun membre ne correspond à la recherche.'}
                  </td>
                </tr>
              ) : (
                filteredPersonnel.map((person) => (
                  <tr key={person.id} className="hover:bg-[#F7F8F7]/50">
                    <td className="p-3.5">
                      <div className="font-bold text-[#0A0A0A]">{person.firstName} {person.lastName}</div>
                      <div className="text-[11px] text-[#69736D]">{person.email || 'Aucun email renseigné'}</div>
                    </td>
                    <td className="p-3.5 font-mono text-[#69736D]">{person.matricule}</td>
                    <td className="p-3.5 text-[#69736D]">{person.functionTitle}</td>
                    <td className="p-3.5 font-mono text-[#69736D]">{person.phone || '—'}</td>
                    <td className="p-3.5">
                      <span className={person.status === 'ACTIVE'
                        ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#18A66A]/15 text-[#0B3D2E]'
                        : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800'}>
                        {person.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-[#69736D]">{person.userId ? 'Compte lié' : 'Aucun compte lié'}</td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      {can('personnel.invitations.manage') && person.status === 'ACTIVE' && !person.userId && (
                        <button onClick={() => handleLinkAccount(person)} className="p-1.5 text-[#0B3D2E] hover:bg-[#18A66A]/10 rounded-lg cursor-pointer" title="Lier un compte scolaire" aria-label="Lier un compte scolaire">
                          <Link2 className="w-4 h-4" />
                        </button>
                      )}
                      {can('personnel.update') && person.status === 'ACTIVE' && (
                        <button type="button" onClick={() => void handleEdit(person)} className="p-1.5 text-[#0B3D2E] hover:bg-[#18A66A]/10 rounded-lg cursor-pointer" title="Modifier la fiche" aria-label="Modifier la fiche">Modifier</button>
                      )}
                      {can('personnel.permissions.read') && can('personnel.permissions.manage') && person.status === 'ACTIVE' && person.userId && (
                        <button onClick={() => openPermissions(person)} className="p-1.5 text-[#0B3D2E] hover:bg-[#18A66A]/10 rounded-lg cursor-pointer" title="Gérer les permissions" aria-label="Gérer les permissions">
                          <ShieldCheck className="w-4 h-4" />
                        </button>
                      )}
                      {can('personnel.archive') && person.status === 'ACTIVE' && (
                        <button onClick={() => handleSuspend(person.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer" title="Suspendre" aria-label="Suspendre">
                          <UserX className="w-4 h-4" />
                        </button>
                      )}
                      {can('personnel.archive') && person.status === 'SUSPENDED' && (
                        <button onClick={() => handleReactivate(person.id)} className="p-1.5 text-[#0B3D2E] hover:bg-[#18A66A]/10 rounded-lg cursor-pointer" title="Réactiver" aria-label="Réactiver">
                          <UserCheck className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="divide-y divide-[#E8ECEA] md:hidden">
        {filteredPersonnel.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#69736D]">{loading ? 'Chargement...' : 'Aucun membre du personnel enregistré.'}</p>
        ) : filteredPersonnel.map((person) => (
          <article key={person.id} className="space-y-3 border-b border-[#E8ECEA] bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-[#14231D]">{person.firstName} {person.lastName}</h3>
                <p className="mt-1 break-all text-xs text-[#69736D]">{person.email || 'Aucun email renseigné'}</p>
              </div>
              <span className={person.status === 'ACTIVE' ? 'shrink-0 rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[10px] font-semibold text-[#087C4B]' : 'shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800'}>{person.status}</span>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div><dt className="text-[#87928C]">Matricule</dt><dd className="mt-1 break-all font-mono text-[#26372E]">{person.matricule}</dd></div>
              <div><dt className="text-[#87928C]">Fonction</dt><dd className="mt-1 text-[#26372E]">{person.functionTitle}</dd></div>
              <div><dt className="text-[#87928C]">Téléphone</dt><dd className="mt-1 break-all text-[#26372E]">{person.phone || '—'}</dd></div>
              <div><dt className="text-[#87928C]">Accès</dt><dd className="mt-1 text-[#26372E]">{person.userId ? 'Compte lié' : 'Aucun compte lié'}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2 border-t border-[#EDF0ED] pt-3">
              {can('personnel.invitations.manage') && person.status === 'ACTIVE' && !person.userId && <button type="button" onClick={() => handleLinkAccount(person)} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#D8E5DC] px-3 text-xs font-semibold text-[#0B3D2E]"><Link2 className="h-4 w-4" />Lier un compte</button>}
              {can('personnel.update') && person.status === 'ACTIVE' && <button type="button" onClick={() => void handleEdit(person)} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#D8E5DC] px-3 text-xs font-semibold text-[#0B3D2E]">Modifier</button>}
              {can('personnel.permissions.read') && can('personnel.permissions.manage') && person.status === 'ACTIVE' && person.userId && <button type="button" onClick={() => openPermissions(person)} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#D8E5DC] px-3 text-xs font-semibold text-[#0B3D2E]"><ShieldCheck className="h-4 w-4" />Permissions</button>}
              {can('personnel.archive') && person.status === 'ACTIVE' && <button type="button" onClick={() => handleSuspend(person.id)} className="flex min-h-11 items-center gap-2 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700"><UserX className="h-4 w-4" />Suspendre</button>}
              {can('personnel.archive') && person.status === 'SUSPENDED' && <button type="button" onClick={() => handleReactivate(person.id)} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#D8E5DC] px-3 text-xs font-semibold text-[#0B3D2E]"><UserCheck className="h-4 w-4" />Réactiver</button>}
            </div>
          </article>
        ))}
      </div>

      {permissionsTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-2xl w-full p-4 sm:p-5 shadow-xl space-y-4 max-h-[min(90dvh,900px)] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div>
              <h3 className="text-base font-bold text-[#0A0A0A]">Permissions de {permissionsTarget.firstName} {permissionsTarget.lastName}</h3>
              <p className="text-xs text-[#69736D]">Attribuez uniquement les accès nécessaires à la fonction de cette personne. Les droits de paie, de santé et de discipline sont séparés.</p>
            </div>
            {permissionsLoading ? (
              <p className="text-sm text-[#69736D]">Chargement des permissions...</p>
            ) : (
              <div className="space-y-4">
                {PERMISSION_GROUPS.map((group) => (
                  <section key={group.title} className="border border-[#E8ECEA] rounded-xl p-3">
                    <h4 className="text-xs font-bold text-[#0A0A0A] mb-2">{group.title}</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {group.permissions.map(([permission, label]) => (
                        <label key={permission} className="flex items-start gap-2 text-xs text-[#333E48]">
                          <input
                            type="checkbox"
                            checked={selectedPermissions.includes(permission)}
                            onChange={(event) => setSelectedPermissions((current) =>
                              event.target.checked
                                ? [...current, permission]
                                : current.filter((value) => value !== permission)
                            )}
                            className="mt-0.5"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-[#E8ECEA] pt-3">
              <button type="button" onClick={() => setPermissionsTarget(null)} className="px-4 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold">Annuler</button>
              <button type="button" onClick={savePermissions} disabled={permissionsLoading || permissionsSaving} className="px-5 py-2 bg-[#0B3D2E] disabled:opacity-50 text-white text-xs font-bold rounded-xl">
                {permissionsSaving ? 'Enregistrement...' : 'Enregistrer les droits'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-xl w-full p-4 sm:p-6 shadow-xl space-y-4 max-h-[min(90dvh,900px)] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
            <h3 className="text-base font-bold text-[#0A0A0A]">{editingPersonnelId ? 'Modifier une fiche de personnel' : 'Créer une fiche de personnel'}</h3>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Matricule *</label>
                  <input required maxLength={80} value={formData.matricule} onChange={(e) => setFormData({ ...formData, matricule: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Fonction *</label>
                  <input required maxLength={120} value={formData.functionTitle} onChange={(e) => setFormData({ ...formData, functionTitle: e.target.value })} placeholder="Professeur de mathématiques" className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                {!editingPersonnelId && can('personnel.invitations.manage') && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Espace de connexion *</label>
                    <select value={invitationRole} onChange={(e) => setInvitationRole(e.target.value as typeof invitationRole)} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs">
                      <option value="ADMINISTRATION">Administration scolaire</option>
                      <option value="COMPTABILITE">Comptabilité / Finances</option>
                      <option value="RH">Ressources humaines</option>
                      <option value="SERVICES_SCOLAIRES">Services scolaires</option>
                      <option value="PROFESSEUR">Professeur</option>
                    </select>
                    <p className="mt-1 text-[10px] text-[#69736D]">Les droits d’accès seront définis séparément par la Direction.</p>
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Prénom *</label>
                  <input required maxLength={100} value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom *</label>
                  <input required maxLength={100} value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Genre *</label>
                  <select value={formData.gender} onChange={(e) => setFormData({ ...formData, gender: e.target.value as 'M' | 'F' | 'N' })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs">
                    <option value="F">F</option>
                    <option value="M">M</option>
                    <option value="N">Non renseigné</option>
                  </select>
                </div>
                {(!editingPersonnelId || can('hr.records.manage')) && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Type de contrat *</label>
                    <select value={formData.contractType} onChange={(e) => setFormData({ ...formData, contractType: e.target.value as PersonnelForm['contractType'] })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs">
                      <option value="CDI">CDI</option>
                      <option value="CDD">CDD</option>
                      <option value="TEMPORAIRE">Temporaire</option>
                      <option value="VACATAIRE">Vacataire</option>
                      <option value="STAGIAIRE">Stagiaire</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email</label>
                  <input type="email" maxLength={254} value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Téléphone</label>
                  <input type="tel" maxLength={40} value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Département</label>
                  <input maxLength={120} value={formData.departmentName} onChange={(e) => setFormData({ ...formData, departmentName: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
              </div>
              <p className="text-[11px] text-[#69736D]">
                Un code d’activation enseignant sera généré uniquement si cette fiche possède un profil enseignant. Aucun compte de Direction ne sera attribué aux autres fonctions.
              </p>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8ECEA]">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold cursor-pointer">Annuler</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer">
                  {submitting ? 'Enregistrement...' : editingPersonnelId ? 'Enregistrer les modifications' : 'Créer la fiche'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PersonnelManager;
