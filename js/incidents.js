/*
  incidents.js: the Crime view's dots: single offenses reported to police, in the cities that publish them.

  n/meta.json lists the cities and tiles; n/8_x_y.wasm (zoom-8 tiles, gzipped): header (people.js), then x, y
  (uint16 × n), the type (uint8 × n, see TYPES) and the month (uint8 × n, 0 = the first month in the file). Departments move each
  location to the block or street corner, so many dots share a spot. Sexual offenses are left out on purpose.
*/
const TYPES = [
  // violent and property crimes are never on the map together, so they can share colors
  ['Homicide', '#e00000'],
  ['Robbery', '#7b2fd0'],
  ['Aggravated assault', '#1c7ed6'],
  ['Burglary', '#7b2fd0'],
  ['Theft', '#1c7ed6'],
  ['Vehicle theft', '#0b9e84'],
];
const INC = { meta: null, tiles: new Map(), loading: new Set() };
const INC_FROM = 9.5; // incidents show from this zoom
const typesOn = () => (measure === 'violent' ? [0, 1, 2] : [3, 4, 5]);
const wantIncidents = () => VIEW === 'crime' && SHOW_PEOPLE && !!INC.meta && map.getZoom() >= INC_FROM + later();

function incidentKeys() {
  const b = map.getBounds(),
    out = [];
  for (let x = tileX(b.getWest(), 256); x <= tileX(b.getEast(), 256); x++)
    for (let y = tileY(b.getNorth(), 256); y <= tileY(b.getSouth(), 256); y++) if (INC.meta.tiles[x + '_' + y]) out.push(x + '_' + y);
  return out;
}

async function showIncidents() {
  if (!INC.meta) {
    try {
      INC.meta = await fetchJSON('n/meta.json');
    } catch (e) {
      return;
    }
    setHeader();
  }
  if (wantIncidents())
    for (const k of incidentKeys()) {
      if (INC.tiles.has(k) || INC.loading.has(k)) continue;
      INC.loading.add(k);
      gunzipAB('n/8_' + k + '.wasm')
        .then((ab) => {
          const { west, south, east, north, n } = readHeader(ab),
            at = (from, to, Type) => new Type(ab.slice(HEADER + from * n, HEADER + to * n));
          const d = { n, ...placeDots(at(0, 2, Uint16Array), at(2, 4, Uint16Array), west, south, east, north), code: at(4, 5, Uint8Array), month: at(5, 6, Uint8Array), buf: null };
          fanOut(d);
          INC.tiles.set(k, d);
          if (VIEW === 'crime') (renderIncidents(), applyMeasure());
        })
        .catch(() => {})
        .finally(() => INC.loading.delete(k));
    }
  renderIncidents();
}

// reports at the same corner would hide each other: fan them out in a small spiral, a few metres apart, so a busy corner
// looks busy. Violent and property crimes each get their own spiral. d.spot keeps the true corner of each.
function fanOut(d) {
  const seen = new Map(),
    toX = 65535 / ((d.box[2] - d.box[0]) * d.metres),
    toY = 65535 / ((d.box[3] - d.box[1]) * d.metres);
  d.spot = new Uint32Array(d.n);
  for (let i = 0; i < d.n; i++) {
    const at = (d.spot[i] = d.xy[2 * i] * 65536 + d.xy[2 * i + 1]),
      key = at * 2 + (d.code[i] < 3 ? 0 : 1),
      k = seen.get(key) || 0;
    seen.set(key, k + 1);
    if (!k) continue;
    const r = 5 * Math.sqrt(k),
      a = k * 2.39996; // the golden angle
    d.xy[2 * i] = Math.max(0, Math.min(65535, d.xy[2 * i] + r * Math.cos(a) * toX));
    d.xy[2 * i + 1] = Math.max(0, Math.min(65535, d.xy[2 * i + 1] + r * Math.sin(a) * toY));
  }
}

function renderIncidents() {
  const was = PDRAW.length > 0,
    z = map.getZoom();
  PDRAW = wantIncidents()
    ? incidentKeys()
        .filter((k) => INC.tiles.has(k))
        .map((k) => Object.assign(INC.tiles.get(k), { radius: 4, least: 0.9 + 0.3 * Math.max(0, z - INC_FROM), most: 7, opacity: 0.75 }))
    : [];
  const palette = new Uint8Array(1024); // the other kind of crime stays invisible
  for (const t of typesOn()) palette.set([1, 3, 5].map((i) => parseInt(TYPES[t][1].slice(i, i + 2), 16)).concat(255), 4 * t);
  peopleLayer.palette = palette;
  if (PDRAW.length && !map.getLayer('people-dots')) map.addLayer(peopleLayer, belowNames().beforeId);
  if (map.getLayer('people-dots')) map.triggerRepaint();
  if (was !== PDRAW.length > 0) {
    syncNames();
    applyAreaLayerStyle();
  }
  incidentLegend();
}

// how many of each type are in view, under the FBI's rate
function incidentLegend() {
  const box = document.getElementById('raceLegend');
  box.hidden = !PDRAW.length;
  if (!PDRAW.length) return;
  const b = map.getBounds(),
    cnt = new Array(6).fill(0);
  for (const d of PDRAW) {
    const [X0, Y0, X1, Y1] = inBox(d.box, mercX(b.getWest()), mercY(b.getNorth()), mercX(b.getEast()), mercY(b.getSouth()));
    for (let i = 0; i < d.n; i++) if (d.xy[2 * i] >= X0 && d.xy[2 * i] <= X1 && d.xy[2 * i + 1] >= Y0 && d.xy[2 * i + 1] <= Y1) cnt[d.code[i]]++;
  }
  const tot = typesOn().reduce((a, t) => a + cnt[t], 0);
  box.innerHTML =
    legendRows(typesOn().map((t) => [TYPES[t][1], TYPES[t][0], cnt[t].toLocaleString(), tot ? ((100 * cnt[t]) / tot).toFixed(0) + '%' : '—'])) +
    `<p class="note">Each dot is one offense reported to city police, ${INC_PERIOD}. Locations are rounded to the block. Sexual offenses are left out. A department's own counts can differ from the FBI's.</p>`;
}
const INC_PERIOD = 'December 2025 to November 2026';
const incMonth = (m) => new Date(Date.UTC(2025, 11 + m, 15)).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// tooltip: everything reported at the spot nearest the pointer
function incidentTip(point) {
  if (VIEW !== 'crime' || !PDRAW.length) return null;
  const at = map.unproject(point),
    X = mercX(at.lng),
    Y = mercY(at.lat),
    unit = 1 / (512 * 2 ** map.getZoom()),
    on = typesOn();
  let best = (12 * unit) ** 2,
    spot = null;
  const each = (f) => {
    for (const d of PDRAW) {
      const sx = (d.box[2] - d.box[0]) / 65535,
        sy = (d.box[3] - d.box[1]) / 65535;
      if (X < d.box[0] - 20 * unit || X > d.box[2] + 20 * unit) continue;
      for (let i = 0; i < d.n; i++) if (on.includes(d.code[i])) f(d.box[0] + d.xy[2 * i] * sx, d.box[1] + d.xy[2 * i + 1] * sy, d, i);
    }
  };
  each((x, y, d, i) => {
    const q = (x - X) ** 2 + (y - Y) ** 2;
    if (q < best) [best, spot] = [q, [d, d.spot[i]]];
  });
  if (!spot) return null;
  const here = new Map();
  each((x, y, d, i) => {
    if (d !== spot[0] || d.spot[i] !== spot[1]) return;
    if (!here.has(d.code[i])) here.set(d.code[i], []);
    here.get(d.code[i]).push(d.month[i]);
  });
  const all = [...here.values()].reduce((a, m) => a + m.length, 0);
  return (
    tipTitle(all === 1 ? 'One report on this block' : all + ' reports on this block') +
    [...here].sort((a, b) => a[0] - b[0]).map(([t, m]) => tipRow(TYPES[t][0], m.length === 1 ? incMonth(m[0]) : String(m.length))).join('') +
    tipNote('Reported to police, ' + INC_PERIOD)
  );
}
