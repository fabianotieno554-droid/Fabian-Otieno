import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import { CityDestination, TourPackage } from '../types/tour';
import {
  AudioGuideTrack,
  FemaleVoiceId,
  buildWelcomeTrack,
  buildAllDestinationsOverviewTrack,
  buildPlaylistTracks,
  getTrackForCity,
  getTrackForPackage,
} from '../data/audioScripts';
import { useLanguage } from './LanguageContext';
import { TOUR_PACKAGES, CITIES_DATA } from '../data/toursData';

interface AudioGuideContextValue {
  activeTrack: AudioGuideTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  voiceName: FemaleVoiceId;
  error: string | null;
  isDrawerOpen: boolean;
  playlist: AudioGuideTrack[];
  setVoiceName: (voice: FemaleVoiceId) => void;
  setIsDrawerOpen: (open: boolean) => void;
  playTrack: (track: AudioGuideTrack, openDrawer?: boolean) => Promise<void>;
  playWelcome: (openDrawer?: boolean) => Promise<void>;
  playAllDestinations: (openDrawer?: boolean) => Promise<void>;
  playCity: (city: CityDestination, openDrawer?: boolean) => Promise<void>;
  playPackage: (pkg: TourPackage, openDrawer?: boolean) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  stop: () => void;
  seekTo: (seconds: number) => void;
  clearError: () => void;
}

const AudioGuideContext = createContext<AudioGuideContextValue | null>(null);

export const AudioGuideProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { language } = useLanguage();
  const [activeTrack, setActiveTrack] = useState<AudioGuideTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [voiceName, setVoiceNameState] = useState<FemaleVoiceId>('Kore');
  const [error, setError] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobCacheRef = useRef<Map<string, string>>(new Map());
  const abortControllerRef = useRef<AbortController | null>(null);

  const playlist = useMemo(
    () => buildPlaylistTracks(language, TOUR_PACKAGES, CITIES_DATA),
    [language]
  );

  // Initialize single shared HTMLAudioElement
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
    };
    const handleLoadedMetadata = () => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    const handlePlay = () => {
      setIsPlaying(true);
    };
    const handlePause = () => {
      setIsPlaying(false);
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };
    const handleError = () => {
      setIsPlaying(false);
      setIsLoading(false);
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleLoadedMetadata);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      abortControllerRef.current?.abort();
      audio.pause();
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleLoadedMetadata);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      for (const objectUrl of blobCacheRef.current.values()) {
        URL.revokeObjectURL(objectUrl);
      }
      blobCacheRef.current.clear();
    };
  }, []);

  const stop = useCallback(() => {
    abortControllerRef.current?.abort();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
  }, []);

  const playTrackWithVoice = useCallback(
    async (
      track: AudioGuideTrack,
      selectedVoice: FemaleVoiceId,
      openDrawer = true
    ) => {
      const audio = audioRef.current;
      if (!audio) return;

      if (openDrawer) {
        setIsDrawerOpen(true);
      }

      const cacheKey = `${track.id}::${selectedVoice}::${track.script.slice(0, 48)}`;

      // Toggle if the exact same track & voice is already loaded
      if (
        activeTrack?.id === track.id &&
        voiceName === selectedVoice &&
        blobCacheRef.current.has(cacheKey) &&
        !isLoading
      ) {
        if (!audio.paused) {
          audio.pause();
        } else {
          setError(null);
          try {
            await audio.play();
          } catch (err: any) {
            setError(err?.message || 'Unable to resume audio playback.');
          }
        }
        return;
      }

      // Abort any previous in-flight synthesis request
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      audio.pause();
      setActiveTrack(track);
      setError(null);
      setCurrentTime(0);
      setDuration(0);

      // Serve from browser Blob URL cache if already synthesized
      const cachedUrl = blobCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        setIsLoading(false);
        audio.src = cachedUrl;
        audio.currentTime = 0;
        try {
          await audio.play();
        } catch (err: any) {
          setError(err?.message || 'Unable to play cached audio.');
        }
        return;
      }

      setIsLoading(true);
      try {
        const res = await fetch('/api/tts/narrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trackId: track.id,
            text: track.script,
            style: track.stylePrompt,
            voiceName: selectedVoice,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          let errMsg = `Voice synthesis returned HTTP ${res.status}.`;
          try {
            const payload = await res.json();
            if (payload?.error) errMsg = payload.error;
          } catch {
            // keep HTTP status fallback
          }
          throw new Error(errMsg);
        }

        const audioBlob = await res.blob();
        if (controller.signal.aborted) return;

        const wavBlob =
          audioBlob.type && audioBlob.type.includes('audio')
            ? audioBlob
            : new Blob([audioBlob], { type: 'audio/wav' });
        const objectUrl = URL.createObjectURL(wavBlob);
        blobCacheRef.current.set(cacheKey, objectUrl);

        audio.src = objectUrl;
        audio.currentTime = 0;
        setIsLoading(false);
        await audio.play();
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return;
        }
        setIsLoading(false);
        setIsPlaying(false);
        setError(
          err?.message ||
            'Unable to play voice narration right now. Please try again.'
        );
      }
    },
    [activeTrack?.id, isLoading, voiceName]
  );

  const playTrack = useCallback(
    async (track: AudioGuideTrack, openDrawer = true) => {
      await playTrackWithVoice(track, voiceName, openDrawer);
    },
    [playTrackWithVoice, voiceName]
  );

  const setVoiceName = useCallback(
    (nextVoice: FemaleVoiceId) => {
      setVoiceNameState(nextVoice);
      if (activeTrack && (isPlaying || isLoading)) {
        void playTrackWithVoice(activeTrack, nextVoice, isDrawerOpen);
      }
    },
    [activeTrack, isDrawerOpen, isLoading, isPlaying, playTrackWithVoice]
  );

  const playWelcome = useCallback(
    async (openDrawer = true) => {
      const welcomeTrack = buildWelcomeTrack(language);
      await playTrackWithVoice(welcomeTrack, voiceName, openDrawer);
    },
    [language, playTrackWithVoice, voiceName]
  );

  const playAllDestinations = useCallback(
    async (openDrawer = true) => {
      const overviewTrack = buildAllDestinationsOverviewTrack();
      await playTrackWithVoice(overviewTrack, voiceName, openDrawer);
    },
    [playTrackWithVoice, voiceName]
  );

  const playCity = useCallback(
    async (city: CityDestination, openDrawer = true) => {
      const track = getTrackForCity(city);
      await playTrackWithVoice(track, voiceName, openDrawer);
    },
    [playTrackWithVoice, voiceName]
  );

  const playPackage = useCallback(
    async (pkg: TourPackage, openDrawer = true) => {
      const track = getTrackForPackage(pkg);
      await playTrackWithVoice(track, voiceName, openDrawer);
    },
    [playTrackWithVoice, voiceName]
  );

  const togglePlayPause = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!activeTrack) {
      await playWelcome(true);
      return;
    }

    if (audio.paused) {
      if (!audio.src) {
        await playTrackWithVoice(activeTrack, voiceName, true);
      } else {
        setError(null);
        try {
          await audio.play();
        } catch (err: any) {
          setError(err?.message || 'Unable to start audio playback.');
        }
      }
    } else {
      audio.pause();
    }
  }, [activeTrack, playTrackWithVoice, playWelcome, voiceName]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    const clamped = Math.max(0, Math.min(seconds, audio.duration));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return (
    <AudioGuideContext.Provider
      value={{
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
        playCity,
        playPackage,
        togglePlayPause,
        stop,
        seekTo,
        clearError,
      }}
    >
      {children}
    </AudioGuideContext.Provider>
  );
};

export function useAudioGuide(): AudioGuideContextValue {
  const ctx = useContext(AudioGuideContext);
  if (!ctx) {
    throw new Error('useAudioGuide must be used inside AudioGuideProvider');
  }
  return ctx;
}
