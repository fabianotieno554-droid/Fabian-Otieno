import { useState, useEffect, useCallback } from 'react';

export const WISHLIST_STORAGE_KEY = 'safariquest_wishlist';

function readWishlistFromStorage(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validIds = parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
    return Array.from(new Set(validIds));
  } catch {
    return [];
  }
}

function writeWishlistToStorage(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota or sandboxed iframe errors
  }
}

export function useWishlist() {
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => readWishlistFromStorage());

  // Keep localStorage in sync whenever wishlistIds changes
  useEffect(() => {
    writeWishlistToStorage(wishlistIds);
  }, [wishlistIds]);

  // Sync changes across browser tabs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === WISHLIST_STORAGE_KEY) {
        setWishlistIds(readWishlistFromStorage());
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const isWishlisted = useCallback(
    (packageId: string) => wishlistIds.includes(packageId),
    [wishlistIds]
  );

  const toggleWishlist = useCallback((packageId: string): boolean => {
    let added = false;
    setWishlistIds((prev) => {
      if (prev.includes(packageId)) {
        added = false;
        return prev.filter((id) => id !== packageId);
      }
      added = true;
      return [packageId, ...prev];
    });
    return added;
  }, []);

  const removeFromWishlist = useCallback((packageId: string) => {
    setWishlistIds((prev) => prev.filter((id) => id !== packageId));
  }, []);

  const clearWishlist = useCallback(() => {
    setWishlistIds([]);
  }, []);

  return {
    wishlistIds,
    wishlistCount: wishlistIds.length,
    isWishlisted,
    toggleWishlist,
    removeFromWishlist,
    clearWishlist,
  };
}
