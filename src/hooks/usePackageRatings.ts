import { useState, useEffect, useCallback } from 'react';
import { TourPackage } from '../types/tour';

export interface PackageRatingAggregate {
  extraVotes: number;
  extraStars: number;
}

type UserVotesMap = Record<string, number>;
type AggregatesMap = Record<string, PackageRatingAggregate>;

const VOTES_STORAGE_KEY = 'safariquest_package_votes_v1';
const AGGREGATES_STORAGE_KEY = 'safariquest_package_aggregates_v1';
const VOTER_ID_STORAGE_KEY = 'safariquest_voter_id_v1';

function getOrCreateVoterId(): string {
  if (typeof window === 'undefined') return 'anon-server';
  try {
    const existing = localStorage.getItem(VOTER_ID_STORAGE_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `voter-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(VOTER_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `voter-${Date.now()}`;
  }
}

function readStoredUserVotes(): UserVotesMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(VOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const valid: UserVotesMap = {};
    for (const [pkgId, score] of Object.entries(parsed)) {
      if (typeof score === 'number' && score >= 1 && score <= 5) {
        valid[pkgId] = Math.round(score);
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function readStoredAggregates(): AggregatesMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(AGGREGATES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as AggregatesMap;
  } catch {
    return {};
  }
}

export function usePackageRatings() {
  const [voterId] = useState<string>(() => getOrCreateVoterId());
  const [userVotes, setUserVotes] = useState<UserVotesMap>(() => readStoredUserVotes());
  const [aggregates, setAggregates] = useState<AggregatesMap>(() => readStoredAggregates());

  // Persist local votes
  useEffect(() => {
    try {
      localStorage.setItem(VOTES_STORAGE_KEY, JSON.stringify(userVotes));
    } catch {
      // Ignore storage errors
    }
  }, [userVotes]);

  useEffect(() => {
    try {
      localStorage.setItem(AGGREGATES_STORAGE_KEY, JSON.stringify(aggregates));
    } catch {
      // Ignore storage errors
    }
  }, [aggregates]);

  // Fetch community aggregates from backend on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/package-ratings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.aggregates && typeof data.aggregates === 'object') {
          setAggregates(data.aggregates as AggregatesMap);
        }
      })
      .catch(() => {
        // Offline / static mode: rely on localStorage aggregates
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const ratePackage = useCallback(
    (packageId: string, newRating: number) => {
      const clamped = Math.min(5, Math.max(1, Math.round(newRating)));
      const prevUserVote = userVotes[packageId];

      // Optimistic local state update (avoid double counting if updating own vote)
      setUserVotes((prev) => ({ ...prev, [packageId]: clamped }));
      setAggregates((prev) => {
        const current = prev[packageId] || { extraVotes: 0, extraStars: 0 };
        if (typeof prevUserVote === 'number') {
          const nextVotes = Math.max(1, current.extraVotes);
          const nextStars = Math.max(0, current.extraStars - prevUserVote) + clamped;
          return {
            ...prev,
            [packageId]: { extraVotes: nextVotes, extraStars: nextStars },
          };
        }
        return {
          ...prev,
          [packageId]: {
            extraVotes: current.extraVotes + 1,
            extraStars: current.extraStars + clamped,
          },
        };
      });

      // Sync with backend community store
      fetch('/api/package-ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageId,
          rating: clamped,
          voterId,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.aggregate) {
            setAggregates((prev) => ({
              ...prev,
              [packageId]: data.aggregate as PackageRatingAggregate,
            }));
          }
        })
        .catch(() => {
          // Offline / static fallback already updated optimistically
        });
    },
    [userVotes, voterId]
  );

  const getRatedPackage = useCallback(
    (pkg: TourPackage): TourPackage => {
      const agg = aggregates[pkg.id];
      const localVote = userVotes[pkg.id];

      let extraVotes = agg?.extraVotes || 0;
      let extraStars = agg?.extraStars || 0;

      // Ensure local user's vote is reflected even if server hasn't persisted across restarts
      if (typeof localVote === 'number' && extraVotes === 0) {
        extraVotes = 1;
        extraStars = localVote;
      }

      if (extraVotes <= 0) {
        return pkg;
      }

      const totalCount = pkg.reviewCount + extraVotes;
      const totalStars = pkg.rating * pkg.reviewCount + extraStars;
      const averageRating = Math.min(5, Math.max(1, totalStars / totalCount));

      return {
        ...pkg,
        rating: Number(averageRating.toFixed(2)),
        reviewCount: totalCount,
      };
    },
    [aggregates, userVotes]
  );

  return {
    userVotes,
    ratePackage,
    getRatedPackage,
  };
}
