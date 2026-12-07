import React, { useState } from 'react';
import {
  Volume2,
  Play,
  Pause,
  Square,
  X,
  Loader2,
  Sparkles,
  FileText,
  Calendar,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Headphones,
  Globe2,
} from 'lucide-react';
import { useAudioGuide } from '../context/AudioGuideContext';
import { AudioGuideTrack, FemaleVoiceId } from '../data/audioScripts';
import { CITIES_DATA, TOUR_PACKAGES, SIDE_SCROLL_PACKAGES } from '../data/toursData';
import { CityDestination, TourPackage } from '../types/tour';

interface AudioWelcomeWidgetProps {
  onBookCity?: (city: CityDestination) => void;
  onBookPackage?: (pkg: TourPackage) => void;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const AudioWelcomeWidget: React.FC<AudioWelcomeWidgetProps> = ({
  onBookCity,
  onBookPackage,
}) => {
  const {
    activeTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    voiceName,
    error,
    isDrawerOpen,
    playlist,
    setVoiceName,
    setIsDrawerOpen,
    playTrack,
    playWelcome,
    playAllDestinations,
    togglePlayPause,
    stop,
    seekTo,
    clearError,
  } = useAudioGuide();

  const [showTranscript, setShowTranscript] = useState(false);
  const [filterTab, setFilterTab] = useState<'all' | 'featured' | 'global'>('all');

  const currentTrack = activeTrack || playlist[0];
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const filteredPlaylist = playlist.filter((item) => {
    if (filterTab === 'featured') {
      return item.category === 'welcome' || item.category === 'city' || item.category === 'package';
    }
    if (filterTab === 'global') {
      return item.category === 'global';
    }
    return true;
  });

  const handleBookCurrentTrack = () => {
    if (!activeTrack) return;
    if (activeTrack.packageId && onBookPackage) {
      const allPkgs = [...TOUR_PACKAGES, ...SIDE_SCROLL_PACKAGES];
      const matched = allPkgs.find((p) => p.id === activeTrack.packageId);
      if (matched) {
        onBookPackage(matched);
        return;
      }
    }
    if (activeTrack.cityId && onBookCity) {
      const matchedCity = CITIES_DATA.find((c) => c.id === activeTrack.cityId);
      if (matchedCity) {
        onBookCity(matchedCity);
      }
    }
  };

  const canBookActive = Boolean(activeTrack?.cityId || activeTrack?.packageId);

  return (
    <>
      {/* Bottom-Left Compact Audio Host Pill / Floating Launcher */}
      {!isDrawerOpen && (
        <div className="fixed bottom-6 left-4 sm:left-6 z-40 flex items-center gap-2 max-w-[calc(100vw-6.5rem)]">
          <div className="flex items-center bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur-md text-white rounded-full shadow-2xl border border-emerald-500/40 p-1.5 pr-3 gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (!activeTrack) {
                  void playWelcome(true);
                } else {
                  void togglePlayPause();
                }
              }}
              aria-label={isPlaying ? 'Pause lady welcome guide' : 'Play lady welcome & packages voice'}
              className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition shadow-md cursor-pointer shrink-0 relative"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
              {isPlaying && (
                <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-400" />
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="text-left min-w-0 cursor-pointer group"
              aria-label="Open SafariQuest Voice Guide Playlist"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold tracking-tight text-white group-hover:text-emerald-300 transition truncate">
                  {isPlaying
                    ? currentTrack?.label
                    : 'Amani · Safari Voice Host'}
                </span>
              </div>
              <span className="text-[10px] text-emerald-300 font-medium block truncate">
                {isLoading
                  ? 'Preparing lady voice...'
                  : isPlaying
                  ? `Speaking (${formatSeconds(currentTime)}) · Open guide`
                  : 'Welcome & Package Audio Guide'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Expanded Bottom-Left Audio Concierge & Destination Package Narrator Drawer */}
      {isDrawerOpen && (
        <aside
          aria-label="SafariQuest Female Voice Welcome & Destination Package Guide"
          className="fixed bottom-4 left-4 sm:left-6 z-50 w-[calc(100vw-2rem)] sm:w-[400px] bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[84vh] animate-fadeIn"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white p-4 flex items-center justify-between gap-3 shrink-0 border-b border-emerald-800/40">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-emerald-600/30 border border-emerald-400/40 flex items-center justify-center shrink-0">
                <Headphones className="w-5 h-5 text-emerald-200" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-extrabold tracking-tight truncate">
                    Amani · SafariQuest Hostess
                  </h3>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-bold text-emerald-300 shrink-0">
                    Lady Voice
                  </span>
                </div>
                <p className="text-[11px] text-emerald-200/90 truncate">
                  Guest Welcome & Destination Package Explainer
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsDrawerOpen(false)}
              className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
              aria-label="Minimize voice guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Active Player Controls & Voice Tone Selector */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
            {/* Voice Style Selector */}
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Voice Persona
              </span>
              <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700">
                {(
                  [
                    { id: 'Kore', label: 'Amani (Warm)' },
                    { id: 'Zephyr', label: 'Zuri (Bright)' },
                  ] as Array<{ id: FemaleVoiceId; label: string }>
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVoiceName(v.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      voiceName === v.id
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Now Playing Card */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3.5 shadow-xs space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                    {isLoading
                      ? 'Generating Audio...'
                      : isPlaying
                      ? 'Now Speaking'
                      : 'Selected Guide'}
                  </span>
                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug line-clamp-1">
                    {currentTrack?.label}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    {currentTrack?.subtitle}
                  </p>
                </div>

                {canBookActive && (
                  <button
                    type="button"
                    onClick={handleBookCurrentTrack}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
                  >
                    <Calendar className="w-3 h-3" />
                    <span>Book</span>
                  </button>
                )}
              </div>

              {/* Scrubber Bar */}
              <div className="space-y-1">
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  step={0.1}
                  value={duration > 0 ? currentTime : 0}
                  disabled={duration <= 0}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Audio playback position"
                  className="w-full accent-emerald-600 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
                />
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400 tabular-nums">
                  <span>{formatSeconds(currentTime)}</span>
                  <span>
                    {duration > 0 ? formatSeconds(duration) : currentTrack?.durationHint || '~40s'}
                  </span>
                </div>
              </div>

              {/* Transport Controls */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void togglePlayPause()}
                    disabled={isLoading}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shadow-xs"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Synthesizing...</span>
                      </>
                    ) : isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5 fill-current" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play Audio</span>
                      </>
                    )}
                  </button>

                  {(isPlaying || currentTime > 0) && (
                    <button
                      type="button"
                      onClick={stop}
                      aria-label="Stop narration"
                      className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowTranscript((prev) => !prev)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition"
                >
                  <FileText className="w-3 h-3" />
                  <span>Script</span>
                  {showTranscript ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              </div>

              {/* Progress visual bar fallback accent */}
              {isPlaying && duration <= 0 && (
                <div className="h-1 w-full bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}

              {/* Collapsible Script Text */}
              {showTranscript && currentTrack && (
                <div className="mt-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 max-h-32 overflow-y-auto text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {currentTrack.script}
                </div>
              )}
            </div>

            {/* Error Alert */}
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start justify-between gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold leading-snug">{error}</p>
                    <button
                      type="button"
                      onClick={() => {
                        clearError();
                        if (currentTrack) void playTrack(currentTrack, true);
                      }}
                      className="mt-1 underline font-bold text-[11px] cursor-pointer"
                    >
                      Retry voice generation
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearError}
                  className="text-rose-500 hover:text-rose-700 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Quick Action Buttons: Welcome + Full All-Destinations Guide */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void playWelcome(true)}
                className="py-2 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Guest Welcome</span>
              </button>
              <button
                type="button"
                onClick={() => void playAllDestinations(true)}
                className="py-2 px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Globe2 className="w-3.5 h-3.5 shrink-0" />
                <span>All Destinations</span>
              </button>
            </div>
          </div>

          {/* Playlist Category Tabs */}
          <div className="px-4 pt-2.5 pb-1.5 flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
            {(
              [
                { id: 'all', label: `All Guides (${playlist.length})` },
                { id: 'featured', label: 'Safaris & Cities' },
                { id: 'global', label: 'Global Escapes' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  filterTab === tab.id
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Scrollable Destination & Package Audio Track List */}
          <div className="p-3 overflow-y-auto flex-1 space-y-1.5">
            {filteredPlaylist.map((track: AudioGuideTrack) => {
              const isSelected = activeTrack?.id === track.id;
              const isTrackPlaying = isSelected && isPlaying;
              const isTrackLoading = isSelected && isLoading;

              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => void playTrack(track, true)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2.5 cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700'
                      : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {isTrackLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isTrackPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {track.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {track.subtitle}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                    {track.durationHint}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}
    </>
  );
};
