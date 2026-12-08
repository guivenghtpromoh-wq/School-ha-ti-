import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';

type Feature = { key: string; title: string; description: string; group: string };
type RecordItem = { id: string; title: string; description: string; status: string; startDate?: string | null; endDate?: string | null; payload?: Record<string, unknown> };

const groupLabels: Record<string, string> = {
  PEDAGOGY: 'Pédagogie',
  OPERATIONS: 'Opérations',
  COMMUNITY: 'Vie scolaire et communauté',
  PEOPLE: 'Personnel',
};

export const SchoolFeaturesHub: React.FC = () => {
  const [features, setFeatures] = useState<Feature[]>([]);
  const [selected, setSelected] = useState('');
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const activeFeature = useMemo(() => features.find((item) => item.key === selected), [features, selected]);

  const loadFeatures = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<Feature[]>('/operations/features');
      setFeatures(data);
      if (!selected && data.length) setSelected(data[0].key);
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
  useEffect(() => { if (selected) loadRecords(selected); }, [selected]);

  const createRecord = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !title.trim()) return;
    setSaving(true);
    setError('');
    try {
      await apiFetch(`/operations/features/${encodeURIComponent(selected)}/records`, {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), description: description.trim(), startDate: startDate || null, endDate: endDate || null }),
      });
      setTitle('');
      setDescription('');
      setStartDate('');
      setEndDate('');
      await loadRecords(selected);
    } catch (err: any) {
      setError(err?.message || 'Impossible d’enregistrer cet élément.');
    } finally {
      setSaving(false);
    }
  };

  const archiveRecord = async (recordId: string) => {
    if (!selected) return;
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
    <section className="space-y-5">
      <header>
        <h2 className="text-lg font-bold text-[#0A0A0A]">15 nouveaux modules scolaires</h2>
        <p className="mt-1 text-sm text-[#69736D]">Espace de gestion des activités et dossiers complémentaires de l’établissement.</p>
      </header>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {features.map((feature) => (
          <button key={feature.key} type="button" onClick={() => setSelected(feature.key)}
            className={`rounded-xl border p-4 text-left transition ${selected === feature.key ? 'border-[#0B3D2E] bg-[#EFF5F1]' : 'border-[#E8ECEA] bg-white hover:border-[#9AA9A0]'}`}>
            <span className="text-[10px] font-bold uppercase tracking-wide text-[#68756D]">{groupLabels[feature.group] || feature.group}</span>
            <span className="mt-1 block text-sm font-bold text-[#0A0A0A]">{feature.title}</span>
            <span className="mt-1 block text-xs leading-5 text-[#69736D]">{feature.description}</span>
          </button>
        ))}
      </div>

      {activeFeature && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
          <div className="rounded-xl border border-[#E8ECEA] bg-white p-4">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[#0A0A0A]">{activeFeature.title}</h3>
                <p className="text-xs text-[#69736D]">Dossiers enregistrés dans cet établissement</p>
              </div>
              <button type="button" onClick={() => loadRecords(selected)} className="rounded-lg border border-[#E8ECEA] px-3 py-2 text-xs font-semibold">Actualiser</button>
            </div>
            {records.filter((record) => record.status !== 'ARCHIVED').length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#D8DED9] p-7 text-center text-sm text-[#69736D]">Aucun élément enregistré. Commencez par créer le premier dossier.</div>
            ) : (
              <ul className="divide-y divide-[#E8ECEA]">
                {records.filter((record) => record.status !== 'ARCHIVED').map((record) => (
                  <li key={record.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0A0A0A]">{record.title}</p>
                      {record.description && <p className="mt-1 whitespace-pre-wrap text-xs text-[#69736D]">{record.description}</p>}
                      <p className="mt-1 text-[10px] font-semibold uppercase text-[#68756D]">{record.status}{record.startDate ? ` · ${record.startDate}` : ''}{record.endDate ? ` → ${record.endDate}` : ''}</p>
                    </div>
                    <button type="button" onClick={() => archiveRecord(record.id)} className="shrink-0 rounded-lg border border-[#E8ECEA] px-2.5 py-1.5 text-xs text-[#69736D] hover:border-red-200 hover:text-red-700">Archiver</button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form onSubmit={createRecord} className="h-fit space-y-3 rounded-xl border border-[#E8ECEA] bg-white p-4">
            <h3 className="font-bold text-[#0A0A0A]">Ajouter un dossier</h3>
            <label className="block text-xs font-semibold text-[#46534B]">Titre
              <input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
            </label>
            <label className="block text-xs font-semibold text-[#46534B]">Description
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={3000} rows={4} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-[#46534B]">Date de début
                <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-2 py-2 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-[#46534B]">Date de fin
                <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-2 py-2 text-xs" />
              </label>
            </div>
            <button disabled={saving || !title.trim()} className="w-full rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
            <p className="text-[11px] leading-4 text-[#69736D]">Ne saisissez pas de données médicales, mots de passe ou informations très sensibles dans les champs descriptifs.</p>
          </form>
        </div>
      )}
    </section>
  );
};

export default SchoolFeaturesHub;
