import React, { useState } from 'react';
import { Currency } from '../types/tour';
import { Compass, Menu, X, Facebook, QrCode, Award, Heart, ShieldCheck, Bell, Settings } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useCurrency } from '../context/CurrencyContext';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { PWAInstallButton } from './PWAInstallButton';

interface NavbarProps {
  currentCurrency: Currency;
  onCurrencyChange: (c: Currency) => void;
  onOpenBooking: () => void;
  onOpenQrModal?: () => void;
  onOpenProfile?: () => void;
  onOpenAccount?: () => void;
  onOpenSettings?: () => void;
  wishlistCount?: number;
  onOpenWishlist?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentCurrency,
  onCurrencyChange,
  onOpenBooking,
  onOpenQrModal,
  onOpenProfile,
  onOpenAccount,
  onOpenSettings,
  wishlistCount = 0,
  onOpenWishlist,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { t } = useLanguage();
  const { rates } = useCurrency();
  const { user } = useAuth();
  const { unreadCount, isSubscribed, permission, openDrawer } = useNotifications();

  const getCurrencyTitle = (curr: Currency): string => {
    if (curr === 'KES') return 'Kenyan Shilling (Base currency)';
    const kesPerUnit = rates[curr] > 0 ? (1 / rates[curr]).toFixed(2) : '';
    return kesPerUnit ? `1 ${curr} ≈ KES ${kesPerUnit} (Live FX rate)` : curr;
  };

  return (
    <header className="fixed top-0 left-0 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 z-50 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4 md:gap-6">
        {/* Zone 1: Brand wordmark */}
        <a
          href="#"
          className="flex items-center gap-2 text-xl sm:text-2xl font-extrabold tracking-tight text-emerald-800 dark:text-emerald-400 whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
        >
          <Compass className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>SafariQuest</span>
        </a>

        {/* Zone 2: Nav links */}
        <nav className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <a
            href="#destinations"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
          >
            {t.nav.destinations}
          </a>
          <a
            href="#packages"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
          >
            {t.nav.packages}
          </a>
          <a
            href="#journals"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
          >
            {t.nav.journals}
          </a>
          <a
            href="#videos"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
          >
            {t.nav.videos}
          </a>
          <a
            href="#paybill"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
          >
            {t.nav.tillPayment}
          </a>
          <a
            href="#facebook-community"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <span>{t.nav.facebook}</span>
          </a>
          <a
            href="#faq"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
          >
            {t.nav.faqs}
          </a>
        </nav>

        {/* Zone 3: Controls (Language Switcher, Theme Toggle, Currency Switcher, Facebook icon, Book CTA) */}
        <div className="hidden sm:flex items-center gap-2.5 xl:gap-3 shrink-0">
          {/* Language Switcher */}
          <LanguageSwitcher variant="dropdown" />

          {/* Dark Mode Toggle */}
          <ThemeToggle />

          {/* Currency Switcher */}
          <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800 text-xs font-semibold shadow-xs">
            {(['KES', 'USD', 'EUR'] as Currency[]).map((curr) => (
              <button
                key={curr}
                type="button"
                onClick={() => onCurrencyChange(curr)}
                title={getCurrencyTitle(curr)}
                className={`px-2 py-1 rounded transition-colors whitespace-nowrap cursor-pointer ${
                  currentCurrency === curr
                    ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 font-bold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {curr}
              </button>
            ))}
          </div>

          {/* Facebook Link */}
          <a
            href="https://www.facebook.com/SafariQuestToursKe"
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-[#1877F2] dark:hover:text-[#3b82f6] transition-colors rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
            title="SafariQuest on Facebook"
            aria-label="Official Facebook Page"
          >
            <Facebook className="w-4 h-4 fill-current" />
          </a>

          {/* QR Code Scan Modal Trigger */}
          {onOpenQrModal && (
            <button
              type="button"
              onClick={onOpenQrModal}
              className="p-2 text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
              title={t.nav.scanQr}
              aria-label={t.nav.scanQr}
            >
              <QrCode className="w-4 h-4" />
            </button>
          )}

          {/* Wishlist Trigger */}
          {onOpenWishlist && (
            <button
              type="button"
              onClick={onOpenWishlist}
              className="relative p-2 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
              title={t.wishlist.navTitle}
              aria-label={`${t.wishlist.navTitle} (${wishlistCount})`}
            >
              <Heart className={`w-4 h-4 ${wishlistCount > 0 ? 'fill-rose-500 text-rose-500' : ''}`} />
              {wishlistCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                  {wishlistCount}
                </span>
              )}
            </button>
          )}

          {/* Browser Push Notifications & Live Updates Trigger */}
          <button
            type="button"
            onClick={openDrawer}
            className={`relative p-2 transition-colors rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer ${
              isSubscribed && permission === 'granted'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400'
            }`}
            title="Tour Status, Price Drops & Push Notifications"
            aria-label={`Push Notifications (${unreadCount} unread)`}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                {unreadCount}
              </span>
            )}
          </button>

          {/* Settings Side Panel Trigger */}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Settings: Security, MFA, Password, Version, VPN, DNS & Proxy"
              aria-label="Open Security and Network Settings"
            >
              <Settings className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <span className="hidden 2xl:inline">Settings</span>
            </button>
          )}

          {/* PWA In-App Install Prompt */}
          <PWAInstallButton variant="nav" />

          {/* Frequent Traveler Profile & Badges Trigger */}
          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
              title="Frequent Traveler Badges & Profile Summary"
            >
              <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span className="hidden xl:inline">Frequent Traveler</span>
            </button>
          )}

          {/* Account, MFA Security & Live Updates Trigger */}
          {onOpenAccount && (
            <button
              type="button"
              onClick={onOpenAccount}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors shadow-2xs whitespace-nowrap shrink-0 cursor-pointer ${
                user
                  ? 'text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                  : 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Account Sign In, 2FA MFA & Live Booking Updates"
            >
              <ShieldCheck
                className={`w-4 h-4 ${
                  user?.mfaEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span className="hidden xl:inline">
                {user ? user.fullName.split(' ')[0] : 'Sign In · MFA'}
              </span>
            </button>
          )}

          {/* Primary Action Button */}
          <button
            type="button"
            onClick={onOpenBooking}
            className="px-4 py-2 text-sm font-bold text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.nav.bookTour}
          </button>
        </div>

        {/* Mobile controls & hamburger */}
        <div className="flex sm:hidden items-center gap-1.5">
          <ThemeToggle />
          <LanguageSwitcher variant="dropdown" />
          {onOpenWishlist && (
            <button
              type="button"
              onClick={onOpenWishlist}
              className="relative p-2 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title={t.wishlist.navTitle}
              aria-label={`${t.wishlist.navTitle} (${wishlistCount})`}
            >
              <Heart className={`w-5 h-5 ${wishlistCount > 0 ? 'fill-rose-500 text-rose-500' : ''}`} />
              {wishlistCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                  {wishlistCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={openDrawer}
            className={`relative p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
              isSubscribed && permission === 'granted'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400'
            }`}
            title="Push Notifications"
            aria-label={`Push Notifications (${unreadCount} unread)`}
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                {unreadCount}
              </span>
            )}
          </button>
          {onOpenQrModal && (
            <button
              type="button"
              onClick={onOpenQrModal}
              className="p-2 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title={t.nav.scanQr}
              aria-label={t.nav.scanQr}
            >
              <QrCode className="w-5 h-5" />
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-2 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Settings: Security, MFA, VPN, DNS & Proxy"
              aria-label="Open Settings"
            >
              <Settings className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile drop drawer */}
      {mobileMenuOpen && (
        <div className="sm:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 space-y-4 animate-in fade-in duration-150">
          <div className="space-y-1">
            <a
              href="#destinations"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              {t.nav.destinations}
            </a>
            <a
              href="#packages"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              {t.nav.packages}
            </a>
            <a
              href="#journals"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              {t.nav.journals}
            </a>
            <a
              href="#videos"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              {t.nav.videos}
            </a>
            <a
              href="#paybill"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              {t.nav.tillPayment}
            </a>
            <a
              href="#facebook-community"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-700 dark:hover:text-blue-400"
            >
              {t.nav.facebook}
            </a>
            <a
              href="#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              {t.nav.faqs}
            </a>
          </div>

          {/* Mobile Theme Toggle Row */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">{t.nav.theme}</span>
            <ThemeToggle variant="labeled" />
          </div>

          {/* Mobile Language Switcher Row */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">{t.nav.language}</span>
            <LanguageSwitcher variant="segmented" onSelectLanguage={() => {}} />
          </div>

          {/* Mobile Currency Switcher Row */}
          <div className="pt-1 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t.nav.currency}</span>
            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800 text-xs font-semibold">
              {(['KES', 'USD', 'EUR'] as Currency[]).map((curr) => (
                <button
                  key={curr}
                  type="button"
                  onClick={() => onCurrencyChange(curr)}
                  title={getCurrencyTitle(curr)}
                  className={`px-3 py-1 rounded cursor-pointer ${
                    currentCurrency === curr
                      ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 font-bold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {curr}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile QR Code Scanner CTA */}
          {onOpenQrModal && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenQrModal();
              }}
              className="w-full py-2.5 px-3 flex items-center justify-center gap-2 rounded-lg text-sm font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              <span>{t.nav.scanQr}</span>
            </button>
          )}

          {/* Mobile Wishlist CTA */}
          {onOpenWishlist && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenWishlist();
              }}
              className="w-full py-2.5 px-3 flex items-center justify-center gap-2 rounded-lg text-sm font-semibold text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer"
            >
              <Heart className={`w-4 h-4 ${wishlistCount > 0 ? 'fill-rose-500 text-rose-500' : 'text-rose-600 dark:text-rose-400'}`} />
              <span>{t.wishlist.modalTitle} ({wishlistCount})</span>
            </button>
          )}

          {/* Mobile Frequent Traveler Profile CTA */}
          {onOpenProfile && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenProfile();
              }}
              className="w-full py-2.5 px-3 flex items-center justify-center gap-2 rounded-lg text-sm font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
            >
              <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Frequent Traveler Profile & Badges</span>
            </button>
          )}

          {/* Mobile Account & MFA CTA */}
          {onOpenAccount && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAccount();
              }}
              className="w-full py-2.5 px-3 flex items-center justify-center gap-2 rounded-lg text-sm font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>
                {user
                  ? `${user.fullName} (${user.mfaEnabled ? '2FA Protected' : 'Manage Security'})`
                  : 'Sign In · MFA Security & Booking Updates'}
              </span>
            </button>
          )}

          {/* Mobile Push Alerts CTA */}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              openDrawer();
            }}
            className="w-full py-2.5 px-3 flex items-center justify-center gap-2 rounded-lg text-sm font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>
              Push Alerts & Price Drops {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
          </button>

          {/* Mobile Settings Side Panel CTA */}
          {onOpenSettings && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenSettings();
              }}
              className="w-full py-2.5 px-3 flex items-center justify-center gap-2 rounded-lg text-sm font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <span>Settings (Security, MFA, VPN, DNS &amp; Proxy)</span>
            </button>
          )}

          {/* Mobile PWA Install */}
          <div className="pt-1 flex justify-center">
            <PWAInstallButton variant="nav" />
          </div>

          {/* Mobile Book Tour CTA */}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenBooking();
            }}
            className="w-full py-3 text-center text-sm font-bold text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 shadow-sm transition-colors cursor-pointer"
          >
            {t.nav.bookTour}
          </button>
        </div>
      )}
    </header>
  );
};
