import React, { useMemo, useState } from 'react';

type Role = 'DIRECTION' | 'PROFESSEUR' | 'ELEVE' | 'PARENT';
type Student = { id: number; name: string; className: string; present: boolean; feePaid: boolean };
const initialStudents: Student[] = [
  { id: 1, name: 'Élève Démonstration 01', className: '7e Année fondamentale', present: true, feePaid: false },
  { id: 2, name: 'Élève Démonstration 02', className: '8e Année fondamentale', present: false, feePaid: true },
  { id: 3, name: 'Élève Démonstration 03', className: '9e Année fondamentale', present: true, feePaid: true },
];

const roleNames: Record<Role, string> = {
  DIRECTION: 'Direction', PROFESSEUR: 'Professeur', ELEVE: 'Élève', PARENT: 'Parent',
};
const roleSections: Record<Role, string[]> = {
  DIRECTION: ['Vue générale', 'Élèves', 'Présences', 'Finances', 'Personnel', 'Rapports'],
  PROFESSEUR: ['Mes classes', 'Élèves', 'Présences', 'Notes', 'Devoirs'],
  ELEVE: ['Mon espace', 'Emploi du temps', 'Notes', 'Devoirs', 'Absences'],
  PARENT: ['Espace parent', 'Mes enfants', 'Présences', 'Résultats', 'Paiements'],
};

export default function DemoSandbox() {
  const [role, setRole] = useState<Role>('DIRECTION');
  const [section, setSection] = useState('Vue générale');
  const [students, setStudents] = useState(initialStudents);
  const [newName, setNewName] = useState('');
  const [newClass, setNewClass] = useState('7e Année fondamentale');
  const [notice, setNotice] = useState('Toutes les actions sont simulées et restent dans cette session.');
  const presentCount = useMemo(() => students.filter(s => s.present).length, [students]);
  const sections = roleSections[role];

  function changeRole(next: Role) {
    setRole(next);
    setSection(roleSections[next][0]);
    setNotice('Espace de démonstration : aucun compte réel n’est utilisé.');
  }
  function addStudent(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setStudents(prev => [...prev, { id: Math.max(0, ...prev.map(s => s.id)) + 1, name, className: newClass, present: false, feePaid: false }]);
    setNewName('');
    setNotice('Élève de démonstration ajouté. Aucune donnée n’a été envoyée au serveur.');
  }

  return <div className="min-h-screen bg-slate-50 text-slate-900">
    <div className="bg-amber-400 px-4 py-2 text-center text-xs font-extrabold tracking-wide text-slate-950">MODE DÉMONSTRATION · DONNÉES FICTIVES · AUCUN COMPTE RÉEL</div>
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div><div className="text-xl font-black tracking-tight">SCHOOL <span className="text-emerald-800">HAÏTI</span></div><div className="text-xs text-slate-500">Environnement de découverte</div></div>
        <div className="flex items-center gap-2"><label htmlFor="demo-role" className="text-xs font-semibold text-slate-600">Explorer comme</label><select id="demo-role" value={role} onChange={e => changeRole(e.target.value as Role)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold">{Object.entries(roleNames).map(([key,value]) => <option key={key} value={key}>{value}</option>)}</select></div>
      </div>
    </header>
    <div className="mx-auto grid max-w-7xl gap-5 px-4 py-6 md:grid-cols-[220px_1fr]">
      <aside className="rounded-2xl border border-slate-200 bg-white p-3">
        <div className="px-3 py-3"><div className="text-xs font-bold uppercase tracking-wider text-slate-400">Navigation</div><div className="mt-1 font-bold">{roleNames[role]}</div></div>
        <nav className="space-y-1">{sections.map(item => <button key={item} onClick={() => setSection(item)} className={`w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${section === item ? 'bg-emerald-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{item}</button>)}</nav>
        <div className="mt-6 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">Bac à sable : les changements disparaissent lorsque tu quittes ou actualises cette page.</div>
      </aside>
      <main className="min-w-0 space-y-5">
        <div><div className="text-sm text-slate-500">Démonstration / {roleNames[role]}</div><h1 className="mt-1 text-2xl font-black">{section}</h1><p className="mt-1 text-sm text-slate-500">Interface interactive avec données d’exemple clairement identifiées.</p></div>
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</div>
        {role === 'DIRECTION' || role === 'PROFESSEUR' ? <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[['Élèves inscrits', students.length.toString()],['Présents aujourd’hui', presentCount.toString()],['Absents aujourd’hui',(students.length-presentCount).toString()],['Classes suivies','3']].map(([label,value]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="text-sm text-slate-500">{label}</div><div className="mt-2 text-3xl font-black">{value}</div><div className="mt-1 text-xs text-slate-400">Chiffre fictif de démonstration</div></div>)}
          </div>
          {(section === 'Élèves' || section === 'Vue générale' || section === 'Mes classes' || section === 'Présences') && <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Liste des élèves de démonstration</h2><span className="text-xs text-slate-500">{students.length} entrées fictives</span></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="border-b border-slate-200 text-xs uppercase text-slate-500"><tr><th className="py-3">Nom</th><th>Classe</th><th>Présence</th><th>Action</th></tr></thead><tbody>{students.map(s => <tr key={s.id} className="border-b border-slate-100"><td className="py-3 font-semibold">{s.name}</td><td>{s.className}</td><td><span className={`rounded-full px-2 py-1 text-xs font-bold ${s.present?'bg-emerald-100 text-emerald-800':'bg-rose-100 text-rose-800'}`}>{s.present?'Présent':'Absent'}</span></td><td><button onClick={() => {setStudents(prev=>prev.map(x=>x.id===s.id?{...x,present:!x.present}:x));setNotice('Présence modifiée uniquement dans cette démonstration.');}} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold hover:bg-slate-50">Changer présence</button></td></tr>)}</tbody></table></div>
          </div>}
          {role === 'DIRECTION' && (section === 'Élèves' || section === 'Vue générale') && <form onSubmit={addStudent} className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Ajouter un élève fictif</h2><p className="mb-3 mt-1 text-xs text-slate-500">Cet ajout ne sera pas enregistré dans la base réelle.</p><div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><input value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Nom de démonstration" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /><select value={newClass} onChange={e=>setNewClass(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option>7e Année fondamentale</option><option>8e Année fondamentale</option><option>9e Année fondamentale</option></select><button className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-bold text-white">Ajouter</button></div></form>}
        </> : <div className="grid gap-4 md:grid-cols-2"><div className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">{role === 'ELEVE' ? 'Mon parcours scolaire' : 'Suivi de mes enfants'}</h2><p className="mt-2 text-sm text-slate-600">Cette section présente un aperçu de l’espace {roleNames[role].toLowerCase()}.</p><div className="mt-4 rounded-xl bg-slate-50 p-4"><div className="text-xs text-slate-500">Profil fictif</div><div className="mt-1 font-bold">{role === 'ELEVE' ? 'Élève Démonstration' : 'Parent Démonstration'}</div><div className="text-sm text-slate-500">Établissement exemple · Classe exemple</div></div></div><div className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Aperçu des informations</h2><ul className="mt-3 space-y-3 text-sm text-slate-600"><li className="flex justify-between border-b pb-2"><span>Présence</span><strong className="text-emerald-700">À consulter</strong></li><li className="flex justify-between border-b pb-2"><span>Résultats</span><strong>Exemple</strong></li><li className="flex justify-between"><span>Devoirs / paiements</span><strong>Exemple</strong></li></ul></div></div>}
        <footer className="pb-6 text-center text-xs text-slate-400">SCHOOL HAÏTI · Bac à sable non connecté · Ne pas utiliser pour des décisions réelles</footer>
      </main>
    </div>
  </div>;
}
