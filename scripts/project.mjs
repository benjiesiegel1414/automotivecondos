// Projects every community's lat/lng onto the site's 975x610 US map (d3 geoAlbersUsa, same as us-atlas states-albers-10m).
// Writes data/map-xy.json { slug: [x, y] }. Run before generate.js (generate.js calls it automatically when d3-geo is installed).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { geoAlbersUsa } from 'd3-geo';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'communities.json'), 'utf8'));
const proj = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const out = {};
let miss = 0;
for (const c of data.communities) {
  const p = (c.lat != null && c.lng != null) ? proj([c.lng, c.lat]) : null;
  if (p) out[c.slug] = [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]; else miss++;
}
const metros = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'metros.json'), 'utf8')).metros;
for (const m of metros) { const p = proj([m.lng, m.lat]); if (p) out['metro:' + m.city.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + m.st.toLowerCase()] = [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]; }
fs.writeFileSync(path.join(ROOT, 'data', 'map-xy.json'), JSON.stringify(out));
console.log('Map coords:', Object.keys(out).length, 'projected,', miss, 'missing');
