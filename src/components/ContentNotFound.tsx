import React from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';

interface ContentNotFoundProps {
  sectionPath: string;
  sectionLabel: string;
}

export function ContentNotFound({ sectionPath, sectionLabel }: ContentNotFoundProps) {
  const navigate = useNavigate();

  return (
    <motion.main className="absolute inset-0 z-30 w-full h-full min-h-full bg-[#0a0a0a] flex flex-col items-center justify-center px-6 text-center md:pl-[104px]">
      <div className="max-w-sm flex flex-col items-center">
        <h1 className="font-space text-2xl sm:text-3xl font-bold text-white tracking-wider uppercase">
          Contenuto non trovato
        </h1>
        <p className="font-sans text-xs sm:text-sm text-white/55 mt-3 leading-relaxed">
          Questo indirizzo potrebbe non esistere più o essere stato spostato.
        </p>
        <button
          type="button"
          onClick={() => navigate(sectionPath)}
          className="mt-6 h-11 px-6 rounded-full bg-white text-black hover:bg-white/90 flex items-center gap-2 font-bold text-xs tracking-wider uppercase font-space transition-all hover:scale-105 active:scale-95 shadow-lg cursor-pointer"
        >
          <ArrowLeft size={15} />
          <span>{sectionLabel}</span>
        </button>
      </div>
    </motion.main>
  );
}

export default ContentNotFound;
