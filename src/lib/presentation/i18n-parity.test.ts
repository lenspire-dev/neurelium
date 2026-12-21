import { describe, expect, test } from 'bun:test';
import { en, type MessageKey } from '../i18n/en';
import { tr } from '../i18n/tr';

function extractPlaceholders(template: string): string[] {
  const names = new Set<string>();
  for (const match of template.matchAll(/\{(\w+)\}/g)) {
    const name = match[1];
    if (name !== undefined) names.add(name);
  }
  return [...names].sort();
}

describe('i18n parity (en ↔ tr)', () => {
  const enKeys = Object.keys(en).sort();
  const trKeys = Object.keys(tr).sort();

  test('has identical keys in en and tr', () => {
    expect(trKeys).toEqual(enKeys);
  });

  test('contains no empty translation values', () => {
    for (const key of enKeys as MessageKey[]) {
      expect(en[key].trim().length, `en["${key}"] is empty`).toBeGreaterThan(0);
      expect(tr[key].trim().length, `tr["${key}"] is empty`).toBeGreaterThan(0);
    }
  });

  test('matches {param} placeholders for every key', () => {
    for (const key of enKeys as MessageKey[]) {
      expect(extractPlaceholders(tr[key]), `placeholder mismatch for "${key}"`).toEqual(
        extractPlaceholders(en[key])
      );
    }
  });
});
