/**
 * Daño que recibe un combatiente: armadura con rendimientos decrecientes,
 * combinada con otras reducciones multiplicando. Redondeado, mínimo 1.
 */
export function calcularDanoRecibido(dano: number, armadura: number, k: number, reduccionPasiva = 0): number {
  if (dano <= 0) return 0;
  const factor = (k / (k + Math.max(0, armadura))) * (1 - reduccionPasiva);
  return Math.max(1, Math.round(dano * factor));
}
