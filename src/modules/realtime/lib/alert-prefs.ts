import { useSyncExternalStore } from 'react';
import type { AlertEvent } from '@/contracts';

/* What the bell tells this user about. Kept in this browser (localStorage)
   and shared live between tabs; set from the Profile page. */

export type Sensitivity = 'sensitive' | 'standard' | 'relaxed';

export interface AlertPrefs {
  /** Off: no bell, no Alerts page, nothing counted. */
  enabled: boolean;
  /** Entries and exits in high-security zones. */
  highMovement: boolean;
  /** Entries and exits in medium-security zones (busier). */
  mediumMovement: boolean;
  /** Zones filling up fast. */
  crowding: boolean;
  /** How fast a zone must fill to count as "filling up". */
  sensitivity: Sensitivity;
  /** The bell panel and Alerts page start on the selected site only. */
  siteOnly: boolean;
  /** Ring the bell when new alerts arrive. */
  ring: boolean;
}

export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  enabled: true,
  highMovement: true,
  mediumMovement: false,
  crowding: true,
  sensitivity: 'standard',
  siteOnly: true,
  ring: true,
};

/** "Filling up" thresholds: a rise of at least `minRise` people and `minRatio` times the low point within 10 minutes. */
export const SENSITIVITY: Record<Sensitivity, { label: string; minRise: number; minRatio: number }> = {
  sensitive: { label: 'Sensitive', minRise: 5, minRatio: 1.2 },
  standard: { label: 'Standard', minRise: 10, minRatio: 1.3 },
  relaxed: { label: 'Relaxed', minRise: 20, minRatio: 1.5 },
};

const KEY = 'cms.alertPrefs';

function load(): AlertPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_ALERT_PREFS, ...JSON.parse(raw) } : DEFAULT_ALERT_PREFS;
  } catch {
    return DEFAULT_ALERT_PREFS;
  }
}

let current = load();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const getAlertPrefs = () => current;

export function setAlertPrefs(patch: Partial<AlertPrefs>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage blocked: the choice lasts until reload */
  }
  notify();
}

export const resetAlertPrefs = () => setAlertPrefs(DEFAULT_ALERT_PREFS);

export function subscribeAlertPrefs(listener: () => void) {
  listeners.add(listener);
  // another tab changed them
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    current = load();
    notify();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export const useAlertPrefs = () => useSyncExternalStore(subscribeAlertPrefs, getAlertPrefs);

/** Does this user want to be told about `a`? (`a.kind` must be set.) */
export function wantsAlert(prefs: AlertPrefs, a: AlertEvent): boolean {
  if (!prefs.enabled) return false;
  if (a.kind === 'crowding') return prefs.crowding;
  if (a.severity === 'high') return prefs.highMovement;
  if (a.severity === 'medium') return prefs.mediumMovement;
  return false;
}
