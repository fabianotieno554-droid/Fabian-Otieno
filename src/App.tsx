/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { SideScrollDestinations } from './components/SideScrollDestinations';
import { CityDestinations } from './components/CityDestinations';
import { TourPackages } from './components/TourPackages';
import { TravelVideoShowcase } from './components/TravelVideoShowcase';
import { PaybillSection } from './components/PaybillSection';
import { TravelJournals } from './components/TravelJournals';
import { ReviewsAndFaq } from './components/ReviewsAndFaq';
import { LocationTravelTips } from './components/LocationTravelTips';
import { FacebookCommunitySection } from './components/FacebookCommunitySection';
import { Footer } from './components/Footer';
import { BookingModal } from './components/BookingModal';
import { CityDetailsModal } from './components/CityDetailsModal';
import { ReceiptModal } from './components/ReceiptModal';
import { QrCodeModal, QrTabType } from './components/QrCodeModal';
import { WhatsAppFloatingButton } from './components/WhatsAppFloatingButton';
import { AiChatAgent } from './components/AiChatAgent';
import { TravelerProfileModal } from './components/TravelerProfileModal';
import { WishlistModal } from './components/WishlistModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AccountSecurityModal, AccountSecurityTab } from './components/AccountSecurityModal';
import { SettingsSidePanel } from './components/SettingsSidePanel';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { AudioWelcomeWidget } from './components/AudioWelcomeWidget';
import { useWishlist } from './hooks/useWishlist';
import { usePackageRatings } from './hooks/usePackageRatings';
import { useCurrency } from './context/CurrencyContext';
import { useAuth } from './context/AuthContext';
import { useNotifications } from './context/NotificationContext';
import { initOfflineStorage, getLatestOfflineReceipt } from './utils/offlineStorage';
import { CITIES_DATA, TOUR_PACKAGES, SIDE_SCROLL_PACKAGES } from './data/toursData';
import { CityDestination, TourPackage, BookingSubmission } from './types/tour';

export default function App() {
  const { currentCurrency, setCurrentCurrency } = useCurrency();
  const [selectedCityFilter, setSelectedCityFilter] = useState<string>('all');
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrInitialTab, setQrInitialTab] = useState<QrTabType>('mpesa');
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const handleOpenQrModal = (tab: QrTabType = 'mpesa') => {
    setQrInitialTab(tab);
    setQrModalOpen(true);
  };
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountInitialTab, setAccountInitialTab] = useState<AccountSecurityTab>('security');
  const [settingsPanelOpen, setSettingsPanelOpen] = useState(false);
  const [wishlistModalOpen, setWishlistModalOpen] = useState(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [selectedCityForDetails, setSelectedCityForDetails] = useState<CityDestination | null>(null);
  const [preselectedPackage, setPreselectedPackage] = useState<TourPackage | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingSubmission | null>(null);
  const {
    wishlistIds,
    wishlistCount,
    toggleWishlist,
    removeFromWishlist,
    clearWishlist,
  } = useWishlist();
  const { userVotes, ratePackage, getRatedPackage } = usePackageRatings();
  const { applyPackageOverrides, saveBooking } = useAuth();
  const { setOnSelectNotificationTarget } = useNotifications();

  const ratedPackages = useMemo(
    () => applyPackageOverrides(TOUR_PACKAGES).map(getRatedPackage),
    [applyPackageOverrides, getRatedPackage]
  );

  const ratedSideScrollPackages = useMemo(
    () => applyPackageOverrides(SIDE_SCROLL_PACKAGES).map(getRatedPackage),
    [applyPackageOverrides, getRatedPackage]
  );

  useEffect(() => {
    setOnSelectNotificationTarget((item) => {
      if (item.packageId) {
        const matched =
          ratedPackages.find((p) => p.id === item.packageId) ||
          ratedSideScrollPackages.find((p) => p.id === item.packageId);
        if (matched) {
          setPreselectedPackage(matched);
          setBookingModalOpen(true);
          return;
        }
      }
      document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth' });
    });
    return () => setOnSelectNotificationTarget(undefined);
  }, [ratedPackages, ratedSideScrollPackages, setOnSelectNotificationTarget]);

  // Initialize PWA offline cache & support direct booking links (?book=<packageId>)
  useEffect(() => {
    initOfflineStorage();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const bookPkgId = params.get('book');
      if (bookPkgId) {
        const matched = TOUR_PACKAGES.find((p) => p.id === bookPkgId);
        if (matched) {
          setPreselectedPackage(matched);
          setBookingModalOpen(true);
        }
      }
    }
  }, []);

  // Search filter handler from hero
  const handleHeroSearch = (cityId: string) => {
    setSelectedCityFilter(cityId);
  };

  // Open booking modal with default or selected tour
  const handleOpenBooking = () => {
    setPreselectedPackage(null);
    setBookingModalOpen(true);
  };

  // User clicks "Book Trip" on a city card
  const handleBookCity = (city: CityDestination) => {
    const matchingPkg =
      ratedPackages.find((p) => p.cityId === city.id) || ratedPackages[0];
    setPreselectedPackage(matchingPkg);
    setBookingModalOpen(true);
  };

  // User clicks "Reserve Package With M-Pesa" on a package card
  const handleBookPackage = (pkg: TourPackage) => {
    setPreselectedPackage(pkg);
    setBookingModalOpen(true);
  };

  // User clicks "View Itinerary" on a package card
  const handleViewPackageItinerary = (pkg: TourPackage) => {
    const matchingCity =
      CITIES_DATA.find((c) => c.id === pkg.cityId) ||
      CITIES_DATA.find((c) => pkg.cityName.toLowerCase().includes(c.name.toLowerCase())) ||
      CITIES_DATA[0];
    setSelectedCityForDetails(matchingCity);
  };

  // User verifies an M-Pesa code in the Paybill section
  const handleVerifyMpesaCode = (code: string, amount: number, accountName: string) => {
    const defaultPkg = ratedPackages[0];
    const newBooking: BookingSubmission = {
      id: 'SQ-' + Math.floor(100000 + Math.random() * 900000),
      fullName: accountName || 'Valued Traveler',
      email: 'guest@traveler.com',
      phone: '0752632206',
      cityId: defaultPkg.cityId,
      packageId: defaultPkg.id,
      packageName: defaultPkg.title,
      travelDate: new Date(Date.now() + 86400000 * 5).toISOString().split('T')[0],
      guestsCount: 2,
      totalAmountKES: defaultPkg.pricePerPersonKES * 2,
      depositAmountKES: amount,
      paymentType: amount >= defaultPkg.pricePerPersonKES * 2 ? 'full' : 'deposit',
      mpesaCode: code,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
    };
    void saveBooking(newBooking);
    setConfirmedBooking(newBooking);
    setReceiptModalOpen(true);
  };

  // Handle successful submission from the booking modal
  const handleBookingSubmit = (booking: BookingSubmission) => {
    void saveBooking(booking);
    setBookingModalOpen(false);
    setConfirmedBooking(booking);
    setReceiptModalOpen(true);
  };

  return (
    <div id="app-shell-root" className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans selection:bg-emerald-500 selection:text-white transition-colors duration-150">
      {/* Navigation */}
      <Navbar
        currentCurrency={currentCurrency}
        onCurrencyChange={setCurrentCurrency}
        onOpenBooking={handleOpenBooking}
        onOpenQrModal={() => handleOpenQrModal('mpesa')}
        onOpenProfile={() => setProfileModalOpen(true)}
        onOpenAccount={() => {
          setAccountInitialTab('security');
          setAccountModalOpen(true);
        }}
        onOpenSettings={() => setSettingsPanelOpen(true)}
        wishlistCount={wishlistCount}
        onOpenWishlist={() => setWishlistModalOpen(true)}
      />

      {/* Main Content */}
      <main className="flex-1">
        {/* Hero with Paybill quick badge & search bar */}
        <Hero
          onSearch={handleHeroSearch}
          onOpenBooking={handleOpenBooking}
          activeCityFilter={selectedCityFilter}
        />

        {/* Horizontal Side-Scrolling Bar for Featured Global Travel Destinations */}
        <SideScrollDestinations
          packages={ratedSideScrollPackages}
          currentCurrency={currentCurrency}
          onBookPackage={handleBookPackage}
        />

        {/* Featured City Destinations with High-Res Photography */}
        <CityDestinations
          cities={CITIES_DATA}
          currentCurrency={currentCurrency}
          selectedFilter={selectedCityFilter}
          onFilterChange={setSelectedCityFilter}
          onSelectCity={(city) => setSelectedCityForDetails(city)}
          onBookCity={handleBookCity}
        />

        {/* Curated Tour Packages */}
        <TourPackages
          packages={ratedPackages}
          currentCurrency={currentCurrency}
          wishlistIds={wishlistIds}
          onToggleWishlist={toggleWishlist}
          onOpenWishlist={() => setWishlistModalOpen(true)}
          onBookPackage={handleBookPackage}
          onViewItinerary={handleViewPackageItinerary}
          userRatings={userVotes}
          onRatePackage={ratePackage}
        />

        {/* Short Tour and Travel Video Showcase: Cities, Hotels & Safari Lodges, Game Parks */}
        <TravelVideoShowcase
          onSelectPackage={(pkgId) => {
            const pkg = ratedPackages.find((p) => p.id === pkgId);
            if (pkg) handleBookPackage(pkg);
          }}
        />

        {/* Paybill 714777 (Account 0141784700) & Lipa Na M-Pesa Interactive Guide & Calculator */}
        <PaybillSection
          currentCurrency={currentCurrency}
          packages={ratedPackages}
          onVerifyCode={handleVerifyMpesaCode}
          onStartBookingWithPackage={(pkgId) => {
            const pkg = ratedPackages.find((p) => p.id === pkgId);
            if (pkg) handleBookPackage(pkg);
          }}
          onOpenQrModal={() => handleOpenQrModal('mpesa')}
        />

        {/* Facebook Page & Community Hub */}
        <FacebookCommunitySection
          onOpenBooking={handleOpenBooking}
          onOpenFacebookQr={() => handleOpenQrModal('facebook')}
        />

        {/* Editorial Travel Journals & Past Explorer Stories */}
        <TravelJournals
          onBookPackageById={(pkgId) => {
            const pkg = ratedPackages.find((p) => p.id === pkgId);
            if (pkg) handleBookPackage(pkg);
          }}
        />

        {/* Traveler Reviews & FAQs Accordion */}
        <ReviewsAndFaq />

        {/* Dynamic Location-Specific Travel Tips (Best Time to Visit, Local Etiquette, Currency, Packing, Safety) */}
        <LocationTravelTips
          currentFilter={selectedCityFilter}
          onFilterChange={setSelectedCityFilter}
        />
      </main>

      {/* Footer */}
      <Footer
        onOpenProfile={() => setProfileModalOpen(true)}
        onOpenFacebookQr={() => handleOpenQrModal('facebook')}
        onOpenSettings={() => setSettingsPanelOpen(true)}
      />

      {/* Interactive Modals */}
      <BookingModal
        isOpen={bookingModalOpen}
        onClose={() => setBookingModalOpen(false)}
        initialPackage={preselectedPackage}
        packages={[...ratedPackages, ...ratedSideScrollPackages.filter((sp) => !ratedPackages.some((rp) => rp.id === sp.id))]}
        currentCurrency={currentCurrency}
        onBookingSubmit={handleBookingSubmit}
      />

      <CityDetailsModal
        city={selectedCityForDetails}
        packages={ratedPackages}
        currentCurrency={currentCurrency}
        onClose={() => setSelectedCityForDetails(null)}
        onBookCity={handleBookCity}
        onBookPackage={handleBookPackage}
      />

      {(confirmedBooking || receiptModalOpen) && (
        <ReceiptModal
          booking={confirmedBooking || getLatestOfflineReceipt().booking}
          onClose={() => {
            setConfirmedBooking(null);
            setReceiptModalOpen(false);
          }}
        />
      )}

      {/* Universal QR Code Hub for Visitors & Customers */}
      <QrCodeModal
        isOpen={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        initialTab={qrInitialTab}
      />

      {/* Frequent Traveler Profile & Badges Showcase Modal */}
      <TravelerProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
      />

      {/* Account, Multi-Factor Authentication & Live Updates Modal */}
      <AccountSecurityModal
        isOpen={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        initialTab={accountInitialTab}
        onOpenReceipt={(booking) => {
          setConfirmedBooking(booking);
          setReceiptModalOpen(true);
        }}
      />

      {/* Security, MFA, Password, Version, VPN, DNS & Proxy Side Panel */}
      <SettingsSidePanel
        isOpen={settingsPanelOpen}
        onClose={() => setSettingsPanelOpen(false)}
        onOpenAccountSecurity={(tab = 'security') => {
          setAccountInitialTab(tab);
          setAccountModalOpen(true);
        }}
      />

      {/* Saved Safari Wishlist Modal */}
      <WishlistModal
        isOpen={wishlistModalOpen}
        onClose={() => setWishlistModalOpen(false)}
        packages={ratedPackages}
        wishlistIds={wishlistIds}
        currentCurrency={currentCurrency}
        onRemovePackage={removeFromWishlist}
        onClearWishlist={clearWishlist}
        onBookPackage={handleBookPackage}
        onViewItinerary={handleViewPackageItinerary}
      />

      {/* Non-intrusive Offline Connectivity Indicator & Quick Voucher Shortcut */}
      <OfflineIndicator
        onOpenReceipt={() => setReceiptModalOpen(true)}
        onOpenTips={() => {
          const el = document.getElementById('travel-tips');
          el?.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      {/* Multilingual AI Concierge & Safari Guide */}
      <AiChatAgent onOpenBooking={handleOpenBooking} />

      {/* Browser Push Notifications & Live Updates Center */}
      <NotificationCenterModal
        onSelectPackageId={(pkgId) => {
          const matched =
            ratedPackages.find((p) => p.id === pkgId) ||
            ratedSideScrollPackages.find((p) => p.id === pkgId);
          if (matched) {
            handleBookPackage(matched);
          } else {
            document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth' });
          }
        }}
      />

      {/* Female Voice Welcome & Destination Package Audio Guide */}
      <AudioWelcomeWidget
        onBookCity={handleBookCity}
        onBookPackage={handleBookPackage}
      />

      {/* Floating Action Button for direct WhatsApp support */}
      <WhatsAppFloatingButton phoneNumber="254752632206" />
    </div>
  );
}
