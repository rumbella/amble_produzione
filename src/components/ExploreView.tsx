import React from 'react';
import { motion } from 'motion/react';
import { ContentGrid, MOCK_GRID_ITEMS, MOCK_FEATURED_SLOTS } from './ContentGrid';
import { useScrollMemory } from '../hooks/useScrollMemory';
import { useShare } from './ShareButton';
import { livePath, setPath } from '../lib/shareLinks';
import { getStatIdFromPath } from '../lib/itemDetails';

export function ExploreView() {
  const scrollRef = useScrollMemory();
  const { share, toast } = useShare();

  const handleActionClick = (item: any, actionType: string) => {
    if (actionType === 'share') {
      const path = item?.slug ? setPath(item.slug) : livePath();
      share({
        path,
        title: item?.title || 'Radio Amblè',
        text: item?.title ? `Ascolta ${item.title} su Radio Amblè` : 'Ascolta Radio Amblè in diretta',
        statId: getStatIdFromPath(path),
      });
    }
  };

  return (
    <motion.main
      ref={scrollRef}
      className="absolute inset-0 z-30 w-full h-full min-h-full flex flex-col page-top-spacing overflow-y-auto bg-[#0a0a0a]"
    >
      {toast}
      <div className="w-full max-w-[1600px] md:max-w-[90%] mx-auto px-6 sm:px-10 pb-44 md:pb-32 md:pl-[104px]">
        
        {/* Page Header */}
        <div className="mb-4 flex flex-col text-left">
          <h1 className="font-space text-[24px] sm:text-[28px] text-white tracking-widest uppercase font-bold">
            Scopri
          </h1>
          <p className="font-sans text-xs md:text-sm text-white/50 mt-2">
            Esplora le ultime novità visive, promozioni esclusive, DJ set e podcast di RadioAmblé in un unico flusso continuo.
          </p>
          <div className="w-full h-[1px] bg-white/10 mt-6 mb-8" />
        </div>

        {/* Content Grid Masonry Component */}
        <ContentGrid 
          items={MOCK_GRID_ITEMS}
          featuredSlots={MOCK_FEATURED_SLOTS}
          itemsPerSlot={5}
          onActionClick={handleActionClick}
        />
      </div>
    </motion.main>
  );
}
