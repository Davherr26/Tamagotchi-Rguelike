// Crea en /arte los PNG provisionales que falten (npm run arte). Nunca sobrescribe una imagen que ya exista.
// - Iconos, estados y marcadores del mapa: su icono de Material Symbols en blanco (el juego le pone el color).
// - Lo demás: fondo del color de su tipo (data/arte.json) con el nombre escrito.
// - Ejemplo de animación: el perro con "reposo" y "ataque" de 4 cuadros.
// La lista de qué lleva imagen es la misma que CatalogoArte.Elementos (unity/Assets/Juego/Core/Recursos.cs).
import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import * as fontkit from 'fontkit';

const leer = (f) => JSON.parse(fs.readFileSync(path.join('data', f), 'utf8'));
const tipos = leer('arte.json');
const archivo = (id, json) => (json?.endsWith('.png') ? json : `${id}.png`);
const material = (json) => (json && !json.endsWith('.png') ? json : null);

const elementos = [];
const add = (tipo, id, nombre, json, conMaterial = false) =>
  elementos.push({ tipo, id, nombre: nombre?.es ?? id, archivo: archivo(id, json), material: conMaterial ? material(json) : null });
for (const x of leer('mascotas.json')) add('mascotas', x.id, x.nombre, x.icono);
for (const x of [...leer('enemigos.json'), ...leer('invocaciones.json')]) add('enemigos', x.id, x.nombre, x.icono);
for (const x of leer('cartas.json')) add('cartas', x.id, x.nombre, x.icono);
for (const x of leer('objetos.json')) add('objetos', x.id, x.nombre, x.icono);
for (const x of leer('estados.json')) add('estados', x.id, x.nombre, x.icono, true);
const iconos = leer('iconos.json');
for (const g of ['tiposCarta', 'efectos', 'interfaz']) for (const [k, v] of Object.entries(iconos[g])) add('iconos', k, null, v, true);
for (const x of leer('nodos.json')) add('ui', x.id, x.nombre, x.icono.simbolo, true);
for (const x of leer('recorridos.json')) add('fondos', x.id, x.nombre, x.icono);

// Material Symbols Rounded (la misma fuente que la web): nombre → dibujo.
const fuente = fontkit.create(fs.readFileSync('node_modules/material-symbols/material-symbols-rounded.woff2'));
function svgIcono(nombre, w, h) {
  const glifos = fuente.layout(nombre).glyphs;
  if (glifos.length !== 1 || !glifos[0].path.commands.length) return null;
  const g = glifos[0], b = g.path.bbox, lado = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const k = (Math.min(w, h) * 0.84) / lado;
  // Las fuentes tienen la y hacia arriba: se invierte y se centra.
  const tx = w / 2 - ((b.minX + b.maxX) / 2) * k, ty = h / 2 + ((b.minY + b.maxY) / 2) * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path transform="translate(${tx} ${ty}) scale(${k} ${-k})" d="${g.path.toSVG()}" fill="#ffffff"/></svg>`;
}

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function svgProvisional(t, e, w, h, extra = '', dx = 0, dy = 0) {
  const f = Math.max(10, Math.min(w, h) / 9);
  // Tamaño de letra para que el texto quepa a lo ancho (aproximado: 0,6 del tamaño por letra).
  const cabe = (texto, max) => Math.min(max, (w * 0.88) / (texto.length * 0.6));
  const sub = extra || `${e.tipo} · provisional · ${w}×${h}`;
  // abajo-centro: una marca en el punto de apoyo (los pies).
  const apoyo = t.apoyo === 'abajo-centro' ? `<path d="M${w / 2 - f} ${h - 2} L${w / 2} ${h - f - 2} L${w / 2 + f} ${h - 2} Z" fill="#ffffff" opacity="0.6"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="${f / 2}" fill="${t.color}" stroke="#ffffff" stroke-opacity="0.35" stroke-width="4"/>
  ${apoyo}
  <g transform="translate(${dx} ${dy})">
    <text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-family="Segoe UI, Arial" font-weight="bold" font-size="${cabe(e.nombre, f * 1.4)}" fill="#ffffff">${esc(e.nombre)}</text>
    <text x="${w / 2}" y="${h / 2 + f * 1.4}" text-anchor="middle" font-family="Segoe UI, Arial" font-size="${cabe(sub, f * 0.8)}" fill="#ffffff" opacity="0.75">${esc(sub)}</text>
  </g>
</svg>`;
}

let creados = 0;
function escribir(ruta, svg) {
  if (fs.existsSync(ruta)) return;
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const png = new Resvg(svg, { font: { loadSystemFonts: true, defaultFontFamily: 'Arial' } }).render().asPng();
  fs.writeFileSync(ruta, png);
  creados++;
}

for (const e of elementos) {
  const t = tipos[e.tipo];
  const svg = (e.material && svgIcono(e.material, t.ancho, t.alto)) || svgProvisional(t, e, t.ancho, t.alto);
  escribir(path.join('arte', e.tipo, e.archivo), svg);
}

// Ejemplo de animación: el perro respira (reposo) y salta hacia delante (ataque).
const perro = elementos.find((e) => e.tipo === 'mascotas' && e.id === 'perro');
if (perro) {
  const t = tipos.mascotas;
  const pasos = { reposo: [[0, 0], [0, -8], [0, -14], [0, -8]], ataque: [[0, 0], [-20, 4], [60, -30], [25, -10]] };
  for (const [anim, mov] of Object.entries(pasos))
    mov.forEach(([dx, dy], i) =>
      escribir(path.join('arte', 'mascotas', 'perro', `${anim}_${String(i + 1).padStart(2, '0')}.png`),
        svgProvisional(t, perro, t.ancho, t.alto, `${anim} ${i + 1}/${mov.length}`, dx, dy)));
}
console.log(`PNG creados: ${creados} (los que ya existían no se tocan).`);
