import { describe, expect, it } from 'vitest';
import { hasMeaningfulFieldValue } from '@/lib/domain/display';

describe('Client Profile Optional Field Display', () => {
  it('treats null, empty, spaces, dashes, and None as not added', () => {
    expect(hasMeaningfulFieldValue(null)).toBe(false);
    expect(hasMeaningfulFieldValue(undefined)).toBe(false);
    expect(hasMeaningfulFieldValue('')).toBe(false);
    expect(hasMeaningfulFieldValue('   ')).toBe(false);
    expect(hasMeaningfulFieldValue('-')).toBe(false);
    expect(hasMeaningfulFieldValue(' - ')).toBe(false);
    expect(hasMeaningfulFieldValue('—')).toBe(false);
    expect(hasMeaningfulFieldValue(' — ')).toBe(false);
    expect(hasMeaningfulFieldValue('None')).toBe(false);
    expect(hasMeaningfulFieldValue('none')).toBe(false);
    expect(hasMeaningfulFieldValue(' NONE ')).toBe(false);
  });

  it('recognizes real emergency contact and address values', () => {
    expect(hasMeaningfulFieldValue('Suresh Nair (+91 98201 45111)')).toBe(true);
    expect(hasMeaningfulFieldValue('402 Sea Breeze, Bandra West')).toBe(true);
  });
});
