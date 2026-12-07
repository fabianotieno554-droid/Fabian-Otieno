import React, { useEffect } from 'react';
import { TourPackage, Currency } from '../types/tour';
import { useLanguage } from '../context/LanguageContext';
import { useCurrency } from '../context/CurrencyContext';
import { X, Heart, Trash2, Calendar, Clock, Star, Compass } from 'lucide-react';
import { OFFICIAL_PAYBILL_NUMBER, OFFICIAL_ACCOUNT_NUMBER } from '../data/toursData';

interface WishlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  packages: TourPackage[];
  wishlistIds: string[];
  currentCurrency: Currency;
  onRemovePackage: (packageId: string) => void;
  onClearWishlist: () => void;
  onBookPackage: (pkg: TourPackage) => void;
  onViewItinerary: (pkg: TourPackage) => void;
}

export const WishlistModal: React.FC<WishlistModalProps> = ({
  isOpen,
  onClose,
  packages,
  wishlistIds,
  currentCurrency,
  onRemovePackage,
  onClearWishlist,
  onBookPackage,
  onViewItinerary,
}) => {
  const { t } = useLanguage();
  const { formatPrice, formatUsdPrice, formatEurPrice } = useCurrency();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Preserve the user's wishlist save order
  const savedPackages = wishlistIds
    .map((id) => packages.find((pkg) => pkg.id === id))
    .filter((pkg): pkg is TourPackage => Boolean(pkg));

  const countText =
    savedPackages.length === 1
      ? `1 ${t.wishlist.savedCountSingular}`
      : `${savedPackages.length} ${t.wishlist.savedCountPlural}`;

  const handleBrowsePackages = () => {
    onClose();
    const el = document.getElementById('packages');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wishlist-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 relative flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/80 dark:bg-slate-900">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70 flex items-center justify-center shrink-0 mt-0.5">
              <Heart className="w-5 h-5 text-rose-600 dark:text-rose-400 fill-rose-500" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2
                  id="wishlist-modal-title"
                  className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight"
                >
                  {t.wishlist.modalTitle}
                </h2>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  ({countText})
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.wishlist.modalSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {savedPackages.length > 0 && (
              <button
                type="button"
                onClick={onClearWishlist}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
              >
                {t.wishlist.clearAll}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-full transition-colors cursor-pointer"
              aria-label={t.modals.close}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {savedPackages.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center mb-4">
                <Heart className="w-7 h-7 text-slate-400 dark:text-slate-500" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {t.wishlist.emptyTitle}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto mt-1.5 leading-relaxed">
                {t.wishlist.emptyDesc}
              </p>
              <button
                type="button"
                onClick={handleBrowsePackages}
                className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-800 dark:hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors shadow-xs cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>{t.wishlist.browsePackages}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {savedPackages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 flex flex-col sm:flex-row gap-4 transition-colors"
                >
                  <div className="w-full sm:w-36 aspect-16/10 sm:aspect-square sm:h-32 rounded-xl overflow-hidden bg-slate-900 shrink-0">
                    <img
                      src={pkg.image}
                      alt={pkg.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider mb-1">
                            <span>{pkg.cityName}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {pkg.nightsCount
                                ? `${pkg.durationDays} ${t.destinations.durationDays} / ${pkg.nightsCount} ${t.packages.nightsLabel}`
                                : `${pkg.durationDays} ${t.packages.daysTour}`}
                            </span>
                            {pkg.mealPlan && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{pkg.mealPlan}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 tabular-nums">
                              <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                              {pkg.rating.toFixed(2)} ({pkg.reviewCount})
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                            {pkg.title}
                          </h3>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemovePackage(pkg.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors shrink-0 cursor-pointer"
                          aria-label={`${t.wishlist.removeFromWishlist}: ${pkg.title}`}
                          title={t.wishlist.removeFromWishlist}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                        {pkg.description}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-2 border-t border-slate-200/80 dark:border-slate-700/70">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          {t.packages.perPerson}
                        </span>
                        {pkg.genderPricing ? (
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                            {t.packages.maleRate}: {formatUsdPrice(pkg.genderPricing.maleUSD, currentCurrency)} · {t.packages.femaleRate}: {formatUsdPrice(pkg.genderPricing.femaleUSD, currentCurrency)}
                          </div>
                        ) : (
                          <>
                            <span className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {pkg.fixedUsdPrice
                                ? formatUsdPrice(pkg.fixedUsdPrice, currentCurrency)
                                : pkg.fixedEurPrice
                                ? formatEurPrice(pkg.fixedEurPrice, currentCurrency)
                                : formatPrice(pkg.pricePerPersonKES, currentCurrency)}
                            </span>
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold ml-2 tabular-nums">
                              ({t.packages.deposit30}:{' '}
                              {pkg.fixedUsdPrice
                                ? formatUsdPrice(pkg.fixedUsdPrice * 0.3, currentCurrency)
                                : pkg.fixedEurPrice
                                ? formatEurPrice(pkg.fixedEurPrice * 0.3, currentCurrency)
                                : formatPrice(Math.round(pkg.pricePerPersonKES * 0.3), currentCurrency)}
                              )
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onViewItinerary(pkg);
                          }}
                          className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-bold rounded-xl text-xs transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>{t.wishlist.viewItinerary}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onBookPackage(pkg);
                          }}
                          className="px-3.5 py-2 bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-800 dark:hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition-colors shadow-xs cursor-pointer flex items-center gap-1.5"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>{t.wishlist.reserveNow}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.wishlist.offlineReadyNote} · Paybill {OFFICIAL_PAYBILL_NUMBER} · Acc {OFFICIAL_ACCOUNT_NUMBER}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-xl text-xs transition-colors cursor-pointer"
          >
            {t.modals.close}
          </button>
        </div>
      </div>
    </div>
  );
};
