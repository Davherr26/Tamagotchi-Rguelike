import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Rutas relativas: necesario para empaquetar luego con Capacitor.
  base: './',
  server: { port: 5173 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
