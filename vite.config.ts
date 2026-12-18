import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Rutas relativas: necesario para empaquetar luego con Capacitor.
  base: './',
  // unity/ no es parte de la web; vigilarlo falla con Unity abierto (bloquea Temp/UnityLockfile).
  server: { port: 5173, watch: { ignored: ['**/unity/**'] } },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
