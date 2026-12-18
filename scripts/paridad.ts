import { writeFileSync } from 'node:fs';
import { realData } from '../tests/helpers';
import { ARCHIVO_EXPEDICIONES, ARCHIVO_PARIDAD, generarParidad, generarParidadExpediciones } from '../tests/paridad';

writeFileSync(ARCHIVO_PARIDAD, generarParidad(realData()));
writeFileSync(ARCHIVO_EXPEDICIONES, generarParidadExpediciones(realData()));
console.log(`Escritos ${ARCHIVO_PARIDAD} y ${ARCHIVO_EXPEDICIONES}`);
