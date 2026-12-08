import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { ShieldAlert, RefreshCw, Search } from 'lucide-react';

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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Journal d'audit immuable</h2>
          <p className="text-xs text-[#69736D]">Traçabilité légale et sécuritaire de l'établissement</p>
        </div>
        <button
          onClick={loadLogs}
          disabled={loading}
          className="p-2 border border-[#E8ECEA] bg-white rounded-xl hover:bg-[#F7F8F7] text-[#69736D] cursor-pointer self-start"
          title="Actualiser"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#18A66A]' : ''}`} />
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[#69736D] absolute left-3.5 top-3" />
        <input
          type="text"
          placeholder="Rechercher par action, utilisateur ou adresse IP..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-10 pr-3.5 py-2.5 bg-white rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
        />
      </div>

      <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold font-sans">
              <tr>
                <th className="p-3.5">Action</th>
                <th className="p-3.5">Utilisateur</th>
                <th className="p-3.5">Détails</th>
                <th className="p-3.5">Adresse IP</th>
                <th className="p-3.5">Horodatage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#69736D] font-sans">
                    {loading ? 'Chargement...' : 'Aucune entrée d’audit trouvée.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F7F8F7]/50 text-[11px]">
                    <td className="p-3.5 font-bold text-[#0B3D2E]">{log.action}</td>
                    <td className="p-3.5 text-[#0A0A0A]">{log.actorEmail || log.actorId}</td>
                    <td className="p-3.5 text-[#69736D]">
                      {typeof log.details === 'object' ? JSON.stringify(log.details) : log.details}
                    </td>
                    <td className="p-3.5 text-[#69736D]">{log.ipAddress || '—'}</td>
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
  );
};

export default AuditLogsView;
