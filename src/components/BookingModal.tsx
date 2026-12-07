import React, { useState, useEffect } from 'react';
import { CityDestination, TourPackage, Currency, BookingSubmission } from '../types/tour';
import { CITIES_DATA, TOUR_PACKAGES, OFFICIAL_PAYBILL_NUMBER, OFFICIAL_ACCOUNT_NUMBER } from '../data/toursData';
import { X, Calendar, User, Phone, Mail, Copy, Check, AlertCircle } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useCurrency } from '../context/CurrencyContext';

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCity?: CityDestination | null;
  initialPackage?: TourPackage | null;
  packages?: TourPackage[];
  currentCurrency: Currency;
  onBookingSubmit: (booking: BookingSubmission) => void;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  initialPackage,
  packages = TOUR_PACKAGES,
  currentCurrency,
  onBookingSubmit,
}) => {
  const [selectedPkgId, setSelectedPkgId] = useState<string>(
    initialPackage?.id || TOUR_PACKAGES[0].id
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [travelDate, setTravelDate] = useState(
    new Date(Date.now() + 86400000 * 7).toISOString().split('T')[0]
  );
  const [guestsCount, setGuestsCount] = useState<number>(2);
  const [maleCount, setMaleCount] = useState<number>(1);
  const [femaleCount, setFemaleCount] = useState<number>(1);
  const [paymentType, setPaymentType] = useState<'deposit' | 'full'>('deposit');
  const [mpesaCode, setMpesaCode] = useState('');
  const [notes] = useState('');
  const [copiedField, setCopiedField] = useState<'paybill' | 'account' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const { t } = useLanguage();
  const { formatPrice, formatUsdPrice, formatEurPrice, usdToKES, eurToKES } = useCurrency();

  useEffect(() => {
    if (isOpen) {
      setSelectedPkgId(initialPackage?.id || packages[0]?.id || TOUR_PACKAGES[0].id);
      setGuestsCount(initialPackage?.pricingNote?.toLowerCase().includes('couples') ? 2 : 2);
      setMaleCount(1);
      setFemaleCount(1);
      setFormError(null);
    }
  }, [isOpen, initialPackage, packages]);

  if (!isOpen) return null;

  const activePackage =
    packages.find((p) => p.id === selectedPkgId) || packages[0] || TOUR_PACKAGES[0];
  const activeCity =
    CITIES_DATA.find((c) => c.id === activePackage.cityId) || CITIES_DATA[0];

  const hasGenderPricing = Boolean(activePackage.genderPricing);
  const effectiveGuestsCount = hasGenderPricing
    ? Math.max(1, maleCount + femaleCount)
    : guestsCount;

  const totalAmountUSD = activePackage.genderPricing
    ? maleCount * activePackage.genderPricing.maleUSD +
      femaleCount * activePackage.genderPricing.femaleUSD
    : activePackage.fixedUsdPrice
    ? activePackage.fixedUsdPrice * effectiveGuestsCount
    : null;

  const totalAmountEUR =
    !activePackage.genderPricing && !activePackage.fixedUsdPrice && activePackage.fixedEurPrice
      ? activePackage.fixedEurPrice * effectiveGuestsCount
      : null;

  const totalAmountKES =
    totalAmountUSD !== null
      ? usdToKES(totalAmountUSD)
      : totalAmountEUR !== null
      ? eurToKES(totalAmountEUR)
      : activePackage.pricePerPersonKES * effectiveGuestsCount;
  const depositAmountKES = Math.round(totalAmountKES * 0.3);
  const payableAmountKES = paymentType === 'deposit' ? depositAmountKES : totalAmountKES;
  const payableAmountUSD =
    totalAmountUSD !== null
      ? paymentType === 'deposit'
        ? totalAmountUSD * 0.3
        : totalAmountUSD
      : null;
  const payableAmountEUR =
    totalAmountEUR !== null
      ? paymentType === 'deposit'
        ? totalAmountEUR * 0.3
        : totalAmountEUR
      : null;

  const handleCopy = (value: string, field: 'paybill' | 'account') => {
    navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim() || !email.trim()) {
      setFormError('Please fill in your full name, phone number, and email address.');
      return;
    }
    setFormError(null);

    const travelerBreakdown = activePackage.genderPricing
      ? [
          maleCount > 0 ? `${maleCount} Male ($${activePackage.genderPricing.maleUSD.toLocaleString()} USD)` : null,
          femaleCount > 0 ? `${femaleCount} Female ($${activePackage.genderPricing.femaleUSD.toLocaleString()} USD)` : null,
        ]
          .filter(Boolean)
          .join(', ')
      : undefined;

    const booking: BookingSubmission = {
      id: 'SQ-' + Math.floor(100000 + Math.random() * 900000),
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      cityId: activeCity.id,
      packageId: activePackage.id,
      packageName: activePackage.title,
      travelDate,
      guestsCount: effectiveGuestsCount,
      travelerBreakdown,
      totalAmountKES,
      depositAmountKES,
      paymentType,
      mpesaCode: mpesaCode.trim().toUpperCase() || undefined,
      status: mpesaCode.trim() ? 'confirmed' : 'pending_verification',
      createdAt: new Date().toISOString(),
      notes,
    };

    onBookingSubmit(booking);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 relative my-8 animate-fadeIn">
        {/* Header */}
        <div className="bg-slate-900 dark:bg-slate-950 text-white p-6 flex items-center justify-between border-b border-slate-800">
          <div>
            <span className="text-xs font-semibold text-emerald-400 uppercase tracking-widest block">
              {t.modals.bookSubtitle}
            </span>
            <h3 className="text-xl font-bold mt-1">{t.modals.bookTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-white/10 rounded-full text-slate-400 hover:text-white transition cursor-pointer"
            aria-label={t.modals.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
          {/* Paybill & Account Reminder Banner */}
          <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-950 dark:text-emerald-200">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <span className="font-semibold text-slate-600 dark:text-slate-300 block">Safaricom Paybill:</span>
                <strong className="text-base text-emerald-800 dark:text-emerald-400 font-mono tracking-wider font-extrabold">
                  {OFFICIAL_PAYBILL_NUMBER}
                </strong>
              </div>
              <div>
                <span className="font-semibold text-slate-600 dark:text-slate-300 block">Account Number:</span>
                <strong className="text-base text-emerald-800 dark:text-emerald-400 font-mono tracking-wider font-extrabold">
                  {OFFICIAL_ACCOUNT_NUMBER}
                </strong>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block sm:w-full">
                Lipa Na M-Pesa · Paybill
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleCopy(OFFICIAL_PAYBILL_NUMBER, 'paybill')}
                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                {copiedField === 'paybill' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedField === 'paybill' ? 'Copied' : 'Copy Paybill'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy(OFFICIAL_ACCOUNT_NUMBER, 'account')}
                className="px-3 py-1.5 bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-lg font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                {copiedField === 'account' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedField === 'account' ? 'Copied' : 'Copy Acc'}</span>
              </button>
            </div>
          </div>

          {/* Tour Selection */}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
              {t.modals.selectTour}
            </label>
            <select
              value={selectedPkgId}
              onChange={(e) => setSelectedPkgId(e.target.value)}
              className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {packages.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {pkg.cityName} — {pkg.title} ({pkg.nightsCount ? `${pkg.durationDays} Days / ${pkg.nightsCount} Nights` : `${pkg.durationDays} Days`}{pkg.mealPlan ? ` · ${pkg.mealPlan}` : ''})
                </option>
              ))}
            </select>
            {(activePackage.mealPlan || activePackage.pricingNote) && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                {activePackage.mealPlan && (
                  <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800">
                    {activePackage.mealPlan}
                  </span>
                )}
                {activePackage.pricingNote && (
                  <span className="px-2.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                    {activePackage.pricingNote}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* User Details: Name & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                {t.modals.fullName}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Grace Wambui"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                {t.modals.phone}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0712 345 678"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-slate-400"
                />
              </div>
            </div>
          </div>

          {/* Email & Travel Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                {t.modals.email}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="grace@example.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                {t.modals.date}
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="date"
                  required
                  value={travelDate}
                  onChange={(e) => setTravelDate(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Guests Count & Payment Split */}
          {activePackage.genderPricing ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                    Male Travelers (${activePackage.genderPricing.maleUSD.toLocaleString()} USD / person)
                  </label>
                  <select
                    value={maleCount}
                    onChange={(e) => {
                      const nextMale = Number(e.target.value);
                      if (nextMale === 0 && femaleCount === 0) {
                        setFemaleCount(1);
                      }
                      setMaleCount(nextMale);
                    }}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {[0, 1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                      <option key={n} value={n}>
                        {n} Male {n === 1 ? 'Traveler' : 'Travelers'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                    Female Travelers (${activePackage.genderPricing.femaleUSD.toLocaleString()} USD / person)
                  </label>
                  <select
                    value={femaleCount}
                    onChange={(e) => {
                      const nextFemale = Number(e.target.value);
                      if (nextFemale === 0 && maleCount === 0) {
                        setMaleCount(1);
                      }
                      setFemaleCount(nextFemale);
                    }}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {[0, 1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                      <option key={n} value={n}>
                        {n} Female {n === 1 ? 'Traveler' : 'Travelers'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  {t.modals.paymentType}
                </label>
                <select
                  value={paymentType}
                  onChange={(e) => setPaymentType(e.target.value as 'deposit' | 'full')}
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="deposit">30% Reservation Deposit</option>
                  <option value="full">100% Full Payment</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  {t.modals.guests}
                </label>
                <select
                  value={guestsCount}
                  onChange={(e) => setGuestsCount(Number(e.target.value))}
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'Guest' : 'Guests'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  {t.modals.paymentType}
                </label>
                <select
                  value={paymentType}
                  onChange={(e) => setPaymentType(e.target.value as 'deposit' | 'full')}
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="deposit">30% Reservation Deposit</option>
                  <option value="full">100% Full Payment</option>
                </select>
              </div>
            </div>
          )}

          {/* M-Pesa Code */}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
              {t.modals.mpesaCode}
            </label>
            <input
              type="text"
              value={mpesaCode}
              onChange={(e) => setMpesaCode(e.target.value)}
              placeholder="e.g. QKH7129XYZ"
              className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono uppercase tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-slate-400"
            />
          </div>

          {formError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Pricing Summary */}
          <div className="bg-slate-50 dark:bg-slate-800/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold block">
                {paymentType === 'deposit' ? t.modals.depositPayable : t.modals.totalPrice}
              </span>
              <div className="text-xl font-black text-emerald-800 dark:text-emerald-400 tabular-nums flex flex-wrap items-baseline gap-2">
                <span>KES {payableAmountKES.toLocaleString()}</span>
                {currentCurrency !== 'KES' && (
                  <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    ({payableAmountUSD !== null
                      ? formatUsdPrice(payableAmountUSD, currentCurrency)
                      : payableAmountEUR !== null
                      ? formatEurPrice(payableAmountEUR, currentCurrency)
                      : formatPrice(payableAmountKES, currentCurrency)})
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Total: KES {totalAmountKES.toLocaleString()}
                {totalAmountUSD !== null
                  ? ` (${formatUsdPrice(totalAmountUSD, currentCurrency === 'KES' ? 'USD' : currentCurrency)})`
                  : totalAmountEUR !== null
                  ? ` (${formatEurPrice(totalAmountEUR, currentCurrency === 'KES' ? 'EUR' : currentCurrency)})`
                  : currentCurrency !== 'KES'
                  ? ` (${formatPrice(totalAmountKES, currentCurrency)})`
                  : ''}{' '}
                · {effectiveGuestsCount} {effectiveGuestsCount === 1 ? 'traveler' : 'travelers'}
              </div>
            </div>

            <button
              type="submit"
              className="px-6 py-3 bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-800 dark:hover:bg-emerald-500 text-white font-bold rounded-xl text-sm transition shadow-sm cursor-pointer whitespace-nowrap"
            >
              {t.modals.confirmBooking}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
