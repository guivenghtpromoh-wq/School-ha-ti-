import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';

type FeatureField = { name: string; label: string; type?: 'text' | 'date' | 'number' | 'textarea' | 'select'; required?: boolean; options?: Array<{ value: string; label: string }> };
type Feature = { key: string; title: string; description: string; group: string; existingTab?: string; fields?: FeatureField[] };
type RecordItem = { id: string; title: string; description: string; status: string; startDate?: string | null; endDate?: string | null; payload?: Record<string, string | number> };

const groupLabels: Record<string, string> = {
  PEDAGOGY: 'Pédagogie',
  OPERATIONS: 'Opérations',
  COMMUNITY: 'Vie scolaire et communauté',
  PEOPLE: 'Personnel',
};

type Props = { onNavigate?: (tab: string) => void; featureKey?: string };

export const SchoolFeaturesHub: React.FC<Props> = ({ onNavigate, featureKey }) => {
  const [features, setFeatures] = useState<Feature[]>([]);
  const [selected, setSelected] = useState(featureKey || '');
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [payload, setPayload] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [featureSearch, setFeatureSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');

  const activeFeature = useMemo(() => features.find((item) => item.key === selected), [features, selected]);
  const editableFeatures = useMemo(() => features.filter((item) => !item.existingTab), [features]);
  const filteredFeatures = useMemo(() => { const query = featureSearch.trim().toLocaleLowerCase('fr'); return features.filter((item) => (groupFilter === 'ALL' || item.group === groupFilter) && (!query || [item.title, item.description, groupLabels[item.group] || item.group].some((value) => String(value || '').toLocaleLowerCase('fr').includes(query)))); }, [features, featureSearch, groupFilter]);
  const featureGroups = useMemo(() => Array.from(new Set(features.map((item) => item.group))), [features]);

  const loadFeatures = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<Feature[]>('/operations/features');
      setFeatures(data);
      if (featureKey && data.some((item) => item.key === featureKey)) setSelected(featureKey);
      else if (!selected && data.length) setSelected(data.find((item) => !item.existingTab)?.key || data[0].key);
    } catch (err: any) {
      setError(err?.message || 'Impossible de charger les modules.');
    } finally {
      setLoading(false);
    }
  };

  const loadRecords = async (featureKey: string) => {
    if (!featureKey) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<RecordItem[]>(`/operations/features/${encodeURIComponent(featureKey)}/records`);
      setRecords(data);
    } catch (err: any) {
      setError(err?.message || 'Impossible de charger les éléments.');
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadFeatures(); }, []);
  // DashboardLayout keeps this component mounted while switching FEATURE_* tabs.
  // Synchronize the selected module with the new route prop instead of retaining
  // the previous module's form and records.
  useEffect(() => {
    if (featureKey && featureKey !== selected) {
      setSelected(featureKey);
      setRecords([]);
      setError('');
      setEditingId(null);
      setTitle('');
      setDescription('');
      setStartDate('');
      setEndDate('');
      setStatus('ACTIVE');
      setPayload({});
    }
  }, [featureKey, selected]);
  useEffect(() => { if (selected && !activeFeature?.existingTab) loadRecords(selected); }, [selected, activeFeature?.existingTab]);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setStartDate('');
    setEndDate('');
    setStatus('ACTIVE');
    setPayload({});
    setEditingId(null);
  };

  const saveRecord = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !title.trim() || !activeFeature) return;
    setSaving(true);
    setError('');
    try {
      const body = JSON.stringify({ title: title.trim(), description: description.trim(), startDate: startDate || null, endDate: endDate || null, status, payload });
      await apiFetch(
        editingId
          ? `/operations/features/${encodeURIComponent(selected)}/records/${encodeURIComponent(editingId)}`
          : `/operations/features/${encodeURIComponent(selected)}/records`,
        { method: editingId ? 'PATCH' : 'POST', body },
      );
      resetForm();
      await loadRecords(selected);
    } catch (err: any) {
      setError(err?.message || 'Impossible d’enregistrer cet élément.');
    } finally {
      setSaving(false);
    }
  };

  const editRecord = (record: RecordItem) => {
    setEditingId(record.id);
    setTitle(record.title);
    setDescription(record.description || '');
    setStartDate(record.startDate || '');
    setEndDate(record.endDate || '');
    setStatus(record.status || 'ACTIVE');
    const nextPayload: Record<string, string> = {};
    Object.entries(record.payload || {}).forEach(([key, value]) => { nextPayload[key] = String(value); });
    setPayload(nextPayload);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const archiveRecord = async (recordId: string) => {
    if (!selected || !window.confirm('Archiver cet élément ?')) return;
    setError('');
    try {
      await apiFetch(`/operations/features/${encodeURIComponent(selected)}/records/${encodeURIComponent(recordId)}`, { method: 'DELETE' });
      await loadRecords(selected);
    } catch (err: any) {
      setError(err?.message || 'Impossible d’archiver cet élément.');
    }
  };

  if (loading && !features.length) return <div className="p-6 text-sm text-[#69736D]">Chargement des modules scolaires…</div>;

  return (
    <section className="n10-screen space-y-6">
      {!featureKey && <header className="rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:p-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Gestion des services</p>
        <h2 className="mt-1 text-xl font-bold sm:text-2xl">Modules complémentaires</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">Accédez aux services de l’établissement, consultez leurs dossiers et gérez les informations selon vos autorisations.</p>
        <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold"><span className="rounded-md bg-white/10 px-2.5 py-1.5">{features.length} modules disponibles</span><span className="rounded-md bg-white/10 px-2.5 py-1.5">{editableFeatures.length} avec dossiers dédiés</span></div>
      </header>}

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

      {!featureKey && <div className="rounded-xl border border-[#E3EAE5] bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <label className="block text-xs font-semibold text-[#46534B]">Rechercher un module
            <input type="search" value={featureSearch} onChange={event=>setFeatureSearch(event.target.value)} placeholder="Nom du service ou description…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10" />
          </label>
          <label className="block text-xs font-semibold text-[#46534B]">Catégorie
            <select value={groupFilter} onChange={event=>setGroupFilter(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="ALL">Toutes les catégories</option>{featureGroups.map(group=><option key={group} value={group}>{groupLabels[group]||group}</option>)}</select>
          </label>
        </div>
        <p className="mt-3 text-[11px] text-[#69736D]">{filteredFeatures.length} module(s) correspondent à votre recherche.</p>
      </div>}

      {!featureKey && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {filteredFeatures.map((feature) => (
          <button key={feature.key} type="button"
            onClick={() => feature.existingTab ? onNavigate?.(feature.existingTab) : setSelected(feature.key)}
            className={`group min-h-[156px] rounded-xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-[#0B3D2E]/20 ${selected === feature.key ? 'border-[#0B3D2E] bg-[#EFF5F1] ring-1 ring-[#0B3D2E]/10' : 'border-[#E3EAE5] bg-white hover:border-[#9AA9A0]'}`}>
            <span className="text-[10px] font-bold uppercase tracking-wide text-[#68756D]">{groupLabels[feature.group] || feature.group}</span>
            <span className="mt-1 block text-sm font-bold text-[#0A0A0A]">{feature.title}</span>
            <span className="mt-1 block text-xs leading-5 text-[#69736D]">{feature.description}</span>
            <span className="mt-3 flex items-center justify-between border-t border-[#EDF1ED] pt-2 text-[10px] font-semibold text-[#0B3D2E]"><span>{feature.existingTab ? 'Espace déjà disponible' : 'Gestion des dossiers'}</span><span aria-hidden="true">{feature.existingTab ? 'Ouvrir →' : selected===feature.key ? 'Sélectionné' : 'Gérer →'}</span></span>
          </button>
        ))}
      </div>}

      {!featureKey && filteredFeatures.length===0 && <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center"><h3 className="text-sm font-bold text-[#14251C]">Aucun module trouvé</h3><p className="mt-1 text-xs text-[#69736D]">Modifiez votre recherche ou choisissez une autre catégorie.</p></div>}

      {activeFeature && !activeFeature.existingTab && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.85fr)]">
          <div className="rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[#0A0A0A]">{activeFeature.title}</h3>
                <p className="text-xs text-[#69736D]">Dossiers de cet établissement uniquement</p>
              </div>
              <button type="button" onClick={() => loadRecords(selected)} className="rounded-lg border border-[#E8ECEA] px-3 py-2 text-xs font-semibold">Actualiser</button>
            </div>
            {records.filter((record) => record.status !== 'ARCHIVED').length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#D8DED9] p-7 text-center text-sm text-[#69736D]">{loading ? 'Chargement…' : 'Aucun élément enregistré. Aucun dossier fictif n’est préchargé.'}</div>
            ) : (
              <ul className="divide-y divide-[#E8ECEA]">
                {records.filter((record) => record.status !== 'ARCHIVED').map((record) => (
                  <li key={record.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0A0A0A]">{record.title}</p>
                      {record.description && <p className="mt-1 whitespace-pre-wrap text-xs text-[#69736D]">{record.description}</p>}
                      <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] font-semibold uppercase text-[#68756D]">
                        <span>{record.status}</span>
                        {record.startDate && <span>Début : {record.startDate}</span>}
                        {record.endDate && <span>Fin : {record.endDate}</span>}
                      </div>
                      {record.payload && <dl className="mt-2 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">{Object.entries(record.payload).map(([key, value]) => <div key={key} className="min-w-0"><dt className="text-[10px] uppercase text-[#87918A]">{activeFeature.fields?.find((field) => field.name === key)?.label || key}</dt><dd className="break-words text-[#34423A]">{String(value)}</dd></div>)}</dl>}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      <button type="button" onClick={() => editRecord(record)} className="rounded-lg border border-[#E8ECEA] px-2.5 py-1.5 text-xs text-[#46534B]">Modifier</button>
                      <button type="button" onClick={() => archiveRecord(record.id)} className="rounded-lg border border-[#E8D7D7] px-2.5 py-1.5 text-xs text-[#9B2C2C]">Archiver</button>

                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form onSubmit={saveRecord} className="h-fit space-y-3 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5 xl:sticky xl:top-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-[#0A0A0A]">{editingId ? 'Modifier le dossier' : 'Créer un dossier'}</h3>
              {editingId && <button type="button" onClick={resetForm} className="text-xs text-[#69736D] underline">Annuler</button>}
            </div>
            <label className="block text-xs font-semibold text-[#46534B]">Intitulé du dossier
              <input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
            </label>
            <label className="block text-xs font-semibold text-[#46534B]">Notes complémentaires
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={3000} rows={3} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-[#46534B]">Date de début
                <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-2 py-2 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-[#46534B]">Date de fin
                <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-2 py-2 text-xs" />
              </label>
            </div>
            <label className="block text-xs font-semibold text-[#46534B]">État
              <select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm">
                <option value="ACTIVE">Actif</option><option value="PENDING">En attente</option><option value="COMPLETED">Terminé</option><option value="CANCELLED">Annulé</option>
              </select>
            </label>
            <div className="border-t border-[#E8ECEA] pt-3">
              <h4 className="mb-2 text-xs font-bold text-[#0B3D2E]">Informations propres au module</h4>
              <div className="space-y-3">
                {(activeFeature.fields || []).map((field) => (
                  <label key={field.name} className="block text-xs font-semibold text-[#46534B]">{field.label}{field.required === false ? ' (facultatif)' : ' *'}
                    {field.type === 'textarea' ? <textarea required={field.required !== false} maxLength={2000} value={payload[field.name] || ''} onChange={(event) => setPayload((current) => ({ ...current, [field.name]: event.target.value }))} rows={3} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" /> :
                    field.type === 'select' ? <select required={field.required !== false} value={payload[field.name] || ''} onChange={(event) => setPayload((current) => ({ ...current, [field.name]: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm"><option value="">Sélectionner…</option>{(field.options || []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> :
                    <input required={field.required !== false} type={field.type || 'text'} min={field.type === 'number' ? 0 : undefined} max={field.type === 'number' ? 1000000 : undefined} value={payload[field.name] || ''} onChange={(event) => setPayload((current) => ({ ...current, [field.name]: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />}
                  </label>
                ))}
              </div>
            </div>
            <button disabled={saving || !title.trim()} className="w-full rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : editingId ? 'Enregistrer les modifications' : 'Enregistrer le dossier'}</button>
            <p className="text-[11px] leading-4 text-[#69736D]">Ne saisissez pas de données médicales, mots de passe, numéros d’identité ou autres informations très sensibles dans ces dossiers.</p>
          </form>
        </div>
      )}

      {!featureKey && <p className="text-[11px] text-[#69736D]">{editableFeatures.length} modules complémentaires disposent de dossiers dédiés. Les modules déjà couverts réutilisent les écrans et les données existants afin d’éviter les doublons.</p>}
    </section>
  );
};

export default SchoolFeaturesHub;
