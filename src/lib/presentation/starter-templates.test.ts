import { describe, expect, test } from 'bun:test';
import { countCategoryImport, parseCategoryImport } from './json-import';
import { getStarterTemplates } from './starter-templates';

describe('getStarterTemplates', () => {
  test('returns exam, dev, and language templates for both locales', () => {
    for (const locale of ['tr', 'en'] as const) {
      const templates = getStarterTemplates(locale);
      expect(templates.map((tpl) => tpl.id)).toEqual(['exam', 'dev', 'language']);
      for (const tpl of templates) {
        expect(tpl.label.trim().length).toBeGreaterThan(0);
        expect(tpl.description.trim().length).toBeGreaterThan(0);
        const parsed = parseCategoryImport(JSON.stringify(tpl.category));
        expect(parsed).toEqual(tpl.category);
        const counts = countCategoryImport(parsed);
        expect(counts.categories).toBeGreaterThanOrEqual(2);
        expect(counts.topics).toBeGreaterThanOrEqual(3);
        expect(counts.tasks).toBeGreaterThanOrEqual(6);
      }
    }
  });
});
