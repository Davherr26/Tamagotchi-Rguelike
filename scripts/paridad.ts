import { writeFileSync } from 'node:fs';
import { realData } from '../tests/helpers';
import { ARCHIVO_CASA, ARCHIVO_EXPEDICIONES, ARCHIVO_PARIDAD, generarParidad, generarParidadCasa, generarParidadExpediciones } from '../tests/paridad';

writeFileSync(ARCHIVO_PARIDAD, generarParidad(realData()));
writeFileSync(ARCHIVO_EXPEDICIONES, generarParidadExpediciones(realData()));
writeFileSync(ARCHIVO_CASA, generarParidadCasa(realData()));
console.log(`Escritos ${ARCHIVO_PARIDAD}, ${ARCHIVO_EXPEDICIONES} y ${ARCHIVO_CASA}`);
