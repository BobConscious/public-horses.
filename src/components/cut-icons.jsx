import { palette } from './cut-shapes.js';

// Search and filter, cut from paper: flat fills, slightly uneven, no outlines.
export function CutSearchIcon({ size = 24 }) {
  return (
    <svg className="cut-icon" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path fill={palette.ink} fillRule="evenodd" d="M13 2.6 C19 2.4 23.6 7 23.4 13.2 C23.2 19 18.8 23.5 12.8 23.4 C7 23.3 2.5 18.9 2.6 12.9 C2.7 7.1 7.2 2.8 13 2.6 Z M13.1 7.4 C10 7.3 7.5 9.8 7.5 12.9 C7.5 16.1 9.9 18.6 13 18.6 C16.2 18.6 18.6 16.1 18.6 13 C18.6 9.9 16.1 7.4 13.1 7.4 Z" />
      <path fill={palette.ultramarine} d="M20.3 18.2 L29.4 26.8 C30.2 27.6 30.1 28.8 29.3 29.5 C28.5 30.2 27.3 30.1 26.6 29.3 L18.1 20.3 Z" />
    </svg>
  );
}

export function CutFilterIcon({ size = 24 }) {
  return (
    <svg className="cut-icon" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path fill={palette.ink} d="M3 6.4 L29.2 5.8 L29 8.9 L3.1 9.3 Z M2.8 15 L29 14.7 L29.1 17.6 L3 17.9 Z M3.1 23.7 L29.2 23.3 L28.9 26.3 L3 26.5 Z" />
      <path fill={palette.ochre} d="M10.2 3.2 C12.7 3.1 14.3 5 14.2 7.4 C14.1 9.9 12.3 11.5 10 11.4 C7.7 11.3 6.1 9.5 6.2 7.3 C6.4 4.9 7.9 3.3 10.2 3.2 Z" />
      <path fill={palette.terracotta} d="M21.4 12 C23.8 12.1 25.4 13.9 25.2 16.3 C25 18.6 23.2 20.2 21 20 C18.7 19.8 17.2 18 17.4 15.8 C17.6 13.4 19.2 11.9 21.4 12 Z" />
      <path fill={palette.olive} d="M13.6 20.7 C16 20.6 17.6 22.4 17.5 24.8 C17.4 27.2 15.6 28.8 13.3 28.7 C11 28.6 9.5 26.8 9.6 24.6 C9.7 22.3 11.3 20.8 13.6 20.7 Z" />
    </svg>
  );
}
