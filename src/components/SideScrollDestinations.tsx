import React, { useRef, useState, useEffect, useCallback } from 'react';
import { TourPackage, Currency } from '../types/tour';
import { useCurrency } from '../context/CurrencyContext';
import { useAudioGuide } from '../context/AudioGuideContext';
import {
  ChevronLeft,
  ChevronRight,
  Utensils,
  BedDouble,
  Heart,
  Calendar,
  MapPin,
  Star,
  Volume2,
  Pause,
  Loader2,
} from 'lucide-react';

interface SideScrollDestinationsProps {
  packages: TourPackage[];
  currentCurrency: Currency;
  onBookPackage: (pkg: TourPackage) => void;
}

export const SideScrollDestinations: React.FC<SideScrollDestinationsProps> = ({
  packages,
  currentCurrency,
  onBookPackage,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef({ startX: 0, scrollLeft: 0, moved: false });
  const { formatPrice, formatUsdPrice, formatEurPrice } = useCurrency();
  const { activeTrack, isPlaying, isLoading, playPackage } = useAudioGuide();

  const updateScrollBounds = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    updateScrollBounds();
    window.addEventListener('resize', updateScrollBounds);
    return () => window.removeEventListener('resize', updateScrollBounds);
  }, [updateScrollBounds, packages.length]);

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.min(340 * 2, Math.max(300, el.clientWidth * 0.75));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth',
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    const el = trackRef.current;
    if (!el) return;
    setIsDragging(true);
    dragStateRef.current = {
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const el = trackRef.current;
    if (!el) return;
    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    const delta = x - dragStateRef.current.startX;
    if (Math.abs(delta) > 4) {
      dragStateRef.current.moved = true;
    }
    el.scrollLeft = dragStateRef.current.scrollLeft - delta * 1.25;
  };

  const endDrag = () => {
    setIsDragging(false);
  };

  return (
    <section
      id="global-scroll-destinations"
      aria-label="Global Travel Destinations Side Scrolling Bar"
      className="py-12 bg-slate-100/80 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 relative"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header Bar & Scroll Controls */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-widest mb-1.5">
              <span>World & Regional Showcase</span>
              <span aria-hidden="true">·</span>
              <span>{packages.length} Signature Escapes</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Curated Global Travel Destinations
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Swipe or scroll across featured itineraries from China and Beijing to Paris, Royal Britania, Lagos, Moscow, Stockholm, and Seville.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-end shrink-0">
            <button
              type="button"
              onClick={() => scrollByAmount('left')}
              disabled={!canScrollLeft}
              aria-label="Scroll destinations left"
              className="w-10 h-10 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center shadow-xs transition cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount('right')}
              disabled={!canScrollRight}
              aria-label="Scroll destinations right"
              className="w-10 h-10 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center shadow-xs transition cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Horizontal Side-Scrolling Rail */}
        <div className="relative">
          <div
            ref={trackRef}
            onScroll={updateScrollBounds}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={endDrag}
            onMouseLeave={endDrag}
            tabIndex={0}
            aria-roledescription="carousel"
            className={`flex gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-4 pt-1 select-none [scrollbar-width:thin] [scrollbar-color:rgba(16,185,129,0.5)_transparent] ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            {packages.map((pkg) => {
              const isCouples = pkg.pricingNote?.toLowerCase().includes('couples');
              const primaryPrice = pkg.fixedUsdPrice
                ? formatUsdPrice(pkg.fixedUsdPrice, currentCurrency)
                : pkg.fixedEurPrice
                ? formatEurPrice(pkg.fixedEurPrice, currentCurrency)
                : formatPrice(pkg.pricePerPersonKES, currentCurrency);

              const baseReferenceLabel = pkg.fixedUsdPrice
                ? `${pkg.fixedUsdPrice.toLocaleString()} USD`
                : pkg.fixedEurPrice
                ? `€${pkg.fixedEurPrice.toLocaleString()} EUR`
                : null;

              const showBaseReference =
                (pkg.fixedUsdPrice && currentCurrency !== 'USD') ||
                (pkg.fixedEurPrice && currentCurrency !== 'EUR');

              return (
                <article
                  key={pkg.id}
                  className="snap-start shrink-0 w-[285px] sm:w-[310px] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs hover:shadow-xl hover:border-emerald-500/40 transition-all duration-300 flex flex-col justify-between group"
                >
                  <div>
                    {/* 4:3 Image Frame */}
                    <div className="relative aspect-4/3 overflow-hidden bg-slate-900">
                      <img
                        src={pkg.image}
                        alt={pkg.cityName}
                        draggable={false}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />

                      {/* Top Badges */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 bg-slate-950/75 backdrop-blur-md text-white text-[11px] font-bold px-2.5 py-1 rounded-lg border border-white/15">
                          <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="truncate max-w-[140px]">{pkg.cityName}</span>
                        </span>

                        <span className="inline-flex items-center gap-1 bg-slate-950/75 backdrop-blur-md text-amber-300 text-[11px] font-bold px-2 py-1 rounded-lg border border-amber-400/25 tabular-nums">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                          <span>{pkg.rating.toFixed(2)}</span>
                        </span>
                      </div>

                      {/* Title overlay bottom of image */}
                      <div className="absolute bottom-3 left-3 right-3 text-white">
                        <h3 className="text-lg font-extrabold tracking-tight leading-snug drop-shadow-xs">
                          {pkg.cityName}
                        </h3>
                        <p className="text-xs text-slate-200 line-clamp-1 font-medium">
                          {pkg.title}
                        </p>
                      </div>
                    </div>

                    {/* Details & Inclusions */}
                    <div className="p-4 space-y-2.5">
                      {(pkg.mealPlan || isCouples) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {pkg.mealPlan && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 text-[11px] font-bold text-amber-900 dark:text-amber-300">
                              {pkg.mealPlan.toLowerCase().includes('bed') ? (
                                <BedDouble className="w-3 h-3 shrink-0" />
                              ) : (
                                <Utensils className="w-3 h-3 shrink-0" />
                              )}
                              <span>{pkg.mealPlan}</span>
                            </span>
                          )}
                          {isCouples && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/70 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                              <Heart className="w-3 h-3 fill-rose-500 text-rose-500 shrink-0" />
                              <span>For Couples</span>
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 min-h-[34px]">
                        {pkg.description}
                      </p>
                    </div>
                  </div>

                  {/* Pricing Footer & Book CTA */}
                  <div className="p-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">
                        {pkg.pricingNote || 'Per Person'}
                      </span>
                      <div className="text-lg font-black text-slate-900 dark:text-white tabular-nums leading-tight">
                        {primaryPrice}
                      </div>
                      {showBaseReference && baseReferenceLabel && (
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums block">
                          ({baseReferenceLabel})
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(() => {
                        const isThisPkg = activeTrack?.id === `pkg-${pkg.id}`;
                        const isPkgPlaying = isThisPkg && isPlaying;
                        const isPkgLoading = isThisPkg && isLoading;
                        return (
                          <button
                            type="button"
                            onClick={() => void playPackage(pkg, true)}
                            aria-label={`Listen to ${pkg.cityName} package overview`}
                            title={`Listen to ${pkg.cityName} package overview`}
                            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                              isPkgPlaying
                                ? 'bg-emerald-600 border-emerald-500 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isPkgLoading ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : isPkgPlaying ? (
                              <Pause className="w-4 h-4 fill-current" />
                            ) : (
                              <Volume2 className="w-4 h-4" />
                            )}
                          </button>
                        );
                      })()}

                      <button
                        type="button"
                        onClick={() => onBookPackage(pkg)}
                        className="px-3.5 py-2.5 bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-800 dark:hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition shadow-xs cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>Book Now</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
