import { writeFileSync } from 'node:fs';
import { realData } from '../tests/helpers';
import { ARCHIVO_PARIDAD, generarParidad } from '../tests/paridad';

writeFileSync(ARCHIVO_PARIDAD, generarParidad(realData()));
console.log(`Escrito ${ARCHIVO_PARIDAD}`);
