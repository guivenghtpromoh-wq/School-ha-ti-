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
      <header className="flex flex-col gap-4 rounded-2xl border border-[#E3EAE5] bg-[#102E25] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/60">Sécurité et conformité</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Journal des activités</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/70">Consultez les événements enregistrés et recherchez une action, un compte ou une adresse IP.</p></div>
        <button onClick={loadLogs} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg border border-white/25 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`} />Actualiser</button>
      </header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#69766F]"><Activity className="h-4 w-4 text-[#087C4B]" />Événements chargés</div><p className="mt-2 text-2xl font-bold tabular-nums text-[#17251D]">{logs.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#69766F]"><ListFilter className="h-4 w-4 text-[#087C4B]" />Résultats affichés</div><p className="mt-2 text-2xl font-bold tabular-nums text-[#17251D]">{filteredLogs.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#69766F]"><ShieldCheck className="h-4 w-4 text-[#087C4B]" />Journal de traçabilité</div><p className="mt-2 text-sm font-bold text-[#0B3D2E]">Consultation seule</p></div>
      </div>
      <div className="rounded-xl border border-[#E3EAE5] bg-white p-4">
        <label className="block text-xs font-semibold text-[#34443A]">Rechercher dans les événements</label>
        <div className="relative mt-1.5"><Search className="absolute left-3 top-3 h-4 w-4 text-[#69766F]" /><input type="search" placeholder="Action, utilisateur ou adresse IP…" value={search} onChange={(e)=>setSearch(e.target.value)} className="min-h-11 w-full rounded-lg border border-[#E3EAE5] bg-white pl-10 pr-3 text-sm outline-none focus:border-[#087C4B] focus:ring-2 focus:ring-[#087C4B]/10" /></div>
      </div>
      {loading ? <div className="rounded-xl border border-[#E3EAE5] bg-white p-10 text-center text-sm text-[#69766F]">Chargement du journal…</div> : filteredLogs.length===0 ? <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center"><ShieldCheck className="mx-auto h-9 w-9 text-[#9BA59F]" /><h3 className="mt-3 text-sm font-bold text-[#17251D]">Aucun événement trouvé</h3><p className="mt-1 text-xs text-[#69766F]">{search?'Essayez un autre terme de recherche.':'Les événements apparaîtront ici lorsqu’ils seront disponibles.'}</p></div> : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-[#E3EAE5] bg-white md:block"><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-[#F1F6F2] text-[11px] uppercase tracking-wide text-[#69766F]"><tr><th className="px-4 py-3">Action</th><th className="px-4 py-3">Utilisateur</th><th className="px-4 py-3">Détails</th><th className="px-4 py-3">Adresse IP</th><th className="px-4 py-3">Date et heure</th></tr></thead><tbody className="divide-y divide-[#F1F6F2]">{filteredLogs.map(log=><tr key={log.id} className="align-top hover:bg-[#F7F9F7]"><td className="px-4 py-3 font-semibold text-[#087C4B]">{log.action}</td><td className="px-4 py-3 text-[#34443A]">{log.actorEmail||log.actorId||'—'}</td><td className="max-w-sm break-words px-4 py-3 text-xs text-[#69766F]">{typeof log.details==='object'?JSON.stringify(log.details):log.details||'—'}</td><td className="px-4 py-3 font-mono text-xs text-[#69766F]">{log.ipAddress||'—'}</td><td className="whitespace-nowrap px-4 py-3 text-xs text-[#69766F]">{log.createdAt?new Date(log.createdAt).toLocaleString('fr-FR'):'—'}</td></tr>)}</tbody></table></div></div>
          <div className="space-y-3 md:hidden">{filteredLogs.map(log=><article key={log.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-[#69766F]">Événement</p><h3 className="mt-1 break-words text-sm font-bold text-[#087C4B]">{log.action}</h3></div><Clock3 className="h-4 w-4 shrink-0 text-[#69766F]" /></div><p className="mt-2 break-all text-xs text-[#34443A]">{log.actorEmail||log.actorId||'Utilisateur non renseigné'}</p>{log.details&&<p className="mt-2 break-words rounded-lg bg-[#F7F9F7] p-3 text-xs leading-5 text-[#69766F]">{typeof log.details==='object'?JSON.stringify(log.details):log.details}</p>}<div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[#F1F6F2] pt-3 text-[10px] text-[#69766F]"><span className="font-mono">IP : {log.ipAddress||'—'}</span><span>{log.createdAt?new Date(log.createdAt).toLocaleString('fr-FR'):'Date inconnue'}</span></div></article>)}</div>
        </>
      )}
    </section>
  );
};

export default AuditLogsView;
