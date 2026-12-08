import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { BookOpen, FileText, Download, Plus, UploadCloud } from 'lucide-react';

export const CoursesManager: React.FC = () => {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [newModal, setNewModal] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [subjects, setSubjects] = useState<any[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([
        apiFetch<any[]>('/courses').catch(() => []),
        apiFetch<any[]>('/subjects').catch(() => []),
      ]);
      setCourses(cRes || []);
      setSubjects(sRes || []);
      if (sRes && sRes.length > 0) setSubjectId(sRes[0].id);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des cours.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUploadCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('description', description);
      formData.append('subjectId', subjectId);
      if (file) {
        formData.append('file', file);
      }
      await apiFetch('/courses', {
        method: 'POST',
        body: formData,
      });
      showToast('Support de cours partagé avec succès !', 'success');
      setNewModal(false);
      setTitle('');
      setDescription('');
      setFile(null);
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du téléversement du cours.', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Supports Pédagogiques & Devoirs</h2>
          <p className="text-xs text-[#69736D]">Documents partagés par les enseignants aux élèves</p>
        </div>
        <button
          onClick={() => setNewModal(true)}
          className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-2 transition cursor-pointer shadow-xs self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Publier un support</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {courses.length === 0 ? (
          <div className="col-span-full bg-white p-8 rounded-2xl border border-[#E8ECEA] text-center text-xs text-[#69736D]">
            {loading ? 'Chargement...' : 'Aucun cours disponible pour le moment.'}
          </div>
        ) : (
          courses.map((c) => (
            <div key={c.id} className="bg-white p-5 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#18A66A] bg-[#18A66A]/10 px-2 py-0.5 rounded-full">
                    {c.subjectName || 'Général'}
                  </span>
                  <BookOpen className="w-4 h-4 text-[#69736D]" />
                </div>
                <h3 className="text-sm font-bold text-[#0A0A0A]">{c.title}</h3>
                <p className="text-xs text-[#69736D] line-clamp-2">{c.description || 'Support pédagogique'}</p>
              </div>

              {c.documentId && (
                <div className="pt-2 border-t border-[#E8ECEA]">
                  <a
                    href={`/api/documents/${c.documentId}/download`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-[#0B3D2E] hover:text-[#18A66A] flex items-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger le support</span>
                  </a>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {newModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-[#0A0A0A]">Publier un support de cours</h3>
            <form onSubmit={handleUploadCourse} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Matière *</label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Titre de la leçon / devoir *</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Chapitre 4 : Équations Différentielles"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Instructions ou résumé</label>
                <textarea
                  rows={2}
                  placeholder="Instructions de travail, devoir à rendre..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Fichier PDF ou document (optionnel)</label>
                <input
                  type="file"
                  onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)}
                  className="w-full text-xs text-[#69736D]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setNewModal(false)}
                  className="px-3.5 py-1.5 border border-[#E8ECEA] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  {uploading ? 'Publication...' : 'Publier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default CoursesManager;
