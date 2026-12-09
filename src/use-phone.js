import { useSyncExternalStore } from 'react';

// Phones (up to 770px) get the thumb dock, Swipe, and Map. Wider screens get the top bar and List.
const phoneQuery = '(max-width: 770px)';

function subscribe(onChange) {
  const query = window.matchMedia(phoneQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function usePhone() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(phoneQuery).matches, () => false);
}

// The dock and the opportunities page share the directory view through these events.
export const viewRequest = 'ph-directory-view';
export const viewChanged = 'ph-directory-view-changed';
