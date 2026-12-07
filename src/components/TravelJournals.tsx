import React, { useState, useEffect } from 'react';
import {
  TRAVEL_JOURNALS,
  TravelJournalPost,
  JournalCategory,
} from '../data/travelJournalsData';
import {
  BookOpen,
  ArrowRight,
  Clock,
  MapPin,
  X,
  Bookmark,
  Calendar,
  Share2,
  Check,
  Compass,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface TravelJournalsProps {
  onBookPackageById?: (packageId: string) => void;
}

const JOURNAL_BOOKMARKS_KEY = 'safariquest_journal_bookmarks_v1';

export const TravelJournals: React.FC<TravelJournalsProps> = ({ onBookPackageById }) => {
  const { t } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<'All' | JournalCategory | 'Saved'>('All');
  const [activeJournal, setActiveJournal] = useState<TravelJournalPost | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(JOURNAL_BOOKMARKS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(JOURNAL_BOOKMARKS_KEY, JSON.stringify(bookmarkedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [bookmarkedIds]);

  // Support deep linking via ?journal=<slug>
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('journal');
    if (slug) {
      const found = TRAVEL_JOURNALS.find((j) => j.slug === slug);
      if (found) setActiveJournal(found);
    }
  }, []);

  // Close reader modal on Escape
  useEffect(() => {
    if (!activeJournal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveJournal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeJournal]);

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 2400);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  const toggleBookmark = (id: string) => {
    setBookmarkedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleShareStory = async (journal: TravelJournalPost) => {
    const url =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}/?journal=${encodeURIComponent(journal.slug)}#journals`
        : `#journals`;

    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = url;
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
      setCopiedId(journal.id);
    }
  };

  const categories: Array<{ key: 'All' | JournalCategory | 'Saved'; label: string }> = [
    { key: 'All', label: t.journals.allStories },
    { key: 'Big Five Safari', label: t.packages.bigFiveSafari },
    { key: 'City Highlights', label: t.packages.cityHighlights },
    { key: 'Beach & Island', label: t.packages.beachIsland },
    { key: 'International City', label: t.packages.internationalCity },
    ...(bookmarkedIds.length > 0
      ? [{ key: 'Saved' as const, label: `${t.journals.savedStories} (${bookmarkedIds.length})` }]
      : []),
  ];

  const filteredJournals =
    selectedCategory === 'All'
      ? TRAVEL_JOURNALS
      : selectedCategory === 'Saved'
      ? TRAVEL_JOURNALS.filter((j) => bookmarkedIds.includes(j.id))
      : TRAVEL_JOURNALS.filter((j) => j.category === selectedCategory);

  const leadJournal = filteredJournals[0] || null;
  const secondaryJournals = filteredJournals.slice(1);

  return (
    <section
      id="journals"
      className="py-20 bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Editorial Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 mb-10 border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-widest mb-2">
              <span>{t.journals.kicker}</span>
              <span aria-hidden="true">·</span>
              <span>{t.journals.curatedDispatches}</span>
            </div>
            <h2
              className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              {t.journals.title}
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.journals.subtitle}
            </p>
          </div>

          {/* Interactive Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 self-start lg:self-end">
            {categories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setSelectedCategory(cat.key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === cat.key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Lead Featured Travel Journal (Asymmetric 2-Column Editorial Split) */}
        {leadJournal && (
          <article className="mb-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 overflow-hidden shadow-xs hover:shadow-lg transition-shadow duration-200">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-7 relative min-h-[260px] sm:min-h-[340px] bg-slate-900 overflow-hidden">
                {!failedImages[leadJournal.id] ? (
                  <img
                    src={leadJournal.coverImage}
                    alt={leadJournal.coverAlt}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [leadJournal.id]: true }))
                    }
                    className="w-full h-full lg:absolute lg:inset-0 object-cover transition-transform duration-300 hover:scale-103"
                  />
                ) : (
                  <div className="w-full h-full min-h-[260px] bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-800 flex flex-col items-center justify-center p-8 text-center text-white">
                    <Compass className="w-10 h-10 text-emerald-400 mb-3" />
                    <span className="text-sm font-bold">{leadJournal.destination}</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent pointer-events-none" />
                <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-3 text-xs text-slate-200">
                  <span className="font-semibold">{leadJournal.figureCaption}</span>
                </div>
              </div>

              <div className="lg:col-span-5 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
                <div>
                  {/* Zero-pill clean unboxed metadata */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-3">
                    <span className="font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                      {t.journals.featuredLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{leadJournal.destination}</span>
                    <span aria-hidden="true">·</span>
                    <span>{leadJournal.publishedDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {leadJournal.readTimeMinutes} {t.journals.minRead}
                    </span>
                  </div>

                  <h3
                    className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug mb-3"
                    style={{ textWrap: 'balance' }}
                  >
                    {leadJournal.title}
                  </h3>

                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
                    {leadJournal.excerpt}
                  </p>

                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {leadJournal.authorName}
                    </span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span>{leadJournal.authorOrigin}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveJournal(leadJournal)}
                    className="px-5 py-2.5 bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-800 dark:hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>{t.journals.readStory}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleBookmark(leadJournal.id)}
                    aria-pressed={bookmarkedIds.includes(leadJournal.id)}
                    className={`px-3.5 py-2.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      bookmarkedIds.includes(leadJournal.id)
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${
                        bookmarkedIds.includes(leadJournal.id) ? 'fill-current' : ''
                      }`}
                    />
                    <span>
                      {bookmarkedIds.includes(leadJournal.id)
                        ? t.journals.bookmarked
                        : t.journals.bookmark}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </article>
        )}

        {/* Secondary Traveler Stories Grid */}
        {secondaryJournals.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {secondaryJournals.map((journal) => {
              const isBookmarked = bookmarkedIds.includes(journal.id);
              return (
                <article
                  key={journal.id}
                  className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs hover:shadow-xl transition-all duration-200 flex flex-col justify-between"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => setActiveJournal(journal)}
                      className="block w-full text-left relative aspect-16/10 bg-slate-900 overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      aria-label={`${t.journals.readStory}: ${journal.title}`}
                    >
                      {!failedImages[journal.id] ? (
                        <img
                          src={journal.coverImage}
                          alt={journal.coverAlt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [journal.id]: true }))
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-800 flex flex-col items-center justify-center p-6 text-center text-white">
                          <Compass className="w-8 h-8 text-emerald-400 mb-2" />
                          <span className="text-xs font-bold">{journal.destination}</span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white font-medium">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>{journal.destination}</span>
                        </span>
                      </div>
                    </button>

                    <div className="p-6">
                      {/* Zero-pill inline metadata */}
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2.5">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {journal.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{journal.publishedDate}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {journal.readTimeMinutes} {t.journals.minRead}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-slate-900 dark:text-white leading-snug mb-2.5 line-clamp-2 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                        <button
                          type="button"
                          onClick={() => setActiveJournal(journal)}
                          className="text-left cursor-pointer"
                        >
                          {journal.title}
                        </button>
                      </h3>

                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                        {journal.excerpt}
                      </p>
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                        {journal.authorName}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        {journal.authorOrigin}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleBookmark(journal.id)}
                        aria-pressed={isBookmarked}
                        aria-label={`${isBookmarked ? t.journals.bookmarked : t.journals.bookmark}: ${journal.title}`}
                        title={isBookmarked ? t.journals.bookmarked : t.journals.bookmark}
                        className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                          isBookmarked
                            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveJournal(journal)}
                        className="px-3.5 py-2 bg-slate-900 dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <span>{t.journals.readStory}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Editorial Story Reader Modal */}
      {activeJournal && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="journal-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveJournal(null);
          }}
        >
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 relative flex flex-col max-h-[90vh]">
            {/* Modal Top Bar */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50/90 dark:bg-slate-900 shrink-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                  {activeJournal.category}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeJournal.destination}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {activeJournal.readTimeMinutes} {t.journals.minRead}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleShareStory(activeJournal)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                >
                  {copiedId === activeJournal.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{t.packages.linkCopied}</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{t.packages.share}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveJournal(null)}
                  className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-full transition-colors cursor-pointer"
                  aria-label={t.modals.close}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Editorial Article Body */}
            <div className="overflow-y-auto flex-1">
              {/* Hero Photo & Figure Caption */}
              <figure className="bg-slate-100 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
                <div className="aspect-16/9 w-full bg-slate-900 overflow-hidden">
                  {!failedImages[activeJournal.id] ? (
                    <img
                      src={activeJournal.coverImage}
                      alt={activeJournal.coverAlt}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [activeJournal.id]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-800 flex flex-col items-center justify-center p-8 text-white">
                      <Compass className="w-10 h-10 text-emerald-400 mb-2" />
                      <span className="text-sm font-bold">{activeJournal.destination}</span>
                    </div>
                  )}
                </div>
                <figcaption className="px-6 py-2.5 text-xs text-slate-500 dark:text-slate-400 italic">
                  {activeJournal.figureCaption}
                </figcaption>
              </figure>

              {/* Reading Column (65-75ch optimal measure) */}
              <div className="p-6 sm:p-10 max-w-2xl mx-auto">
                <h2
                  id="journal-modal-title"
                  className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight"
                  style={{ textWrap: 'balance' }}
                >
                  {activeJournal.title}
                </h2>
                <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeJournal.subtitle}
                </p>

                <div className="mt-5 pb-6 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {activeJournal.authorName}
                    </span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span>{activeJournal.authorOrigin}</span>
                  </div>
                  <span>{activeJournal.publishedDate}</span>
                </div>

                {/* Editorial Body Prose with Drop Cap Opening */}
                <div className="mt-6 space-y-5 text-[15px] sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                  {activeJournal.bodyParagraphs.map((paragraph, idx) => (
                    <React.Fragment key={idx}>
                      <p
                        className={
                          idx === 0
                            ? 'first-letter:text-4xl first-letter:font-extrabold first-letter:text-emerald-700 dark:first-letter:text-emerald-400 first-letter:float-left first-letter:mr-3 first-letter:leading-none first-letter:pt-1'
                            : ''
                        }
                      >
                        {paragraph}
                      </p>

                      {/* Centered Pull Quote Framed by Subtle Top & Bottom Hairline Dividers */}
                      {idx === 1 && (
                        <blockquote className="my-7 py-5 border-y border-slate-200 dark:border-slate-800 text-center px-4">
                          <p className="text-lg sm:text-xl font-semibold italic text-slate-900 dark:text-white leading-snug">
                            “{activeJournal.pullQuote}”
                          </p>
                        </blockquote>
                      )}
                    </React.Fragment>
                  ))}
                </div>

                {/* Traveler Highlights Section */}
                <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-3">
                    {t.journals.tripHighlights}
                  </h3>
                  <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                    {activeJournal.highlights.map((highlight, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Modal Footer CTA */}
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.journals.inspiredNote}
              </p>
              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setActiveJournal(null)}
                  className="flex-1 sm:flex-initial px-4 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  {t.modals.close}
                </button>
                {onBookPackageById && (
                  <button
                    type="button"
                    onClick={() => {
                      const pkgId = activeJournal.linkedPackageId;
                      setActiveJournal(null);
                      onBookPackageById(pkgId);
                    }}
                    className="flex-1 sm:flex-initial px-5 py-2 bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-800 dark:hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{t.journals.bookThisTrip}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
