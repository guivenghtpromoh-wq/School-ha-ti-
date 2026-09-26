import React, { useState } from 'react';
import {
  GraduationCap,
  BookOpen,
  MessageSquare,
  Building2,
  Award,
  Users,
  ShieldCheck,
  Calendar,
  ArrowRight,
  Sparkles,
} from 'lucide-react';

interface OnboardingScreenProps {
  onComplete: () => void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const [currentPage, setCurrentPage] = useState<1 | 2>(1);

  const handleNext = () => {
    if (currentPage === 1) {
      setCurrentPage(2);
    } else {
      try {
        localStorage.setItem('onboardingCompleted', 'true');
      } catch (e) {
        console.warn('Storage not available', e);
      }
      onComplete();
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-between text-[#0A0A0A] selection:bg-[#18A66A]/20">
      {/* Top Bar with Brand & Progress */}
      <header className="px-6 py-5 flex items-center justify-between border-b border-[#E8ECEA] bg-white sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-sm tracking-wider shadow-xs">
            SH
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-[#0B3D2E]">SCHOOL HAÏT</h1>
            <p className="text-[10px] uppercase font-medium tracking-wider text-[#69736D]">Système Éducatif Intégré</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#F7F8F7] border border-[#E8ECEA] text-[#0B3D2E]">
            {currentPage}/2
          </span>
          {currentPage === 1 && (
            <button
              onClick={() => {
                try {
                  localStorage.setItem('onboardingCompleted', 'true');
                } catch {
                  // ignore
                }
                onComplete();
              }}
              className="text-xs font-medium text-[#69736D] hover:text-[#0B3D2E] px-2 py-1 transition-colors"
            >
              Passer
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-xl w-full mx-auto p-6 flex flex-col justify-center">
        {currentPage === 1 ? (
          <div className="space-y-6">
            {/* Visual Hero Container */}
            <div className="relative rounded-2xl overflow-hidden border border-[#E8ECEA] bg-white shadow-xs">
              <div className="aspect-video w-full bg-[#141816] relative flex items-center justify-center overflow-hidden">
                <img
                  src="/src/assets/images/onboarding_school_hait_1790380284699.jpg"
                  alt="Salle de classe moderne en Haïti"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    // Fallback to high-contrast institutional graphic
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/80 via-transparent to-transparent flex items-end p-5">
                  <span className="text-white text-xs font-medium tracking-wide bg-[#0B3D2E]/90 px-3 py-1 rounded-md border border-[#18A66A]/30">
                    Haïti • Éducation Numérique
                  </span>
                </div>
              </div>
            </div>

            {/* Typography Header */}
            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B3D2E] tracking-tight leading-tight">
                Tout l’établissement. Un seul système.
              </h2>
              <p className="text-sm sm:text-base text-[#69736D] leading-relaxed">
                SCHOOL HAÏT réunit la gestion scolaire, l’apprentissage et la communication dans une seule plateforme.
              </p>
            </div>

            {/* 4 Feature Badges / Pillars */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="p-3.5 rounded-xl border border-[#E8ECEA] bg-white flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#0B3D2E]/10 text-[#0B3D2E] flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-[#0A0A0A]">Gestion scolaire</span>
              </div>

              <div className="p-3.5 rounded-xl border border-[#E8ECEA] bg-white flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#18A66A]/10 text-[#18A66A] flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-[#0A0A0A]">Apprentissage</span>
              </div>

              <div className="p-3.5 rounded-xl border border-[#E8ECEA] bg-white flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#0B3D2E]/10 text-[#0B3D2E] flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-[#0A0A0A]">Communication</span>
              </div>

              <div className="p-3.5 rounded-xl border border-[#E8ECEA] bg-white flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#18A66A]/10 text-[#18A66A] flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-[#0A0A0A]">Vie de l’établissement</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Page 2 Header */}
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#18A66A]/10 text-[#0B3D2E] text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-[#18A66A]" />
                Plateforme Complète
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B3D2E] tracking-tight leading-tight">
                Tout ce dont votre établissement a besoin.
              </h2>
              <p className="text-sm sm:text-base text-[#69736D] leading-relaxed">
                Une expérience connectée pour la direction, le personnel, les élèves et les parents.
              </p>
            </div>

            {/* 4 Detailed Functional Cards */}
            <div className="space-y-3 pt-2">
              {/* 1. Suivi académique */}
              <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Award className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-[#0A0A0A]">Suivi académique</h3>
                  <p className="text-xs text-[#69736D]">
                    Notes, présences, cours, devoirs et bulletins.
                  </p>
                </div>
              </div>

              {/* 2. Communication */}
              <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#18A66A] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-[#0A0A0A]">Communication</h3>
                  <p className="text-xs text-[#69736D]">
                    Messages, groupes, publications et notifications.
                  </p>
                </div>
              </div>

              {/* 3. Gestion */}
              <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Users className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-[#0A0A0A]">Gestion</h3>
                  <p className="text-xs text-[#69736D]">
                    Personnel, élèves, parents, documents et administration.
                  </p>
                </div>
              </div>

              {/* 4. Vie scolaire */}
              <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#18A66A] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-[#0A0A0A]">Vie scolaire</h3>
                  <p className="text-xs text-[#69736D]">
                    Événements, ressources, services et informations de l’établissement.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer Navigation Action */}
      <footer className="p-6 bg-white border-t border-[#E8ECEA] sticky bottom-0">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-4">
          {/* Visual Step Indicator Dots */}
          <div className="flex items-center gap-1.5">
            <span
              className={`h-2 rounded-full transition-all duration-300 ${
                currentPage === 1 ? 'w-6 bg-[#0B3D2E]' : 'w-2 bg-[#E8ECEA]'
              }`}
            />
            <span
              className={`h-2 rounded-full transition-all duration-300 ${
                currentPage === 2 ? 'w-6 bg-[#0B3D2E]' : 'w-2 bg-[#E8ECEA]'
              }`}
            />
          </div>

          <button
            onClick={handleNext}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#0B3D2E]/90 text-white font-semibold text-sm transition-all shadow-xs active:scale-[0.98]"
          >
            {currentPage === 1 ? (
              <>
                <span>Continuer</span>
                <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                <span>Commencer</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </footer>
    </div>
  );
};
