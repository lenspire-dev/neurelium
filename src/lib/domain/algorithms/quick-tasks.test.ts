import { describe, expect, test } from 'bun:test';
import { parseQuickTaskLines } from './quick-tasks';

describe('parseQuickTaskLines', () => {
  test('parses plain lines and strips empty lines', () => {
    const raw = `
      Matematik tekrar

      Fizik soru çöz
    `;
    expect(parseQuickTaskLines(raw)).toEqual([
      { title: 'Matematik tekrar' },
      { title: 'Fizik soru çöz' },
    ]);
  });

  test('strips bullet and numbered list prefixes', () => {
    const raw = [
      '- Birinci görev',
      '* İkinci görev',
      '• Üçüncü görev',
      '1. Dördüncü görev',
      '12. On ikinci görev',
    ].join('\n');

    expect(parseQuickTaskLines(raw)).toEqual([
      { title: 'Birinci görev' },
      { title: 'İkinci görev' },
      { title: 'Üçüncü görev' },
      { title: 'Dördüncü görev' },
      { title: 'On ikinci görev' },
    ]);
  });

  test('extracts trailing #1..#5 weight tags', () => {
    const raw = [
      'Türev test çöz #4',
      '- Biyoloji özet #1',
      '2. Deneme analizi #5',
      'İngilizce kelime #2   ',
      'Kimya denge #3',
    ].join('\r\n');

    expect(parseQuickTaskLines(raw)).toEqual([
      { title: 'Türev test çöz', weight: 4 },
      { title: 'Biyoloji özet', weight: 1 },
      { title: 'Deneme analizi', weight: 5 },
      { title: 'İngilizce kelime', weight: 2 },
      { title: 'Kimya denge', weight: 3 },
    ]);
  });

  test('ignores out-of-range tags, inline tags, and marker-only lines', () => {
    const raw = [
      'Test #0',
      'Test #6',
      'C#4 programlama',
      'Konu #3 devamı',
      '- ',
      '*   ',
      '1. ',
      '#4',
      '- #2',
    ].join('\n');

    expect(parseQuickTaskLines(raw)).toEqual([
      { title: 'Test #0' },
      { title: 'Test #6' },
      { title: 'C#4 programlama' },
      { title: 'Konu #3 devamı' },
    ]);
  });

  test('omits weight property when not provided', () => {
    const [first] = parseQuickTaskLines('Sadece başlık');
    expect(first).toEqual({ title: 'Sadece başlık' });
    expect(first !== undefined && 'weight' in first).toBe(false);
    expect(first !== undefined && 'estimatedMinutes' in first).toBe(false);
  });

  test('extracts optional ~30m duration suffix alone or alongside #1..#5 in either order', () => {
    const raw = [
      'Türev test çöz ~30m',
      '- Biyoloji özet #4 ~45m',
      '1. Kimya denge ~20m #2',
      'Geçersiz süre ~0m',
      '~30m',
    ].join('\n');

    expect(parseQuickTaskLines(raw)).toEqual([
      { title: 'Türev test çöz', estimatedMinutes: 30 },
      { title: 'Biyoloji özet', weight: 4, estimatedMinutes: 45 },
      { title: 'Kimya denge', weight: 2, estimatedMinutes: 20 },
      { title: 'Geçersiz süre ~0m' },
    ]);
  });
});
