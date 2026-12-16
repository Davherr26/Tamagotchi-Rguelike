import { describe, expect, it } from 'vitest';
import { computeLayout } from '../src/layout/layout';

describe('computeLayout', () => {
  it('móvil en vertical: una columna', () => {
    const l = computeLayout(390, 844);
    expect(l.orientation).toBe('vertical');
    expect(l.columns).toBe(1);
  });

  it('móvil girado: horizontal con dos columnas', () => {
    const l = computeLayout(844, 390);
    expect(l.orientation).toBe('horizontal');
    expect(l.columns).toBe(2);
  });

  it('PC grande: tres columnas', () => {
    expect(computeLayout(1920, 1080).columns).toBe(3);
  });

  it('letra y márgenes dentro de límites legibles', () => {
    for (const [w, h] of [[320, 568], [390, 844], [1920, 1080], [3840, 2160]]) {
      const l = computeLayout(w, h);
      expect(l.fontSize).toBeGreaterThanOrEqual(13);
      expect(l.fontSize).toBeLessThanOrEqual(22);
      expect(l.margin).toBeGreaterThanOrEqual(10);
    }
  });
});
