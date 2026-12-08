import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Users, Phone, Mail, UserCheck } from 'lucide-react';

export const GuardiansList: React.FC = () => {
  const { showToast } = useToast();
  const [guardians, setGuardians] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const data = await apiFetch<any[]>('/guardians');
        setGuardians(data || []);
      } catch (err: any) {
        showToast(err.message || 'Erreur lors du chargement des parents.', 'error');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-bold text-[#0A0A0A]">Parents & Tuteurs Légaux</h2>
        <p className="text-xs text-[#69736D]">Contacts responsables des élèves scolarisés</p>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="p-3.5">Parent / Tuteur</th>
                <th className="p-3.5">Élève associé</th>
                <th className="p-3.5">Téléphone</th>
                <th className="p-3.5">Email</th>
                <th className="p-3.5">Lien de parenté</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {guardians.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#69736D]">
                    {loading ? 'Chargement...' : 'Aucun tuteur enregistré.'}
                  </td>
                </tr>
              ) : (
                guardians.map((g) => (
                  <tr key={g.id} className="hover:bg-[#F7F8F7]/50">
                    <td className="p-3.5 font-bold text-[#0A0A0A]">{g.name || g.user?.name || 'Parent'}</td>
                    <td className="p-3.5 text-[#0B3D2E] font-semibold">{g.studentName || '—'}</td>
                    <td className="p-3.5 font-mono text-[#69736D]">{g.phone || g.telephone || '—'}</td>
                    <td className="p-3.5 text-[#69736D]">{g.email || g.user?.email || '—'}</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#18A66A]/15 text-[#0B3D2E]">
                        {g.relationship || 'Tuteur'}
                      </span>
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

export default GuardiansList;
