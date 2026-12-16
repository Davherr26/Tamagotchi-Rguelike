import { describe, expect, it } from 'vitest';
import { calcularDanoRecibido } from '../src/core/combat/damage';

const K = 20;

describe('armadura', () => {
  it('armadura 0: recibe el daño completo', () => {
    expect(calcularDanoRecibido(10, 0, K)).toBe(10);
  });

  it('armadura igual a K: reduce a la mitad', () => {
    expect(calcularDanoRecibido(10, 20, K)).toBe(5);
  });

  it('armadura muy alta: nunca llega al 100 %, queda el mínimo de 1', () => {
    expect(calcularDanoRecibido(10, 1_000_000, K)).toBe(1);
    expect(calcularDanoRecibido(1000, 380, K)).toBe(50); // 95 % de reducción, no 100 %
  });

  it('se combina con la pasiva multiplicando', () => {
    // armadura 20 = 50 %, pasiva 20 % → total 1 − 0,5 × 0,8 = 60 %
    expect(calcularDanoRecibido(10, 20, K, 0.2)).toBe(4);
  });

  it('daño mínimo de 1', () => {
    expect(calcularDanoRecibido(1, 100, K)).toBe(1); // 1 × 20/120 = 0,17 → 1
    expect(calcularDanoRecibido(2, 1000, K, 0.9)).toBe(1);
  });

  it('daño 0 sigue siendo 0', () => {
    expect(calcularDanoRecibido(0, 0, K)).toBe(0);
  });
});
