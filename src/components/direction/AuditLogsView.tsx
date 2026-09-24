import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/client.ts';
import { ShieldCheck, Search } from 'lucide-react';

export const AuditLogsView: React.FC = () => {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const fetchLogs = async () => {
    try {
      setLoading(true);
      const data = await apiRequest<any[]>('/audit-logs');
      setLogs(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const filtered = logs.filter(
    (l) =>
      l.action?.toLowerCase().includes(search.toLowerCase()) ||
      l.actorName?.toLowerCase().includes(search.toLowerCase()) ||
      l.entity?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8ECEA] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[#0A0A0A] uppercase tracking-wider flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#18A66A]" /> Journal d'Audit Institutionnel
          </h2>
          <p className="text-xs text-[#69736D]">
            Traçabilité intégrale et inaltérable de toutes les opérations sensibles du système.
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-[#69736D]" />
          <input
            type="text"
            placeholder="Filtrer par action ou utilisateur..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 pr-3 py-1 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#69736D]">Chargement du journal d'audit...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#69736D]">Aucun événement d'audit répertorié.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8F7] text-[#69736D] border-b border-[#E8ECEA]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Date & Heure</th>
                  <th className="py-2.5 px-4 font-semibold">Auteur</th>
                  <th className="py-2.5 px-4 font-semibold">Action</th>
                  <th className="py-2.5 px-4 font-semibold">Entité</th>
                  <th className="py-2.5 px-4 font-semibold">Détails / Modifications</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8ECEA]">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-[#F7F8F7]/50 font-mono text-[11px]">
                    <td className="py-2.5 px-4 text-[#69736D] whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString('fr-FR')}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#0A0A0A]">
                      {l.actorName || l.actorId?.slice(0, 8)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-bold text-[#0B3D2E] px-1.5 py-0.5 rounded bg-[#18A66A]/10">
                        {l.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-[#69736D]">{l.entity}</td>
                    <td className="py-2.5 px-4 text-[#69736D] max-w-md truncate">
                      {JSON.stringify(l.changes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
