import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ArrowLeft, Disc3, Heart, Mic, Music, Radio, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { getLikedItemDetails, type ItemCategory, type ItemDetails } from '../lib/itemDetails';
import { LikeButton } from './LikeButton';

export function CategoryIcon({ category }: { category: ItemCategory }) {
  switch (category) {
    case 'live':
      return <Sparkles size={16} className="text-[#ff4646]" />;
    case 'djset':
      return <Disc3 size={16} className="text-pink-400" />;
    case 'playlist':
      return <Music size={16} className="text-yellow-400" />;
    case 'podcast':
      return <Mic size={16} className="text-emerald-400" />;
    case 'talk':
      return <Radio size={16} className="text-sky-400" />;
  }
}

export function FavoriteRow({
  itemId,
  details,
  onOpen,
  onToggleLike,
}: {
  key?: any;
  itemId: string;
  details: ItemDetails;
  onOpen: (path: string) => void;
  onToggleLike: (id: string, originRect?: DOMRect | null) => void;
}) {
  return (
    <div className="glass-panel hover:bg-white/5 p-4 flex items-center gap-4 transition-all group">
      <div className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
        <CategoryIcon category={details.category} />
      </div>

      <div
        onClick={() => onOpen(details.path)}
        className="flex-1 min-w-0 cursor-pointer"
      >
        <h4 className="font-sans font-medium text-sm text-white truncate group-hover:text-[#ff462b] transition-colors">
          {details.title}
        </h4>
        {details.subtitle && (
          <p className="font-sans text-xs text-white/50 truncate">
            {details.subtitle}
          </p>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span className="text-[8px] font-space tracking-wider text-white/40 bg-white/5 border border-white/5 px-2 py-0.5 rounded-full uppercase">
          {details.typeLabel}
        </span>
        <LikeButton
          itemId={itemId}
          isLiked={true}
          onToggle={onToggleLike}
          size={16}
          strokeWidth={2.5}
          className="p-1.5 hover:scale-115 transition-transform text-[#ff4646] hover:text-white/40 cursor-pointer flex items-center justify-center"
          iconClassName="fill-[#ff4646]"
          title="Rimuovi dai preferiti"
          ariaLabel="Rimuovi dai preferiti"
        />
      </div>
    </div>
  );
}

const FILTER_OPTIONS: { id: 'all' | ItemCategory; label: string }[] = [
  { id: 'all', label: 'Tutti' },
  { id: 'djset', label: 'DJ set' },
  { id: 'playlist', label: 'Playlist' },
  { id: 'podcast', label: 'Podcast' },
  { id: 'talk', label: 'Talk' },
  { id: 'live', label: 'Diretta' },
];

export function FavoritesPage() {
  const { user, loading: authLoading } = useAuth();
  const { userLikes, toggleLike } = usePlayer();
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState<'all' | ItemCategory>('all');

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/profile', { replace: true });
    }
  }, [authLoading, user, navigate]);

  const likedItems = useMemo(() => {
    return [...userLikes]
      .reverse()
      .map((itemId) => ({ itemId, details: getLikedItemDetails(itemId) }))
      .filter((entry): entry is { itemId: string; details: ItemDetails } => entry.details !== null);
  }, [userLikes]);

  const countsByCategory = useMemo(() => {
    const counts: Record<ItemCategory, number> = {
      djset: 0,
      playlist: 0,
      podcast: 0,
      talk: 0,
      live: 0,
    };
    for (const item of likedItems) {
      counts[item.details.category] += 1;
    }
    return counts;
  }, [likedItems]);

  const visibleChips = useMemo(() => {
    return FILTER_OPTIONS.filter((opt) => {
      if (opt.id === 'all') return likedItems.length > 0;
      return countsByCategory[opt.id] > 0;
    }).map((opt) => ({
      ...opt,
      count: opt.id === 'all' ? likedItems.length : countsByCategory[opt.id],
    }));
  }, [likedItems.length, countsByCategory]);

  // Reset filter to 'all' if active category becomes empty after unlike
  useEffect(() => {
    if (activeFilter !== 'all' && countsByCategory[activeFilter] === 0) {
      setActiveFilter('all');
    }
  }, [activeFilter, countsByCategory]);

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return likedItems;
    return likedItems.filter((entry) => entry.details.category === activeFilter);
  }, [likedItems, activeFilter]);

  if (authLoading || !user) {
    return <div className="absolute inset-0 bg-[#0a0a0a]" />;
  }

  return (
    <div className="absolute inset-0 overflow-y-auto z-10 w-full h-full min-h-full bg-[#0a0a0a] flex flex-col p-4 sm:p-10 page-top-spacing md:pl-[104px]">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-[640px] mx-auto pb-24 md:pb-10 flex flex-col gap-5"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/profile')}
            className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer shrink-0"
            aria-label="Torna al profilo"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0">
            <h1 className="font-space font-bold text-lg sm:text-xl text-white tracking-wider uppercase">
              I tuoi preferiti ({likedItems.length})
            </h1>
            <p className="font-sans text-xs text-white/50">
              Dal più recente al meno recente
            </p>
          </div>
        </div>

        {visibleChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {visibleChips.map((chip) => {
              const isActive = activeFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setActiveFilter(chip.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-space tracking-wider transition-all border cursor-pointer ${
                    isActive
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-white/5 text-white/70 border-white/10 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {chip.label} ({chip.count})
                </button>
              );
            })}
          </div>
        )}

        {filteredItems.length === 0 ? (
          <div className="glass-panel p-8 flex flex-col items-center justify-center text-center py-12">
            <div className="w-12 h-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mb-4">
              <Heart size={20} strokeWidth={1} className="text-white/40" />
            </div>
            <p className="font-sans text-white/60 text-sm max-w-sm">
              Nessun preferito salvato al momento. Sfiora l&apos;icona del cuore mentre ascolti musica per ritrovarlo qui!
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {filteredItems.map(({ itemId, details }) => (
              <FavoriteRow
                key={itemId}
                itemId={itemId}
                details={details}
                onOpen={(path) => navigate(path)}
                onToggleLike={toggleLike}
              />
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
}

export default FavoritesPage;
