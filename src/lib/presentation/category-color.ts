import {
  CATEGORY_COLOR_KEYS,
  type CategoryColor
} from '#lib/domain/models/category-color.js';
import type { Category } from '#lib/domain/models/hierarchy.js';
import type { CategoryId } from '#lib/domain/models/identifiers.js';
import type { MessageKey } from '#lib/i18n/en.js';

export interface CategoryColorMeta {
  readonly key: CategoryColor;
  readonly labelKey: MessageKey;
  readonly dotClass: string;
  readonly barClass: string;
  readonly borderClass: string;
  readonly softClass: string;
  readonly swatchClass: string;
  readonly ringClass: string;
}

// Softer than the stock palette: same hues, lower chroma, so dots and bars
// read as labels rather than alerts in both themes.
export const CATEGORY_COLOR_META: Record<CategoryColor, CategoryColorMeta> = {
  amber: {
    key: 'amber',
    labelKey: 'color.amber',
    dotClass: 'bg-[oklch(0.66_0.12_75)] dark:bg-[oklch(0.74_0.1_75)]',
    barClass: 'bg-[oklch(0.66_0.12_75)] dark:bg-[oklch(0.74_0.1_75)]',
    borderClass: 'border-l-[oklch(0.66_0.12_75)] dark:border-l-[oklch(0.74_0.1_75)]',
    softClass:
      'bg-[oklch(0.66_0.12_75/0.15)] text-[oklch(0.45_0.1_75)] dark:bg-[oklch(0.74_0.1_75/0.15)] dark:text-[oklch(0.84_0.07_75)]',
    swatchClass: 'bg-[oklch(0.66_0.12_75)] dark:bg-[oklch(0.74_0.1_75)]',
    ringClass: 'ring-[oklch(0.66_0.12_75)] dark:ring-[oklch(0.74_0.1_75)]'
  },
  lime: {
    key: 'lime',
    labelKey: 'color.lime',
    dotClass: 'bg-[oklch(0.66_0.12_125)] dark:bg-[oklch(0.74_0.1_125)]',
    barClass: 'bg-[oklch(0.66_0.12_125)] dark:bg-[oklch(0.74_0.1_125)]',
    borderClass: 'border-l-[oklch(0.66_0.12_125)] dark:border-l-[oklch(0.74_0.1_125)]',
    softClass:
      'bg-[oklch(0.66_0.12_125/0.15)] text-[oklch(0.45_0.1_125)] dark:bg-[oklch(0.74_0.1_125/0.15)] dark:text-[oklch(0.84_0.07_125)]',
    swatchClass: 'bg-[oklch(0.66_0.12_125)] dark:bg-[oklch(0.74_0.1_125)]',
    ringClass: 'ring-[oklch(0.66_0.12_125)] dark:ring-[oklch(0.74_0.1_125)]'
  },
  emerald: {
    key: 'emerald',
    labelKey: 'color.emerald',
    dotClass: 'bg-[oklch(0.66_0.12_160)] dark:bg-[oklch(0.74_0.1_160)]',
    barClass: 'bg-[oklch(0.66_0.12_160)] dark:bg-[oklch(0.74_0.1_160)]',
    borderClass: 'border-l-[oklch(0.66_0.12_160)] dark:border-l-[oklch(0.74_0.1_160)]',
    softClass:
      'bg-[oklch(0.66_0.12_160/0.15)] text-[oklch(0.45_0.1_160)] dark:bg-[oklch(0.74_0.1_160/0.15)] dark:text-[oklch(0.84_0.07_160)]',
    swatchClass: 'bg-[oklch(0.66_0.12_160)] dark:bg-[oklch(0.74_0.1_160)]',
    ringClass: 'ring-[oklch(0.66_0.12_160)] dark:ring-[oklch(0.74_0.1_160)]'
  },
  teal: {
    key: 'teal',
    labelKey: 'color.teal',
    dotClass: 'bg-[oklch(0.66_0.12_190)] dark:bg-[oklch(0.74_0.1_190)]',
    barClass: 'bg-[oklch(0.66_0.12_190)] dark:bg-[oklch(0.74_0.1_190)]',
    borderClass: 'border-l-[oklch(0.66_0.12_190)] dark:border-l-[oklch(0.74_0.1_190)]',
    softClass:
      'bg-[oklch(0.66_0.12_190/0.15)] text-[oklch(0.45_0.1_190)] dark:bg-[oklch(0.74_0.1_190/0.15)] dark:text-[oklch(0.84_0.07_190)]',
    swatchClass: 'bg-[oklch(0.66_0.12_190)] dark:bg-[oklch(0.74_0.1_190)]',
    ringClass: 'ring-[oklch(0.66_0.12_190)] dark:ring-[oklch(0.74_0.1_190)]'
  },
  sky: {
    key: 'sky',
    labelKey: 'color.sky',
    dotClass: 'bg-[oklch(0.66_0.12_235)] dark:bg-[oklch(0.74_0.1_235)]',
    barClass: 'bg-[oklch(0.66_0.12_235)] dark:bg-[oklch(0.74_0.1_235)]',
    borderClass: 'border-l-[oklch(0.66_0.12_235)] dark:border-l-[oklch(0.74_0.1_235)]',
    softClass:
      'bg-[oklch(0.66_0.12_235/0.15)] text-[oklch(0.45_0.1_235)] dark:bg-[oklch(0.74_0.1_235/0.15)] dark:text-[oklch(0.84_0.07_235)]',
    swatchClass: 'bg-[oklch(0.66_0.12_235)] dark:bg-[oklch(0.74_0.1_235)]',
    ringClass: 'ring-[oklch(0.66_0.12_235)] dark:ring-[oklch(0.74_0.1_235)]'
  },
  indigo: {
    key: 'indigo',
    labelKey: 'color.indigo',
    dotClass: 'bg-[oklch(0.66_0.12_275)] dark:bg-[oklch(0.74_0.1_275)]',
    barClass: 'bg-[oklch(0.66_0.12_275)] dark:bg-[oklch(0.74_0.1_275)]',
    borderClass: 'border-l-[oklch(0.66_0.12_275)] dark:border-l-[oklch(0.74_0.1_275)]',
    softClass:
      'bg-[oklch(0.66_0.12_275/0.15)] text-[oklch(0.45_0.1_275)] dark:bg-[oklch(0.74_0.1_275/0.15)] dark:text-[oklch(0.84_0.07_275)]',
    swatchClass: 'bg-[oklch(0.66_0.12_275)] dark:bg-[oklch(0.74_0.1_275)]',
    ringClass: 'ring-[oklch(0.66_0.12_275)] dark:ring-[oklch(0.74_0.1_275)]'
  },
  violet: {
    key: 'violet',
    labelKey: 'color.violet',
    dotClass: 'bg-[oklch(0.66_0.12_305)] dark:bg-[oklch(0.74_0.1_305)]',
    barClass: 'bg-[oklch(0.66_0.12_305)] dark:bg-[oklch(0.74_0.1_305)]',
    borderClass: 'border-l-[oklch(0.66_0.12_305)] dark:border-l-[oklch(0.74_0.1_305)]',
    softClass:
      'bg-[oklch(0.66_0.12_305/0.15)] text-[oklch(0.45_0.1_305)] dark:bg-[oklch(0.74_0.1_305/0.15)] dark:text-[oklch(0.84_0.07_305)]',
    swatchClass: 'bg-[oklch(0.66_0.12_305)] dark:bg-[oklch(0.74_0.1_305)]',
    ringClass: 'ring-[oklch(0.66_0.12_305)] dark:ring-[oklch(0.74_0.1_305)]'
  },
  pink: {
    key: 'pink',
    labelKey: 'color.pink',
    dotClass: 'bg-[oklch(0.66_0.12_350)] dark:bg-[oklch(0.74_0.1_350)]',
    barClass: 'bg-[oklch(0.66_0.12_350)] dark:bg-[oklch(0.74_0.1_350)]',
    borderClass: 'border-l-[oklch(0.66_0.12_350)] dark:border-l-[oklch(0.74_0.1_350)]',
    softClass:
      'bg-[oklch(0.66_0.12_350/0.15)] text-[oklch(0.45_0.1_350)] dark:bg-[oklch(0.74_0.1_350/0.15)] dark:text-[oklch(0.84_0.07_350)]',
    swatchClass: 'bg-[oklch(0.66_0.12_350)] dark:bg-[oklch(0.74_0.1_350)]',
    ringClass: 'ring-[oklch(0.66_0.12_350)] dark:ring-[oklch(0.74_0.1_350)]'
  }
};

export function categoryColorMeta(color: CategoryColor): CategoryColorMeta {
  return CATEGORY_COLOR_META[color];
}

export function hashCategoryColor(key: string): CategoryColor {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return CATEGORY_COLOR_KEYS[(hash >>> 0) % CATEGORY_COLOR_KEYS.length]!;
}

export function buildCategoryColorMap(
  categories: readonly Category[]
): ReadonlyMap<CategoryId, CategoryColor> {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const resolved = new Map<CategoryId, CategoryColor>();

  for (const category of categories) {
    if (resolved.has(category.id)) continue;

    const path: Category[] = [];
    const seen = new Set<string>();
    let current: Category | undefined = category;
    let explicit: CategoryColor | null = null;

    while (current !== undefined && !seen.has(current.id)) {
      seen.add(current.id);
      path.push(current);
      if (current.color !== null) {
        explicit = current.color;
        break;
      }
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }

    const root = path[path.length - 1];
    const color = explicit ?? hashCategoryColor(root?.id ?? category.id);
    for (const item of path) resolved.set(item.id, color);
  }

  return resolved;
}

export function resolveCategoryColor(
  categoryId: CategoryId | null,
  categories: readonly Category[]
): CategoryColor {
  if (categoryId === null) return hashCategoryColor('');
  return (
    buildCategoryColorMap(categories).get(categoryId) ?? hashCategoryColor(categoryId)
  );
}

export function suggestCategoryColor(categories: readonly Category[]): CategoryColor {
  const used = new Set<CategoryColor>();
  for (const category of categories) {
    if (category.parentId === null && category.color !== null) used.add(category.color);
  }
  return CATEGORY_COLOR_KEYS.find((color) => !used.has(color)) ?? CATEGORY_COLOR_KEYS[0];
}
