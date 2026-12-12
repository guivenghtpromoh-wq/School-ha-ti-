import React, { useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

type ImportKind = 'guardians' | 'personnel';
type ImportResult = { imported: number; guardians?: Array<{ fullName: string; email: string; institutionalId: string; activationCode: string }>; personnel?: Array<{ name: string; matricule: string; role: string; activationCode: string }> };

const parseCsv = (source: string): string[][] => {
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) { if (ch === '\r' && source[i + 1] === '\n') i++; row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
};
const norm = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\\s_-]+/g, '');

export const BulkDirectoryImport: React.FC<{ kind: ImportKind }> = ({ kind }) => {
  const { showToast } = useToast();
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [fileName, setFileName] = useState('');
  const [role, setRole] = useState('PROFESSEUR');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Array<{ name: string; identifier: string; code: string }>>([]);
  const title = kind === 'guardians' ? 'Importer des parents' : 'Importer des professeurs et du personnel';
  const template = kind === 'guardians'
    ? 'nom_complet,email,telephone,lien,matricules_eleves\nJean Pierre,jean@example.com,50900000000,Père,ELV-2026-001|ELV-2026-002'
    : 'matricule,prenom,nom,sexe,email,telephone,fonction,departement,type_contrat,date_debut,specialite\nTCH-2026-001,Marie,Jean,F,marie@example.com,50900000000,Professeur,Sciences,CDI,2026-09-01,Mathématiques';
  const parseFile = async (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) { showToast('Sélectionnez un fichier CSV.', 'error'); return; }
    const matrix = parseCsv(await file.text());
    if (matrix.length < 2) { showToast('Le fichier ne contient aucune ligne de données.', 'error'); return; }
    const headers = matrix[0].map(norm);
    const parsed = matrix.slice(1).map(cells => Object.fromEntries(headers.map((header, index) => [header, cells[index] || ''])));
    setRows(parsed); setFileName(file.name); setResults([]);
  };
  const submit = async () => {
    if (!rows.length || busy || rows.length > 500) return;
    setBusy(true);
    try {
      let result: ImportResult;
      if (kind === 'guardians') {
        const payload = rows.map(row => ({
          fullName: row.nomcomplet || row.fullname || '',
          email: row.email || '',
          phone: row.telephone || row.phone || '',
          relationship: row.lien || row.relationship || 'Parent',
          studentMatricules: (row.matriculeseleves || row.studentmatricules || '').split('|').map(v => v.trim()).filter(Boolean),
        }));
        result = await apiFetch<ImportResult>('/guardians/bulk-import', { method: 'POST', body: JSON.stringify({ rows: payload }) });
        setResults((result.guardians || []).map(item => ({ name: item.fullName, identifier: item.institutionalId, code: item.activationCode })));
      } else {
        const payload = rows.map(row => ({
          matricule: row.matricule || undefined,
          firstName: row.prenom || row.firstname || '',
          lastName: row.nom || row.lastname || '',
          gender: (row.sexe || row.gender || '').toUpperCase(),
          email: row.email || '',
          phone: row.telephone || row.phone || '',
          functionTitle: row.fonction || row.functiontitle || '',
          departmentName: row.departement || row.departmentname || '',
          contractType: (row.typecontrat || row.contracttype || 'CDI').toUpperCase(),
          contractStartDate: row.datedebut || row.contractstartdate || '',
          specialty: row.specialite || row.specialty || '',
        }));
        result = await apiFetch<ImportResult>('/personnel/bulk-import', { method: 'POST', body: JSON.stringify({ role, rows: payload }) });
        setResults((result.personnel || []).map(item => ({ name: item.name, identifier: item.matricule, code: item.activationCode })));
      }
      showToast(result.imported + ' dossiers importés. Les codes sont affichés une seule fois.', 'success');
      setRows([]);
    } catch (error: any) { showToast(error.message || 'Importation impossible.', 'error'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-3 rounded-xl border border-[#D8E1DA] bg-white p-4">
    <div><h3 className="text-sm font-bold text-[#14251C]">{title}</h3><p className="mt-1 text-xs text-[#69736D]">CSV UTF-8 · maximum 500 lignes · validation complète avant création.</p></div>
    {kind === 'personnel' && <label className="block text-xs font-semibold">Espace attribué à ce lot<select value={role} onChange={event => setRole(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm"><option value="PROFESSEUR">Professeur</option><option value="ADMINISTRATION">Administration</option><option value="COMPTABILITE">Comptabilité</option><option value="RH">Ressources humaines</option><option value="SERVICES_SCOLAIRES">Services scolaires</option></select></label>}
    <div className="flex flex-wrap items-center gap-3"><label className="cursor-pointer rounded-lg border border-[#0B3D2E] px-3 py-2 text-xs font-bold text-[#0B3D2E]">Choisir un CSV<input type="file" accept=".csv,text/csv" className="hidden" onChange={event => void parseFile(event.target.files?.[0])} /></label><span className="text-xs text-[#69736D]">{fileName || 'Aucun fichier sélectionné'}</span></div>
    <details className="text-xs text-[#69736D]"><summary className="cursor-pointer font-semibold">Voir le format CSV attendu</summary><p className="mt-2">Parents : nom_complet, email, telephone, lien, matricules_eleves. Séparez les matricules des enfants par |.</p><p className="mt-2">Personnel : matricule, prenom, nom, sexe (M/F), email, telephone, fonction, departement, type_contrat, date_debut, specialite.</p><pre className="mt-2 overflow-x-auto rounded bg-[#F4F7F4] p-2">{template}</pre></details>
    {rows.length > 0 && <div className="space-y-2"><p className="text-xs">{rows.length} ligne(s) prêtes à vérifier.</p><div className="max-h-36 overflow-auto border border-[#E8ECEA] p-2 text-xs">{rows.slice(0, 8).map((row, i) => <div key={i} className="border-b border-[#EDF1ED] py-1">{Object.values(row).slice(0, 5).join(' · ')}</div>)}</div><button type="button" disabled={busy || rows.length > 500} onClick={() => void submit()} className="rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busy ? 'Importation…' : 'Valider et importer ' + rows.length + ' lignes'}</button><button type="button" onClick={() => setRows([])} className="ml-2 text-xs text-[#69736D]">Annuler</button></div>}
    {results.length > 0 && <div className="max-h-64 overflow-auto border border-[#E8ECEA] p-2"><p className="mb-2 text-xs font-bold">Codes d’activation à remettre individuellement</p>{results.map(item => <div key={item.identifier} className="grid grid-cols-3 gap-2 border-b border-[#EDF1ED] py-2 text-xs"><span>{item.name}</span><span className="font-mono">{item.identifier}</span><span className="font-mono font-bold">{item.code}</span></div>)}</div>}
  </section>;
};

export default BulkDirectoryImport;
