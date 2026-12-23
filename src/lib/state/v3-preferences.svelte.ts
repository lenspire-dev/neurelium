export type RecommendationStrategyPref = 'balanced' | 'deadline' | 'focus-category';
export type DailyEnergyLevel = 'low' | 'normal' | 'high';

export interface V3PreferencesSnapshot {
  readonly simpleMode: boolean;
  readonly lowEnergyMode: boolean;
  readonly recommendationStrategy: RecommendationStrategyPref;
  readonly focusCategoryId: string | null;
  readonly morningCheckinDate: string | null;
  readonly eveningCheckinDate: string | null;
  readonly dailyEnergyLevel: DailyEnergyLevel | null;
  readonly onboardingDismissed: boolean;
}

const STORAGE_KEY = 'neurelium.v3.prefs';

const VALID_STRATEGIES: ReadonlySet<string> = new Set([
  'balanced',
  'deadline',
  'focus-category'
]);

const VALID_ENERGY_LEVELS: ReadonlySet<string> = new Set(['low', 'normal', 'high']);

function defaultPreferences(): V3PreferencesSnapshot {
  return {
    simpleMode: true,
    lowEnergyMode: false,
    recommendationStrategy: 'balanced',
    focusCategoryId: null,
    morningCheckinDate: null,
    eveningCheckinDate: null,
    dailyEnergyLevel: null,
    onboardingDismissed: false
  };
}

function readStoredPreferences(): V3PreferencesSnapshot {
  const fallback = defaultPreferences();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
    const obj = parsed as Record<string, unknown>;

    const strategy =
      typeof obj.recommendationStrategy === 'string' &&
      VALID_STRATEGIES.has(obj.recommendationStrategy)
        ? (obj.recommendationStrategy as RecommendationStrategyPref)
        : fallback.recommendationStrategy;

    const energy =
      typeof obj.dailyEnergyLevel === 'string' && VALID_ENERGY_LEVELS.has(obj.dailyEnergyLevel)
        ? (obj.dailyEnergyLevel as DailyEnergyLevel)
        : null;

    return {
      simpleMode: typeof obj.simpleMode === 'boolean' ? obj.simpleMode : fallback.simpleMode,
      lowEnergyMode:
        typeof obj.lowEnergyMode === 'boolean' ? obj.lowEnergyMode : fallback.lowEnergyMode,
      recommendationStrategy: strategy,
      focusCategoryId:
        typeof obj.focusCategoryId === 'string' && obj.focusCategoryId.length > 0
          ? obj.focusCategoryId
          : null,
      morningCheckinDate:
        typeof obj.morningCheckinDate === 'string' && obj.morningCheckinDate.length > 0
          ? obj.morningCheckinDate
          : null,
      eveningCheckinDate:
        typeof obj.eveningCheckinDate === 'string' && obj.eveningCheckinDate.length > 0
          ? obj.eveningCheckinDate
          : null,
      dailyEnergyLevel: energy,
      onboardingDismissed:
        typeof obj.onboardingDismissed === 'boolean'
          ? obj.onboardingDismissed
          : fallback.onboardingDismissed
    };
  } catch {
    return fallback;
  }
}

function writeStoredPreferences(snapshot: V3PreferencesSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    /* storage can be unavailable in private mode */
  }
}

export class V3PreferencesStore {
  simpleMode = $state(true);
  lowEnergyMode = $state(false);
  recommendationStrategy = $state<RecommendationStrategyPref>('balanced');
  focusCategoryId = $state<string | null>(null);
  morningCheckinDate = $state<string | null>(null);
  eveningCheckinDate = $state<string | null>(null);
  dailyEnergyLevel = $state<DailyEnergyLevel | null>(null);
  onboardingDismissed = $state(false);

  constructor() {
    this.#apply(readStoredPreferences(), false);
  }

  setSimpleMode(value: boolean): void {
    this.simpleMode = value;
    this.#persist();
  }

  setLowEnergyMode(value: boolean): void {
    this.lowEnergyMode = value;
    this.#persist();
  }

  setRecommendationStrategy(
    strategy: RecommendationStrategyPref,
    focusCategoryId?: string | null
  ): void {
    this.recommendationStrategy = strategy;
    if (focusCategoryId !== undefined) {
      this.focusCategoryId = focusCategoryId;
    }
    this.#persist();
  }

  setFocusCategoryId(categoryId: string | null): void {
    this.focusCategoryId = categoryId;
    this.#persist();
  }

  recordMorningCheckin(date: string, energyLevel: DailyEnergyLevel): void {
    this.morningCheckinDate = date;
    this.dailyEnergyLevel = energyLevel;
    this.lowEnergyMode = energyLevel === 'low';
    this.#persist();
  }

  recordEveningCheckin(date: string): void {
    this.eveningCheckinDate = date;
    this.#persist();
  }

  setDailyEnergyLevel(level: DailyEnergyLevel | null): void {
    this.dailyEnergyLevel = level;
    this.#persist();
  }

  setOnboardingDismissed(value: boolean): void {
    this.onboardingDismissed = value;
    this.#persist();
  }

  dismissOnboarding(): void {
    this.setOnboardingDismissed(true);
  }

  reset(): void {
    this.#apply(defaultPreferences(), true);
  }

  #snapshot(): V3PreferencesSnapshot {
    return {
      simpleMode: this.simpleMode,
      lowEnergyMode: this.lowEnergyMode,
      recommendationStrategy: this.recommendationStrategy,
      focusCategoryId: this.focusCategoryId,
      morningCheckinDate: this.morningCheckinDate,
      eveningCheckinDate: this.eveningCheckinDate,
      dailyEnergyLevel: this.dailyEnergyLevel,
      onboardingDismissed: this.onboardingDismissed
    };
  }

  #apply(snapshot: V3PreferencesSnapshot, persist: boolean): void {
    this.simpleMode = snapshot.simpleMode;
    this.lowEnergyMode = snapshot.lowEnergyMode;
    this.recommendationStrategy = snapshot.recommendationStrategy;
    this.focusCategoryId = snapshot.focusCategoryId;
    this.morningCheckinDate = snapshot.morningCheckinDate;
    this.eveningCheckinDate = snapshot.eveningCheckinDate;
    this.dailyEnergyLevel = snapshot.dailyEnergyLevel;
    this.onboardingDismissed = snapshot.onboardingDismissed;
    if (persist) this.#persist();
  }

  #persist(): void {
    writeStoredPreferences(this.#snapshot());
  }
}

export const v3Prefs = new V3PreferencesStore();
