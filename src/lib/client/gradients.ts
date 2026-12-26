export type GradientPresetId =
  | 'default'
  | 'crimson'
  | 'cobalt'
  | 'pastel'
  | 'emerald';

export interface GradientPreset {
  id: GradientPresetId;
  label: string;
  swatchFrom: string;
  swatchTo: string;
}

export const BG_GRADIENT_STORAGE_KEY = 'tungsten_bg_gradient';
const GRADIENT_CHANGE_EVENT = 'tungsten-bg-gradient-change';

export const GRADIENT_PRESETS: readonly GradientPreset[] = [
  {
    id: 'default',
    label: 'Violet & Teal',
    swatchFrom: '#6b48cc',
    swatchTo: '#13938a',
  },
  {
    id: 'crimson',
    label: 'Crimson Red',
    swatchFrom: '#e11d48',
    swatchTo: '#c2410c',
  },
  {
    id: 'cobalt',
    label: 'Ocean Blue',
    swatchFrom: '#2563eb',
    swatchTo: '#0891b2',
  },
  {
    id: 'pastel',
    label: 'Pastel Aurora',
    swatchFrom: '#f4a6c8',
    swatchTo: '#99d6f0',
  },
  {
    id: 'emerald',
    label: 'Emerald & Amber',
    swatchFrom: '#10b981',
    swatchTo: '#d97706',
  },
];

const VALID_IDS = new Set<GradientPresetId>(GRADIENT_PRESETS.map((p) => p.id));

export function isValidGradientPreset(value: string | null | undefined): value is GradientPresetId {
  return Boolean(value && VALID_IDS.has(value as GradientPresetId));
}

export function getActiveGradientPreset(): GradientPresetId {
  if (typeof document === 'undefined') return 'default';
  const attr = document.documentElement.dataset.bgGradient;
  return isValidGradientPreset(attr) ? attr : 'default';
}

export function applyGradientPreset(id: GradientPresetId): void {
  if (typeof document === 'undefined') return;
  if (id === 'default') {
    delete document.documentElement.dataset.bgGradient;
  } else {
    document.documentElement.dataset.bgGradient = id;
  }

  try {
    localStorage.setItem(BG_GRADIENT_STORAGE_KEY, id);
  } catch {
    // Ignore storage access errors
  }

  window.dispatchEvent(new Event(GRADIENT_CHANGE_EVENT));
}

export function subscribeGradientPreset(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === BG_GRADIENT_STORAGE_KEY) {
      const next = isValidGradientPreset(event.newValue) ? event.newValue : 'default';
      if (next === 'default') {
        delete document.documentElement.dataset.bgGradient;
      } else {
        document.documentElement.dataset.bgGradient = next;
      }
      callback();
    }
  };

  window.addEventListener(GRADIENT_CHANGE_EVENT, callback);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(GRADIENT_CHANGE_EVENT, callback);
    window.removeEventListener('storage', handleStorage);
  };
}
