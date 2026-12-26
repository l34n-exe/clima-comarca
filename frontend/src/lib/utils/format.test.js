import { describe, expect, it } from 'vitest';
import { compass, hhmm, num } from './format.js';

describe('format utilities', () => {
  it('formats a numeric value with one decimal by default', () => {
    expect(num(18)).toBe('18,0');
  });

  it('returns the matching compass direction', () => {
    expect(compass(0)).toBe('N');
    expect(compass(90)).toBe('E');
    expect(compass(225)).toBe('SO');
  });

  it('extracts an hour and minute from an ISO timestamp', () => {
    expect(hhmm('2026-12-26T14:35:00')).toBe('14:35');
  });
});
