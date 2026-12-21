import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { RefreshCw, Search, ShieldCheck, Activity, Clock3, ListFilter } from 'lucide-react';

export const AuditLogsView: React.FC = () => {
  const { showToast } = useToast();
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any[]>('/audit-logs');
      setLogs(data || []);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des journaux.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filteredLogs = logs.filter(
    (l) =>
      l.action?.toLowerCase().includes(search.toLowerCase()) ||
      l.actorEmail?.toLowerCase().includes(search.toLowerCase()) ||
      l.ipAddress?.includes(search)
  );

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-[#102E25] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/60">Sécurité et conformité</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Journal des activités</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/70">Consultez les événements enregistrés et recherchez une action, un compte ou une adresse IP.</p></div>
        <button onClick={loadLogs} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg border border-white/25 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`} />Actualiser</button>
      </header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]"><Activity className="h-4 w-4 text-[#047857]" />Événements chargés</div><p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">{logs.length}</p></div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]"><ListFilter className="h-4 w-4 text-[#047857]" />Résultats affichés</div><p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">{filteredLogs.length}</p></div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]"><ShieldCheck className="h-4 w-4 text-[#047857]" />Journal de traçabilité</div><p className="mt-2 text-sm font-bold text-[#065F46]">Consultation seule</p></div>
      </div>
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
        <label className="block text-xs font-semibold text-[#334155]">Rechercher dans les événements</label>
        <div className="relative mt-1.5"><Search className="absolute left-3 top-3 h-4 w-4 text-[#64748B]" /><input type="search" placeholder="Action, utilisateur ou adresse IP…" value={search} onChange={(e)=>setSearch(e.target.value)} className="min-h-11 w-full rounded-lg border border-[#E2E8F0] bg-white pl-10 pr-3 text-sm outline-none focus:border-[#047857] focus:ring-2 focus:ring-[#047857]/10" /></div>
      </div>
      {loading ? <div className="rounded-xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">Chargement du journal…</div> : filteredLogs.length===0 ? <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-5 py-12 text-center"><ShieldCheck className="mx-auto h-9 w-9 text-[#94A3B8]" /><h3 className="mt-3 text-sm font-bold text-[#0F172A]">Aucun événement trouvé</h3><p className="mt-1 text-xs text-[#64748B]">{search?'Essayez un autre terme de recherche.':'Les événements apparaîtront ici lorsqu’ils seront disponibles.'}</p></div> : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-white md:block"><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-[#F1F5F9] text-[11px] uppercase tracking-wide text-[#64748B]"><tr><th className="px-4 py-3">Action</th><th className="px-4 py-3">Utilisateur</th><th className="px-4 py-3">Détails</th><th className="px-4 py-3">Adresse IP</th><th className="px-4 py-3">Date et heure</th></tr></thead><tbody className="divide-y divide-[#F1F5F9]">{filteredLogs.map(log=><tr key={log.id} className="align-top hover:bg-[#F8FAFC]"><td className="px-4 py-3 font-semibold text-[#047857]">{log.action}</td><td className="px-4 py-3 text-[#334155]">{log.actorEmail||log.actorId||'—'}</td><td className="max-w-sm break-words px-4 py-3 text-xs text-[#64748B]">{typeof log.details==='object'?JSON.stringify(log.details):log.details||'—'}</td><td className="px-4 py-3 font-mono text-xs text-[#64748B]">{log.ipAddress||'—'}</td><td className="whitespace-nowrap px-4 py-3 text-xs text-[#64748B]">{log.createdAt?new Date(log.createdAt).toLocaleString('fr-FR'):'—'}</td></tr>)}</tbody></table></div></div>
          <div className="space-y-3 md:hidden">{filteredLogs.map(log=><article key={log.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-[#64748B]">Événement</p><h3 className="mt-1 break-words text-sm font-bold text-[#047857]">{log.action}</h3></div><Clock3 className="h-4 w-4 shrink-0 text-[#64748B]" /></div><p className="mt-2 break-all text-xs text-[#334155]">{log.actorEmail||log.actorId||'Utilisateur non renseigné'}</p>{log.details&&<p className="mt-2 break-words rounded-lg bg-[#F8FAFC] p-3 text-xs leading-5 text-[#64748B]">{typeof log.details==='object'?JSON.stringify(log.details):log.details}</p>}<div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[#F1F5F9] pt-3 text-[10px] text-[#64748B]"><span className="font-mono">IP : {log.ipAddress||'—'}</span><span>{log.createdAt?new Date(log.createdAt).toLocaleString('fr-FR'):'Date inconnue'}</span></div></article>)}</div>
        </>
      )}
    </section>
  );
};

export default AuditLogsView;
