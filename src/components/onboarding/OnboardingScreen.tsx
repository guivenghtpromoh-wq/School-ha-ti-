import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Users, BookOpen, Sparkles } from '../icons/SchoolIcons';
import { useLanguage } from '../../context/LanguageContext';

interface OnboardingScreenProps {
  onComplete: () => void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const [step, setStep] = useState(1);
  const { language } = useLanguage();

  const handleNext = () => {
    if (step === 1) {
      setStep(2);
    } else {
      try {
        localStorage.setItem('onboardingCompleted', 'true');
      } catch (err) {
        console.warn('Storage not available', err);
      }
      onComplete();
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-between">
      <header className="p-6 flex items-center justify-between border-b border-[#E8ECEA] bg-white">
        <div className="flex items-center gap-3">
          <img src="/school-haiti.svg" alt="School Haïti" className="h-10 w-10 shrink-0 object-contain" />
          <div>
            <h1 className="text-sm font-bold text-[#0A0A0A] tracking-tight">SCHOOL HAÏT</h1>
            <p className="text-[11px] text-[#69736D]">Tout l’établissement. Un seul système.</p>
          </div>
        </div>
        <button
          onClick={() => {
            try {
              localStorage.setItem('onboardingCompleted', 'true');
            } catch {}
            onComplete();
          }}
          className="text-xs font-semibold text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
        >
          Passer
        </button>
      </header>

      <a href="#onboarding-main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-[#153D32] focus:shadow-lg">{language === 'ht' ? 'Ale nan kontni prensipal la' : 'Aller au contenu principal'}</a>
      <main id="onboarding-main-content" tabIndex={-1} className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-xl w-full">
          {step === 1 ? (
            <div className="space-y-6 text-center animate-in fade-in duration-300">
              <img src="/school-haiti.svg" alt="School Haïti" className="mx-auto h-20 w-20 object-contain" />
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#18A66A]/15 text-[#0B3D2E] text-xs font-bold uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5 text-[#18A66A]" /> Système Éducatif Unifié
                </span>
                <h2 className="text-2xl md:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
                  Bienvenue sur SCHOOL HAÏT
                </h2>
                <p className="text-sm text-[#69736D] leading-relaxed max-w-md mx-auto">
                  La plateforme numérique sécurisée conçue pour l’excellence pédagogique, administrative et financière des institutions scolaires en Haïti.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 text-left">
                <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white shadow-xs">
                  <ShieldCheck className="w-5 h-5 text-[#18A66A] mb-2" />
                  <h3 className="text-xs font-bold text-[#0A0A0A]">Sécurité Maximale</h3>
                  <p className="text-[11px] text-[#69736D] mt-0.5">E2EE, RBAC strict et isolation des données scolaires.</p>
                </div>
                <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white shadow-xs">
                  <Users className="w-5 h-5 text-[#0B3D2E] mb-2" />
                  <h3 className="text-xs font-bold text-[#0A0A0A]">Communauté</h3>
                  <p className="text-[11px] text-[#69736D] mt-0.5">Direction, Enseignants, Parents et Élèves connectés.</p>
                </div>
                <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white shadow-xs">
                  <BookOpen className="w-5 h-5 text-[#18A66A] mb-2" />
                  <h3 className="text-xs font-bold text-[#0A0A0A]">Pédagogie & Notes</h3>
                  <p className="text-[11px] text-[#69736D] mt-0.5">Relevés, bulletins officiels, cours et présences.</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="text-center space-y-2">
                <h2 className="text-2xl font-extrabold text-[#0A0A0A] tracking-tight">
                  Tout votre établissement centralisé
                </h2>
                <p className="text-sm text-[#69736D]">
                  Une suite complète d'outils métiers adaptés aux réalités locales.
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white flex items-start gap-3.5 shadow-xs">
                  <div className="w-9 h-9 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <BookOpen className="w-4 h-4 text-[#18A66A]" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-[#0A0A0A]">Académique & Évaluations</h3>
                    <p className="text-xs text-[#69736D]">Gestion des classes, matières, moyennes, coefficients et bulletins certifiés.</p>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white flex items-start gap-3.5 shadow-xs">
                  <div className="w-9 h-9 rounded-lg bg-[#18A66A] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-[#0A0A0A]">Caisse & Finances Espèces</h3>
                    <p className="text-xs text-[#69736D]">Guichet cash, reçu imprimable numéroté et journal de caisse inviolable.</p>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[#E8ECEA] bg-white flex items-start gap-3.5 shadow-xs">
                  <div className="w-9 h-9 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Users className="w-4 h-4 text-[#18A66A]" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-[#0A0A0A]">Messagerie Chiffrée & Appels</h3>
                    <p className="text-xs text-[#69736D]">Communications E2EE de bout en bout et appels audio/vidéo WebRTC.</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="p-6 bg-white border-t border-[#E8ECEA] sticky bottom-0">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            <span
              className={`h-2 rounded-full transition-all duration-300 ${
                step === 1 ? 'w-6 bg-[#0B3D2E]' : 'w-2 bg-[#E8ECEA]'
              }`}
            />
            <span
              className={`h-2 rounded-full transition-all duration-300 ${
                step === 2 ? 'w-6 bg-[#0B3D2E]' : 'w-2 bg-[#E8ECEA]'
              }`}
            />
          </div>

          <button
            onClick={handleNext}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#0B3D2E]/90 text-white font-semibold text-sm transition-all shadow-xs active:scale-[0.98] cursor-pointer"
          >
            <span>{step === 1 ? 'Continuer' : 'Commencer'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </div>
  );
};

export default OnboardingScreen;
