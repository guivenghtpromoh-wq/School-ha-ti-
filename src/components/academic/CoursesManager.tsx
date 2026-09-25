import React, { useState, useEffect } from 'react';
import { Course, Homework, SchoolClass, Subject } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { BookOpen, FileText, PlusCircle, CheckCircle2, Calendar } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';

export const CoursesManager: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isTeacherOrAdmin = user?.role === 'DIRECTION' || user?.role === 'PROFESSEUR';

  const [activeTab, setActiveTab] = useState<'COURSES' | 'HOMEWORK'>('COURSES');
  const [courses, setCourses] = useState<Course[]>([]);
  const [homeworks, setHomeworks] = useState<Homework[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);

  // New Course Modal
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [cTitle, setCTitle] = useState('');
  const [cClassId, setCClassId] = useState('');
  const [cSubjectId, setCSubjectId] = useState('');
  const [cContent, setCContent] = useState('');
  const [cResourceUrl, setCResourceUrl] = useState('');

  // New Homework Modal
  const [showHomeworkModal, setShowHomeworkModal] = useState(false);
  const [hTitle, setHTitle] = useState('');
  const [hClassId, setHClassId] = useState('');
  const [hSubjectId, setHSubjectId] = useState('');
  const [hDescription, setHDescription] = useState('');
  const [hDueDate, setHDueDate] = useState(new Date().toISOString().split('T')[0]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [crs, hws, cls, sub] = await Promise.all([
        apiRequest<Course[]>('/courses'),
        apiRequest<Homework[]>('/homework'),
        apiRequest<SchoolClass[]>('/classes'),
        apiRequest<Subject[]>('/subjects'),
      ]);
      setCourses(crs);
      setHomeworks(hws);
      setClasses(cls);
      setSubjects(sub);
      if (cls.length > 0) {
        setCClassId(cls[0].id);
        setHClassId(cls[0].id);
      }
      if (sub.length > 0) {
        setCSubjectId(sub[0].id);
        setHSubjectId(sub[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/courses', {
        method: 'POST',
        body: JSON.stringify({
          title: cTitle,
          classId: cClassId,
          subjectId: cSubjectId,
          content: cContent,
          resourceUrl: cResourceUrl || undefined,
        }),
      });
      setShowCourseModal(false);
      setCTitle('');
      setCContent('');
      setCResourceUrl('');
      showToast('Cours publié avec succès.', 'success');
      await fetchData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création du cours.', 'error');
    }
  };

  const handleCreateHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/homework', {
        method: 'POST',
        body: JSON.stringify({
          title: hTitle,
          classId: hClassId,
          subjectId: hSubjectId,
          description: hDescription,
          dueDate: hDueDate,
        }),
      });
      setShowHomeworkModal(false);
      setHTitle('');
      setHDescription('');
      showToast('Devoir assigné avec succès.', 'success');
      await fetchData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création du devoir.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-[#E8ECEA] pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('COURSES')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeTab === 'COURSES' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-white'
            }`}
          >
            Supports de Cours ({courses.length})
          </button>
          <button
            onClick={() => setActiveTab('HOMEWORK')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeTab === 'HOMEWORK' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-white'
            }`}
          >
            Cahier de Devoirs ({homeworks.length})
          </button>
        </div>

        {isTeacherOrAdmin && (
          <div>
            {activeTab === 'COURSES' ? (
              <button
                onClick={() => setShowCourseModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" /> Ajouter un support de cours
              </button>
            ) : (
              <button
                onClick={() => setShowHomeworkModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" /> Assigner un devoir
              </button>
            )}
          </div>
        )}
      </div>

      {/* Courses Tab */}
      {activeTab === 'COURSES' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {loading ? (
            <div className="col-span-full py-12 text-center text-xs text-[#69736D]">Chargement des cours...</div>
          ) : courses.length === 0 ? (
            <div className="col-span-full bg-white rounded-xl border border-[#E8ECEA] p-8 text-center">
              <BookOpen className="w-8 h-8 text-[#A8B0AC] mx-auto mb-2" />
              <p className="text-sm font-semibold text-[#0A0A0A]">Aucun support de cours</p>
              <p className="text-xs text-[#69736D] mt-1">
                Les enseignants publient ici les documents de cours et leçons.
              </p>
            </div>
          ) : (
            courses.map((c) => (
              <div key={c.id} className="bg-white rounded-xl border border-[#E8ECEA] p-4 flex flex-col justify-between shadow-sm">
                <div>
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#18A66A]/10 text-[#0B3D2E]">
                      {c.className} · {c.subjectName}
                    </span>
                    <span className="text-[10px] text-[#69736D]">
                      {new Date(c.createdAt || Date.now()).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                  <h4 className="font-bold text-sm text-[#0A0A0A] mb-2">{c.title}</h4>
                  <p className="text-xs text-[#69736D] whitespace-pre-line line-clamp-4">{c.content}</p>
                </div>

                {c.resourceUrl && (
                  <div className="mt-4 pt-3 border-t border-[#E8ECEA]">
                    <a
                      href={c.resourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-[#18A66A] hover:underline flex items-center gap-1"
                    >
                      <FileText className="w-3.5 h-3.5" /> Accéder à la ressource externe
                    </a>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Homework Tab */}
      {activeTab === 'HOMEWORK' && (
        <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
          <div className="p-4 border-b border-[#E8ECEA] font-bold text-xs text-[#0A0A0A] uppercase tracking-wider">
            Devoirs et Travaux Pratiques
          </div>

          {homeworks.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#69736D]">
              Aucun devoir assigné pour le moment.
            </div>
          ) : (
            <div className="divide-y divide-[#E8ECEA]">
              {homeworks.map((h) => (
                <div key={h.id} className="p-4 hover:bg-[#F7F8F7]/50 transition flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800">
                        {h.className} · {h.subjectName}
                      </span>
                      <span className="text-xs font-semibold text-[#0A0A0A]">{h.title}</span>
                    </div>
                    <p className="text-xs text-[#69736D]">{h.description}</p>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-medium text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>À rendre pour le : {h.dueDate}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Course Modal */}
      {showCourseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-5 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Nouveau support de cours</h3>
            <form onSubmit={handleCreateCourse} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Titre du cours</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Chapitre 4 : La Révolution Haïtienne de 1804"
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Classe</label>
                  <select
                    required
                    value={cClassId}
                    onChange={(e) => setCClassId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Matière</label>
                  <select
                    required
                    value={cSubjectId}
                    onChange={(e) => setCSubjectId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Contenu / Notes de cours</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Plan du cours, concepts clés et synthèse..."
                  value={cContent}
                  onChange={(e) => setCContent(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A] resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Lien ressource (URL PDF/Document)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={cResourceUrl}
                  onChange={(e) => setCResourceUrl(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowCourseModal(false)}
                  className="px-3 py-1.5 text-xs text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  Enregistrer le cours
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Homework Modal */}
      {showHomeworkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-5 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Assigner un travail à domicile</h3>
            <form onSubmit={handleCreateHomework} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Intitulé du devoir</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Exercices 1 à 5 page 42"
                  value={hTitle}
                  onChange={(e) => setHTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Classe</label>
                  <select
                    required
                    value={hClassId}
                    onChange={(e) => setHClassId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Matière</label>
                  <select
                    required
                    value={hSubjectId}
                    onChange={(e) => setHSubjectId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Consignes</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Consignes détaillées pour les élèves..."
                  value={hDescription}
                  onChange={(e) => setHDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A] resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Date limite de remise</label>
                <input
                  type="date"
                  required
                  value={hDueDate}
                  onChange={(e) => setHDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowHomeworkModal(false)}
                  className="px-3 py-1.5 text-xs text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  Assigner le devoir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
