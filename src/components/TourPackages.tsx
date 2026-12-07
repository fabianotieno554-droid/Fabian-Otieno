import React, { useState, useEffect } from 'react';
import { TourPackage, Currency } from '../types/tour';
import { Check, Star, Calendar, Clock, Heart, Share2, Volume2, Pause, Loader2, Bell, BellRing } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useCurrency } from '../context/CurrencyContext';
import { useAudioGuide } from '../context/AudioGuideContext';
import { useNotifications } from '../context/NotificationContext';
import { OFFICIAL_WEBSITE_URL } from '../data/toursData';

interface TourPackagesProps {
  packages: TourPackage[];
  currentCurrency: Currency;
  wishlistIds?: string[];
  onToggleWishlist?: (packageId: string) => void;
  onOpenWishlist?: () => void;
  onBookPackage: (pkg: TourPackage) => void;
  onViewItinerary?: (pkg: TourPackage) => void;
  userRatings?: Record<string, number>;
  onRatePackage?: (packageId: string, rating: number) => void;
}

export const TourPackages: React.FC<TourPackagesProps> = ({
  packages,
  currentCurrency,
  wishlistIds = [],
  onToggleWishlist,
  onOpenWishlist,
  onBookPackage,
  onViewItinerary,
  userRatings = {},
  onRatePackage,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [recentNotice, setRecentNotice] = useState<{ title: string; added: boolean } | null>(null);
  const [copiedPackageId, setCopiedPackageId] = useState<string | null>(null);
  const [shareToastTitle, setShareToastTitle] = useState<string | null>(null);
  const [hoveredStarByPkg, setHoveredStarByPkg] = useState<Record<string, number | null>>({});
  const [recentlyRatedPkgId, setRecentlyRatedPkgId] = useState<string | null>(null);
  const { t } = useLanguage();
  const { formatPrice, formatUsdPrice, formatEurPrice } = useCurrency();
  const { activeTrack, isPlaying, isLoading, playPackage } = useAudioGuide();
  const { watchedPackageIds, toggleWatchPackage } = useNotifications();

  useEffect(() => {
    if (!recentNotice) return;
    const timer = window.setTimeout(() => setRecentNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [recentNotice]);

  useEffect(() => {
    if (!copiedPackageId && !shareToastTitle) return;
    const timer = window.setTimeout(() => {
      setCopiedPackageId(null);
      setShareToastTitle(null);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [copiedPackageId, shareToastTitle]);

  useEffect(() => {
    if (!recentlyRatedPkgId) return;
    const timer = window.setTimeout(() => setRecentlyRatedPkgId(null), 2500);
    return () => window.clearTimeout(timer);
  }, [recentlyRatedPkgId]);

  const handleStarVote = (packageId: string, starValue: number) => {
    onRatePackage?.(packageId, starValue);
    setRecentlyRatedPkgId(packageId);
  };

  const categories = [
    { key: 'All', label: t.packages.all },
    { key: 'City Highlights', label: t.packages.cityHighlights },
    { key: 'Beach & Island', label: t.packages.beachIsland },
    { key: 'Big Five Safari', label: t.packages.bigFiveSafari },
    { key: 'International City', label: t.packages.internationalCity },
  ];

  const filteredPackages =
    selectedCategory === 'Wishlist'
      ? packages.filter((p) => wishlistIds.includes(p.id))
      : selectedCategory === 'All'
      ? packages
      : packages.filter((p) => p.category === selectedCategory);

  const handleHeartClick = (pkg: TourPackage) => {
    const currentlySaved = wishlistIds.includes(pkg.id);
    onToggleWishlist?.(pkg.id);
    setRecentNotice({ title: pkg.title, added: !currentlySaved });
  };

  const getDirectBookingUrl = (pkgId: string): string => {
    const baseUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : OFFICIAL_WEBSITE_URL;
    return `${baseUrl}/?book=${encodeURIComponent(pkgId)}#packages`;
  };

  const handleShareClick = async (pkg: TourPackage) => {
    const bookingUrl = getDirectBookingUrl(pkg.id);
    let copied = false;

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(bookingUrl);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = bookingUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedPackageId(pkg.id);
      setShareToastTitle(pkg.title);
    }
  };

  return (
    <section id="packages" className="py-20 bg-slate-100/60 dark:bg-slate-900/60 border-y border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="flex items-center justify-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-widest mb-2">
            <span>{t.packages.kicker}</span>
            <span aria-hidden="true">·</span>
            <span>{t.packages.inclusive}</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t.packages.title}
          </h2>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
            {t.packages.subtitle}
          </p>

          {/* Category & Wishlist Filter Tabs */}
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {categories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setSelectedCategory(cat.key)}
                className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  selectedCategory === cat.key
                    ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                }`}
              >
                {cat.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setSelectedCategory('Wishlist')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                selectedCategory === 'Wishlist'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <Heart
                className={`w-3.5 h-3.5 ${
                  selectedCategory === 'Wishlist'
                    ? 'fill-white text-white'
                    : wishlistIds.length > 0
                    ? 'fill-rose-500 text-rose-500'
                    : ''
                }`}
              />
              <span>{t.wishlist.tabLabel}</span>
              <span className="tabular-nums opacity-90">({wishlistIds.length})</span>
            </button>

            {onOpenWishlist && wishlistIds.length > 0 && (
              <button
                type="button"
                onClick={onOpenWishlist}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors cursor-pointer"
              >
                {t.wishlist.viewWishlist}
              </button>
            )}
          </div>

          {/* Subtle save/remove status feedback */}
          {recentNotice && (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs text-xs text-slate-700 dark:text-slate-200"
            >
              <Heart
                className={`w-3.5 h-3.5 shrink-0 ${
                  recentNotice.added
                    ? 'fill-rose-500 text-rose-500'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span className="font-semibold">
                {recentNotice.added ? t.wishlist.savedFeedback : t.wishlist.removedFeedback}:
              </span>
              <span className="text-slate-500 dark:text-slate-400 truncate max-w-[220px] sm:max-w-xs">
                {recentNotice.title}
              </span>
              {onOpenWishlist && recentNotice.added && (
                <button
                  type="button"
                  onClick={onOpenWishlist}
                  className="font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer ml-1"
                >
                  {t.wishlist.viewWishlist}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Empty state when filtering Wishlist with no saved packages */}
        {selectedCategory === 'Wishlist' && filteredPackages.length === 0 ? (
          <div className="max-w-lg mx-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center shadow-xs">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 flex items-center justify-center mb-4">
              <Heart className="w-6 h-6 text-rose-500" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t.wishlist.emptyTitle}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              {t.wishlist.emptyDesc}
            </p>
            <button
              type="button"
              onClick={() => setSelectedCategory('All')}
              className="mt-5 px-5 py-2.5 bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-800 dark:hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors shadow-xs cursor-pointer"
            >
              {t.wishlist.showAllPackages}
            </button>
          </div>
        ) : (
          /* Packages Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredPackages.map((pkg) => {
              const isSaved = wishlistIds.includes(pkg.id);
              const userVote = userRatings[pkg.id];
              const hoveredStar = hoveredStarByPkg[pkg.id] ?? null;
              const displayedStarFill =
                hoveredStar ?? (typeof userVote === 'number' ? userVote : Math.round(pkg.rating));

              return (
                <div
                  key={pkg.id}
                  className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
                >
                  <div>
                    <div className="relative aspect-16/10 overflow-hidden bg-slate-900">
                      <img
                        src={pkg.image}
                        alt={pkg.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute top-3 left-3 bg-slate-950/75 backdrop-blur-md px-2.5 py-1 rounded text-xs font-semibold text-white border border-white/10">
                        {pkg.cityName}
                      </div>
                      <div className="absolute bottom-3 left-3 bg-emerald-950/85 backdrop-blur-md text-emerald-200 px-2.5 py-1 rounded text-xs font-semibold border border-emerald-400/20">
                        {pkg.nightsCount
                          ? `${pkg.durationDays} ${t.destinations.durationDays} / ${pkg.nightsCount} ${t.packages.nightsLabel}`
                          : `${pkg.durationDays} ${t.packages.daysTour}`}
                      </div>

                      {/* Prominent Average Rating Badge */}
                      <div
                        aria-label={`${pkg.rating.toFixed(2)} / 5 (${pkg.reviewCount} ${t.packages.reviews})`}
                        className="absolute bottom-3 right-3 bg-slate-950/85 backdrop-blur-md px-2.5 py-1 rounded-lg border border-amber-400/30 flex items-center gap-1.5 text-white shadow-sm"
                      >
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
                        <span className="text-xs font-extrabold tabular-nums">{pkg.rating.toFixed(2)}</span>
                        <span className="text-[11px] text-slate-300 font-medium tabular-nums">({pkg.reviewCount})</span>
                      </div>

                      {/* Watch Price Drops & Status Bell + Wishlist Toggle */}
                      <div className="absolute top-3 right-3 flex items-center gap-2 z-10">
                        <button
                          type="button"
                          onClick={() => void toggleWatchPackage(pkg.id)}
                          aria-pressed={watchedPackageIds.includes(pkg.id)}
                          aria-label={
                            watchedPackageIds.includes(pkg.id)
                              ? `Watching price drops for ${pkg.title}`
                              : `Notify me of price drops for ${pkg.title}`
                          }
                          title={
                            watchedPackageIds.includes(pkg.id)
                              ? 'Push alerts active for this package'
                              : 'Alert me on price drops & status updates'
                          }
                          className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-md border transition-all duration-150 active:scale-90 cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                            watchedPackageIds.includes(pkg.id)
                              ? 'bg-emerald-600/95 border-emerald-400 text-white'
                              : 'bg-slate-950/60 hover:bg-slate-950/85 border-white/20 text-white hover:text-emerald-300'
                          }`}
                        >
                          {watchedPackageIds.includes(pkg.id) ? (
                            <BellRing className="w-4 h-4 text-white" />
                          ) : (
                            <Bell className="w-4 h-4 text-current" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleHeartClick(pkg)}
                          aria-pressed={isSaved}
                          aria-label={
                            isSaved
                              ? `${t.wishlist.removeFromWishlist}: ${pkg.title}`
                              : `${t.wishlist.addToWishlist}: ${pkg.title}`
                          }
                          title={isSaved ? t.wishlist.removeFromWishlist : t.wishlist.addToWishlist}
                          className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-md border transition-all duration-150 active:scale-90 cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                            isSaved
                              ? 'bg-white/95 dark:bg-slate-900/95 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400'
                              : 'bg-slate-950/60 hover:bg-slate-950/85 border-white/20 text-white hover:text-rose-300'
                          }`}
                        >
                          <Heart
                            className={`w-5 h-5 transition-transform duration-150 ${
                              isSaved
                                ? 'fill-rose-500 text-rose-500 scale-110'
                                : 'text-current'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="p-6">
                      {/* Prominent Average Rating & Interactive Star Voting */}
                      <div className="mb-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums leading-none">
                              {pkg.rating.toFixed(2)}
                            </span>
                            <div
                              role="group"
                              aria-label={`${t.packages.rateTour}: ${pkg.title}`}
                              onMouseLeave={() =>
                                setHoveredStarByPkg((prev) => ({ ...prev, [pkg.id]: null }))
                              }
                              className="inline-flex items-center gap-0.5"
                            >
                              {[1, 2, 3, 4, 5].map((starValue) => {
                                const isActive = starValue <= displayedStarFill;
                                const isUserOrHover =
                                  hoveredStar !== null || typeof userVote === 'number';
                                return (
                                  <button
                                    key={starValue}
                                    type="button"
                                    onMouseEnter={() =>
                                      setHoveredStarByPkg((prev) => ({
                                        ...prev,
                                        [pkg.id]: starValue,
                                      }))
                                    }
                                    onFocus={() =>
                                      setHoveredStarByPkg((prev) => ({
                                        ...prev,
                                        [pkg.id]: starValue,
                                      }))
                                    }
                                    onBlur={() =>
                                      setHoveredStarByPkg((prev) => ({ ...prev, [pkg.id]: null }))
                                    }
                                    onClick={() => handleStarVote(pkg.id, starValue)}
                                    aria-label={`${starValue} / 5 — ${pkg.title}`}
                                    aria-pressed={userVote === starValue}
                                    className="p-0.5 rounded transition-transform duration-100 hover:scale-125 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                                  >
                                    <Star
                                      className={`w-4 h-4 transition-colors ${
                                        isActive
                                          ? isUserOrHover
                                            ? 'fill-amber-400 text-amber-400'
                                            : 'fill-amber-500 text-amber-500'
                                          : 'text-slate-300 dark:text-slate-600'
                                      }`}
                                    />
                                  </button>
                                );
                              })}
                            </div>
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                              ({pkg.reviewCount} {t.packages.reviews})
                            </span>
                          </div>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {pkg.category}
                          </span>
                        </div>

                        <div className="mt-1.5 flex items-center justify-between text-[11px] min-h-[16px]">
                          {hoveredStar !== null ? (
                            <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                              {hoveredStar}/5 · {t.packages.rateTour}
                            </span>
                          ) : typeof userVote === 'number' ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {t.packages.youRated}: {userVote}/5
                              {recentlyRatedPkgId === pkg.id && ` · ${t.packages.ratingSaved}`}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              {t.packages.rateTour}
                            </span>
                          )}
                        </div>
                      </div>

                      <h3 className="text-lg font-bold text-slate-900 dark:text-white leading-snug mb-2 line-clamp-2">
                        {pkg.title}
                      </h3>

                      {(pkg.mealPlan || pkg.badge) && (
                        <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                          {pkg.badge && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                              {pkg.badge}
                            </span>
                          )}
                          {pkg.mealPlan && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                              {pkg.mealPlan}
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-slate-600 dark:text-slate-300 text-xs sm:text-sm leading-relaxed mb-4 line-clamp-2">
                        {pkg.description}
                      </p>

                      <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800 mb-4">
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                          {t.packages.inclusionsTitle}
                        </span>
                        {pkg.inclusions.slice(0, 3).map((item, idx) => (
                          <div key={idx} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Package Footer & Pricing */}
                  <div className="p-6 pt-0 bg-white dark:bg-slate-900">
                    {pkg.genderPricing ? (
                      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 mb-4 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{t.packages.perPerson}</span>
                          <span>USD Tariff</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                              {t.packages.maleRate}
                            </span>
                            <span className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums block">
                              {formatUsdPrice(pkg.genderPricing.maleUSD, currentCurrency)}
                            </span>
                            {currentCurrency !== 'USD' && (
                              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold tabular-nums block">
                                (${pkg.genderPricing.maleUSD.toLocaleString()} USD)
                              </span>
                            )}
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums block mt-0.5">
                              {t.packages.deposit30}: {formatUsdPrice(pkg.genderPricing.maleUSD * 0.3, currentCurrency)}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                              {t.packages.femaleRate}
                            </span>
                            <span className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums block">
                              {formatUsdPrice(pkg.genderPricing.femaleUSD, currentCurrency)}
                            </span>
                            {currentCurrency !== 'USD' && (
                              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold tabular-nums block">
                                (${pkg.genderPricing.femaleUSD.toLocaleString()} USD)
                              </span>
                            )}
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums block mt-0.5">
                              {t.packages.deposit30}: {formatUsdPrice(pkg.genderPricing.femaleUSD * 0.3, currentCurrency)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 mb-4">
                        <div>
                          <span className="text-xs text-slate-500 dark:text-slate-400 block">
                            {pkg.pricingNote || t.packages.perPerson}
                          </span>
                          <span className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                            {pkg.fixedUsdPrice
                              ? formatUsdPrice(pkg.fixedUsdPrice, currentCurrency)
                              : pkg.fixedEurPrice
                              ? formatEurPrice(pkg.fixedEurPrice, currentCurrency)
                              : formatPrice(pkg.pricePerPersonKES, currentCurrency)}
                          </span>
                          {pkg.fixedUsdPrice && currentCurrency !== 'USD' && (
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold block tabular-nums">
                              (${pkg.fixedUsdPrice.toLocaleString()} USD)
                            </span>
                          )}
                          {pkg.fixedEurPrice && currentCurrency !== 'EUR' && (
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold block tabular-nums">
                              (€{pkg.fixedEurPrice.toLocaleString()} EUR)
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="text-xs text-slate-400 dark:text-slate-500 block">{t.packages.deposit30}</span>
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {pkg.fixedUsdPrice
                              ? formatUsdPrice(pkg.fixedUsdPrice * 0.3, currentCurrency)
                              : pkg.fixedEurPrice
                              ? formatEurPrice(pkg.fixedEurPrice * 0.3, currentCurrency)
                              : formatPrice(Math.round(pkg.pricePerPersonKES * 0.3), currentCurrency)}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => onViewItinerary && onViewItinerary(pkg)}
                          className="py-2.5 px-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1"
                        >
                          <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="truncate">{t.wishlist.viewItinerary}</span>
                        </button>
                        {(() => {
                          const isThisPkg = activeTrack?.id === `pkg-${pkg.id}`;
                          const isPkgPlaying = isThisPkg && isPlaying;
                          const isPkgLoading = isThisPkg && isLoading;
                          return (
                            <button
                              type="button"
                              onClick={() => void playPackage(pkg, true)}
                              aria-label={`Listen to ${pkg.title}`}
                              className={`py-2.5 px-2.5 font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1 border ${
                                isPkgPlaying
                                  ? 'bg-emerald-600 text-white border-emerald-500'
                                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border-transparent'
                              }`}
                            >
                              {isPkgLoading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : isPkgPlaying ? (
                                <Pause className="w-3.5 h-3.5 fill-current shrink-0" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                              <span>{isPkgPlaying ? 'Pause' : 'Listen'}</span>
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => handleShareClick(pkg)}
                          aria-label={`${t.packages.share} ${pkg.title}`}
                          className={`py-2.5 px-2.5 font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1 border ${
                            copiedPackageId === pkg.id
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                              : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border-transparent'
                          }`}
                        >
                          {copiedPackageId === pkg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>{t.packages.linkCopied}</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>{t.packages.share}</span>
                            </>
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onBookPackage(pkg)}
                        className="w-full py-2.5 px-3 bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-800 dark:hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.packages.reservePackage}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Link Copied! Toast Notification */}
      {shareToastTitle && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white border border-emerald-500/40 shadow-xl flex items-center gap-2.5 text-xs font-semibold"
        >
          <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" />
          </span>
          <span className="font-bold text-emerald-400 shrink-0">{t.packages.linkCopied}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="text-slate-200 truncate max-w-[180px] sm:max-w-xs">
            {shareToastTitle}
          </span>
        </div>
      )}
    </section>
  );
};
