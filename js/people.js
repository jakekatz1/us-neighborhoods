/*
  people.js: dots that stand for people, households, workers or homes, counted by the Census.
    Race     one dot per person       2020 Census, by block
    Income   one dot per household    }
    Commute  one dot per worker       } Census survey 2020–2024, by block group
    Age      one dot per home         } (Age: only where buildings.js has no real building)

  Zoomed out, ready-made dots are loaded (each standing for 500, then 100). From zoom 8 the page makes the dots itself:
  1 per 20 (or 10), then 1 per 4, then one for every person or household. Each lands at a random spot inside its own Census
  block's footprint (a rectangle turned to the street grid), so streets, parks and water stay empty. Survey counts are for
  block groups; they are shared out over the group's blocks by population. No dot is a particular person or home.

  File formats (all gzipped, little-endian):
    ready-made dots   header (west, south, east, north: float64; count n: uint32), then x (uint16 × n), y (uint16 × n),
                      group (uint8 × n); x and y are scaled to the header's box
    block tiles, d/b  the same header, then center x, y (uint16 × n), half-length, half-width in metres (uint16 × n),
                      angle (uint8 × n, in 1/256ths of a half turn), then people per race group (uint16 × n, 8 times)
    survey counts for the same blocks, p/b
                      G (uint32), people (uint32 × G), counts (uint16 × G, 32 times: 16 income steps, 6 ways to work,
                      10 building ages), then each block's block group (uint16 × n) and whether real buildings are on
                      the Age map there (uint8 × n)
*/

const HEADER = 36;
function readHeader(ab) {
  const dv = new DataView(ab);
  return {
    west: dv.getFloat64(0, true),
    south: dv.getFloat64(8, true),
    east: dv.getFloat64(16, true),
    north: dv.getFloat64(24, true),
    n: dv.getUint32(32, true),
  };
}

// web-map tile numbers for a longitude / latitude at n tiles across
const tileX = (lon, n) => Math.floor(((lon + 180) / 360) * n);
const tileY = (lat, n) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);

const PEOPLE = {
  race: {
    one: 'person',
    many: 'people',
    groups: [
      ['White', '#3f7fd8'],
      ['Black', '#2fa84f'],
      ['Hispanic or Latino', '#f0a11f'],
      ['Asian', '#e2483d'],
      ['Native American', '#9b6a3c'],
      ['Pacific Islander', '#b65ac9'],
      ['Other', '#7d7f86'],
      ['Two or more', '#3fc0bd'],
    ],
  },
  income: {
    file: 'i',
    at: 0, // where its counts start among the 32
    one: 'household',
    many: 'households',
    // the survey's 16 income steps, by a value inside each
    values: [7500, 12500, 17500, 22500, 27500, 32500, 37500, 42500, 47500, 55e3, 67500, 87500, 112500, 137500, 175e3, 260e3],
  },
  commute: {
    file: 'c',
    at: 16,
    one: 'worker',
    many: 'workers',
    groups: [
      ['Drove alone', '#7f9cc9'],
      ['Carpooled', '#8a5bd6'],
      ['Transit', '#f07f1a'],
      ['Walked or biked', '#16a35a'],
      ['Worked from home', '#e23b78'],
      ['Other', '#8c7a5c'],
    ],
  },
  age: {
    file: 'h',
    at: 22,
    one: 'home',
    many: 'homes',
    values: [1930, 1945, 1955, 1965, 1975, 1985, 1995, 2005, 2015, 2022], // "1939 or earlier", the 1940s, ...
  },
};

let SHOW_PEOPLE = true; // the first "Show" button (Households, Workers, Homes); off: the areas alone
// the set of dots this view shows, or null
const peopleSet = () => (VIEW === 'race' || (SHOW_PEOPLE && PEOPLE[VIEW]) ? VIEW : null);
// Race and Commute have a color per group, listed in the legend; Income and Age use the color ramp
const groupedDots = () => !!peopleSet() && !!PEOPLE[VIEW].groups;

let RACE_META = null, // d/meta.json: which tiles exist, and national totals
  PEOPLE_META = null; // p/meta.json, for the other sets
const DOTS = new Map(), // ready-made dot files
  BLOCKS = new Map(), // block tiles
  PLOAD = new Set(); // loading
const BLOCKS_KEEP = PHONE ? 8 : 40,
  DOTS_KEEP = PHONE ? 8 : 40;
let GEN = null; // the dots last made from blocks (reused while the view hasn't changed)
let PDRAW = []; // the dot files being drawn

// 0 = 1 dot per 500, 1 = 1 per 100 (both ready-made), 2 = made from blocks
const dotLevel = () => {
  const z = map.getZoom() - later();
  return z < 5 ? 0 : z < 8 ? 1 : 2;
};
const BLOCK_PER = () => {
  const z = map.getZoom() - later();
  if (VIEW !== 'race') return z < 10 ? 10 : z < 12 ? 4 : 1; // households are fewer than people
  return z < 10.5 ? 20 : z < 12.5 ? 4 : 1;
};
const PEOPLE_PER = () => [500, 100, BLOCK_PER()][dotLevel()];

const dotTiles = () => (VIEW === 'race' ? RACE_META && RACE_META.levels[1].tiles : PEOPLE_META && PEOPLE_META.sets[PEOPLE[VIEW].file].tiles);
const peopleChanged = () => {
  if (!peopleSet()) return;
  renderPeople();
  applyMeasure();
};

async function loadDotFile(key, url) {
  if (DOTS.has(key) || PLOAD.has(key)) return;
  PLOAD.add(key);
  try {
    const ab = await gunzipAB(url);
    const { west, south, east, north, n } = readHeader(ab);
    const qx = new Uint16Array(ab.slice(HEADER, HEADER + 2 * n)),
      qy = new Uint16Array(ab.slice(HEADER + 2 * n, HEADER + 4 * n));
    DOTS.set(key, { n, ...placeDots(qx, qy, west, south, east, north), code: new Uint8Array(ab.slice(HEADER + 4 * n, HEADER + 5 * n)), buf: null });
  } catch (e) {
  } finally {
    PLOAD.delete(key);
  }
  peopleChanged();
}

// positions in a longitude/latitude box -> positions in a box of map units (0..1 across the world), 16-bit
function placeDots(qx, qy, west, south, east, north) {
  const box = [mercX(west), mercY(north), mercX(east), mercY(south)],
    h = box[3] - box[1],
    dy = (north - south) / 65535,
    xy = new Uint16Array(2 * qx.length);
  for (let i = 0; i < qx.length; i++) {
    xy[2 * i] = qx[i];
    xy[2 * i + 1] = Math.max(0, Math.min(65535, ((mercY(south + qy[i] * dy) - box[1]) / h) * 65535));
  }
  return { box, xy, metres: 40075017 * Math.cos((((south + north) / 2) * Math.PI) / 180) };
}

// key: "6_x_y" or "7_x_y" (zoom, tile column, tile row)
async function loadBlockTile(key) {
  const survey = VIEW !== 'race';
  if (PLOAD.has(key) || (BLOCKS.has(key) && (!survey || BLOCKS.get(key).survey))) return;
  PLOAD.add(key);
  try {
    let B = BLOCKS.get(key);
    const [ab, sb] = await Promise.all([B ? null : gunzipAB('d/b/' + key + '.wasm'), survey ? gunzipAB('p/b/' + key + '.wasm') : null]);
    if (!B) {
      const { west, south, east, north, n } = readHeader(ab);
      const part = (Type, from, bytes) => new Type(ab.slice(HEADER + from * n, HEADER + (from + bytes) * n));
      const qx = part(Uint16Array, 0, 2),
        qy = part(Uint16Array, 2, 2),
        x = new Float64Array(n),
        y = new Float64Array(n),
        cnt = part(Uint16Array, 9, 16), // 8 groups × n blocks
        all = new Uint32Array(n);
      for (let i = 0; i < n; i++) {
        x[i] = west + (qx[i] * (east - west)) / 65535;
        y[i] = south + (qy[i] * (north - south)) / 65535;
        for (let g = 0; g < 8; g++) all[i] += cnt[g * n + i];
      }
      const [z, tx, ty] = key.split('_').map(Number);
      B = { n, x, y, ha: part(Uint16Array, 4, 2), hb: part(Uint16Array, 6, 2), an: part(Uint8Array, 8, 1), cnt, all, seed: (tx * 7919 + ty * 104729 + z * 31) | 0 };
    }
    if (sb) {
      const G = new DataView(sb).getUint32(0, true),
        at = 4 + 68 * G;
      B.survey = {
        G,
        people: new Uint32Array(sb.slice(4, 4 + 4 * G)),
        counts: new Uint16Array(sb.slice(4 + 4 * G, at)),
        of: new Uint16Array(sb.slice(at, at + 2 * B.n)),
        built: new Uint8Array(sb.slice(at + 2 * B.n, at + 3 * B.n)),
      };
    }
    BLOCKS.set(key, B);
  } catch (e) {
  } finally {
    PLOAD.delete(key);
  }
  peopleChanged();
}

// how many of group g live in block i (survey counts are shared out by population, so they can be fractions)
function inBlock(B, i, g) {
  if (VIEW === 'race') return B.cnt[g * B.n + i];
  const S = B.survey,
    k = S.of[i],
    c = S.counts[(PEOPLE[VIEW].at + g) * S.G + k];
  return c ? (c * B.all[i]) / S.people[k] : 0;
}
const groupCount = () => (PEOPLE[VIEW].groups || PEOPLE[VIEW].values).length;
const usable = (k) => BLOCKS.has(k) && (VIEW === 'race' || !!BLOCKS.get(k).survey);

// block tiles in view: zoom-6 tiles, or their four zoom-7 quarters where a crowded tile was split
function blockKeys() {
  const T = RACE_META.levels.b.tiles,
    b = map.getBounds(),
    [w, e, n, s] = [b.getWest(), b.getEast(), b.getNorth(), b.getSouth()],
    out = [];
  for (let x = tileX(w, 64); x <= tileX(e, 64); x++)
    for (let y = tileY(n, 64); y <= tileY(s, 64); y++) {
      if (T['6/' + x + '_' + y]) {
        out.push('6_' + x + '_' + y);
        continue;
      }
      for (let X = Math.max(2 * x, tileX(w, 128)); X <= Math.min(2 * x + 1, tileX(e, 128)); X++)
        for (let Y = Math.max(2 * y, tileY(n, 128)); Y <= Math.min(2 * y + 1, tileY(s, 128)); Y++)
          if (T['7/' + X + '_' + Y]) out.push('7_' + X + '_' + Y);
    }
  return out;
}

// ready-made dot files for the view: [key, url]
function wantedDots() {
  const L = dotLevel(),
    from = VIEW === 'race' ? ['d/0', 'd/1/'] : ['p/' + PEOPLE[VIEW].file + '0', 'p/' + PEOPLE[VIEW].file + '1/'];
  if (L === 0) return [[VIEW + '0', from[0] + '.wasm']];
  if (L === 2) return [];
  const T = dotTiles(),
    b = map.getBounds(),
    out = [];
  for (let x = tileX(b.getWest(), 16); x <= tileX(b.getEast(), 16); x++)
    for (let y = tileY(b.getNorth(), 16); y <= tileY(b.getSouth(), 16); y++)
      if (T[x + '_' + y]) out.push([VIEW + '1/' + x + '_' + y, from[1] + x + '_' + y + '.wasm']);
  return out;
}

// a small seeded random-number generator (mulberry32). One per block and group, so the same dots land in the same
// places every time, and the dots at 1 per 4 are a subset of the dots at 1 per person.
function rng32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// make the dots for the blocks in (and a little around) the view
function genDots() {
  const per = BLOCK_PER(),
    b = map.getBounds(),
    pw = (b.getEast() - b.getWest()) * 0.25,
    ph = (b.getNorth() - b.getSouth()) * 0.25;
  const W = b.getWest() - pw,
    E = b.getEast() + pw,
    S = b.getSouth() - ph,
    N = b.getNorth() + ph;
  const keys = blockKeys().filter(usable),
    skipBuilt = VIEW === 'age' && wantBuildings(); // real buildings are drawn there instead
  const sig = [VIEW, per, skipBuilt, keys, ...[W, E, S, N].map((v) => v.toFixed(3))].join('|');
  if (GEN && GEN.sig === sig) return GEN;

  const groups = groupCount(),
    inBox = (B, i) => B.x[i] >= W && B.x[i] <= E && B.y[i] >= S && B.y[i] <= N && !(skipBuilt && B.survey.built[i]);
  // first pass: an upper bound on the number of dots, to size the arrays
  let cap = 0;
  for (const k of keys) {
    const B = BLOCKS.get(k);
    for (let i = 0; i < B.n; i++) if (inBox(B, i)) for (let g = 0; g < groups; g++) cap += Math.ceil(inBlock(B, i, g) / per) + 1;
  }

  // second pass: place the dots
  const box = [mercX(W), mercY(N), mercX(E), mercY(S)],
    sx = 65535 / (box[2] - box[0]),
    sy = 65535 / (box[3] - box[1]),
    xy = new Uint16Array(2 * cap),
    code = new Uint8Array(cap),
    middle = PEOPLE[VIEW].groups || per === 1 ? 0 : per === 4 ? 0.5 : 0.3, // how much of the spread to draw from
    left = new Int32Array(groups),
    R = new Array(groups);
  let m = 0;
  for (const k of keys) {
    const B = BLOCKS.get(k);
    for (let i = 0; i < B.n; i++) {
      if (!inBox(B, i)) continue;
      // the block's footprint: a rectangle (half-sides ha, hb metres) turned by an angle
      const x0 = B.x[i],
        y0 = B.y[i],
        my = 1 / 111320,
        mx = my / Math.cos((y0 * Math.PI) / 180),
        ang = (B.an[i] * Math.PI) / 256,
        ca = Math.cos(ang),
        sa = Math.sin(ang),
        ha = B.ha[i],
        hb = B.hb[i];
      const drop = (g, rnd) => {
        const u = (rnd() * 2 - 1) * ha,
          v = (rnd() * 2 - 1) * hb,
          X = (mercX(x0 + (u * ca - v * sa) * mx) - box[0]) * sx,
          Y = (mercY(y0 + (u * sa + v * ca) * my) - box[1]) * sy;
        if (X < 0 || X > 65535 || Y < 0 || Y > 65535) return;
        xy[2 * m] = X;
        xy[2 * m + 1] = Y;
        code[m++] = g;
      };

      if (middle) {
        // a dot for several households shows their middle income (or age), not a random one: drawn from the central part
        // of the block group's spread
        let all = 0;
        for (let g = 0; g < groups; g++) all += left[g] = 1000 * inBlock(B, i, g);
        const rnd = rng32(B.seed + i * groups);
        for (let k = Math.floor(all / 1000 / per + rnd()); k > 0; k--) {
          let at = all * (0.5 + (rnd() - 0.5) * middle),
            g = 0;
          while (g < groups - 1 && (at -= left[g]) > 0) g++;
          drop(g, rnd);
        }
        continue;
      }

      // dots per group, rounded at random so totals come out right on average
      let remaining = 0;
      for (let g = 0; g < groups; g++) {
        const c = inBlock(B, i, g) / per;
        left[g] = 0;
        if (!c) continue;
        R[g] = rng32(B.seed + i * groups + g);
        left[g] = Math.min(Math.ceil(c), Math.floor(c + R[g]()));
        remaining += left[g];
      }
      // interleave the groups so no color is always drawn on top
      while (remaining > 0)
        for (let g = 0; g < groups; g++) {
          if (!left[g]) continue;
          left[g]--;
          remaining--;
          drop(g, R[g]);
        }
    }
  }
  if (GEN) freeDots(GEN);
  GEN = { sig, n: m, box, xy, code, per, buf: null, metres: 40075017 * Math.cos((((S + N) / 2) * Math.PI) / 180) };
  return GEN;
}

// the colors, one per group: the group's own, or the ramp's color for its income or year
function peoplePalette() {
  const P = PEOPLE[VIEW],
    out = new Uint8Array(1024);
  if (P.groups) {
    P.groups.forEach(([, c], g) => out.set([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(255), 4 * g));
    return out;
  }
  const ramp = { rgb: rampFor(measure).map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) },
    [ka, kb] = rngOn() ? rngK() : [-2, 2];
  P.values.forEach((v, g) => {
    const k = classOf({ [MEASURES[measure].prop]: v });
    out.set([...rampColor(ramp, k).map(Math.round), k >= ka && k <= kb ? 255 : 22], 4 * g);
  });
  return out;
}

/*
  The layer that draws them: one WebGL point per dot, colored from a palette (see homes.js for the shared pieces).
  PDRAW entries: { n, box, metres, xy, code, buf, radius (metres on the ground), least, most (pixels), opacity }.
*/
const peopleLayer = {
  id: 'people-dots',
  type: 'custom',
  palette: null,
  onAdd(map, gl) {
    const p = (this.program = dotProgram(
      gl,
      `uniform mat4 m; uniform float width; uniform sampler2D palette;
      in vec2 xy; in float code; out vec4 c; out float size;
      void main() {
        c = texelFetch(palette, ivec2(int(code), 0), 0);
        size = width;
        gl_Position = m * vec4(xy, 0.0, 1.0);
        gl_PointSize = size + 1.0;
      }`,
      ['xy', 'code']
    ));
    this.u = Object.fromEntries(['m', 'width', 'opacity', 'palette'].map((n) => [n, gl.getUniformLocation(p, n)]));
    this.texture = gl.createTexture();
    this.gl = gl;
  },
  render(gl, matrix) {
    if (!PDRAW.length || !this.palette) return;
    const px = map.getPixelRatio();
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (this.drawn !== this.palette) {
      this.drawn = this.palette;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.palette);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    }
    gl.uniform1i(this.u.palette, 0);
    dotBlending(gl);
    for (const f of PDRAW) {
      if (!f.n) continue;
      if (!f.buf) {
        f.buf = { vao: gl.createVertexArray(), xy: gl.createBuffer(), code: gl.createBuffer() };
        gl.bindVertexArray(f.buf.vao);
        dotAttribute(gl, 0, f.buf.xy, f.xy.subarray(0, 2 * f.n), 2, gl.UNSIGNED_SHORT, true);
        dotAttribute(gl, 1, f.buf.code, f.code.subarray(0, f.n), 1, gl.UNSIGNED_BYTE, false);
      }
      gl.bindVertexArray(f.buf.vao);
      gl.uniformMatrix4fv(this.u.m, false, boxMatrix(matrix, f.box));
      gl.uniform1f(this.u.opacity, f.opacity);
      const wide = (f.radius * 512 * 2 ** map.getZoom()) / f.metres; // a dot covers a patch of ground, so color shows density
      gl.uniform1f(this.u.width, 2 * Math.max(f.least, Math.min(f.most, wide)) * px);
      gl.drawArrays(gl.POINTS, 0, f.n);
    }
    gl.bindVertexArray(null);
  },
};
function freeDots(f) {
  const gl = peopleLayer.gl;
  if (f.buf) (gl.deleteBuffer(f.buf.xy), gl.deleteBuffer(f.buf.code), gl.deleteVertexArray(f.buf.vao));
  f.buf = null;
}

// choose what to draw for the view
function renderPeople() {
  if (VIEW === 'crime') return renderIncidents();
  const was = PDRAW.length > 0;
  PDRAW = [];
  if (peopleSet()) {
    const L = dotLevel(),
      z = map.getZoom(),
      op = Math.min(0.9, colorOpacity() + 0.15);
    if (L === 2 && RACE_META && blockKeys().some(usable)) {
      const G = genDots(),
        per = G.per;
      PDRAW = [
        Object.assign(G, {
          radius: (per > 4 ? 16 : per === 4 ? 7 : 3.2) * (VIEW === 'race' ? 1 : 1.35), // smaller as each dot stands for fewer
          least: 0.65,
          most: per === 1 ? Math.min(4.5, 1.6 + Math.max(0, z - 12.5) * 0.7) : 2.2,
          opacity: Math.max(0.5, op) * (VIEW === 'age' && BLDG_ON ? FADE : 1),
        }),
      ];
    } else {
      // ready-made dots (also the stand-in while block tiles load)
      let use = wantedDots()
        .map((w) => w[0])
        .filter((k) => DOTS.has(k));
      if (!use.length) use = [...DOTS.keys()].filter((k) => k === VIEW + '0' || (L === 2 && k.startsWith(VIEW + '1')));
      PDRAW = use.map((k) =>
        Object.assign(DOTS.get(k), {
          radius: k === VIEW + '0' ? 100 : 45,
          least: z < 5 ? 0.55 : 0.65,
          most: 2.4,
          opacity: Math.max(0.45, op),
        })
      );
    }
    peopleLayer.palette = peoplePalette();
    if (PDRAW.length && !map.getLayer('people-dots')) map.addLayer(peopleLayer, belowNames().beforeId);
  }
  if (map.getLayer('people-dots')) map.triggerRepaint();
  if (was !== PDRAW.length > 0) {
    syncNames();
    applyAreaLayerStyle();
  }
}

// the legend of a set with a color per group: how many in view (from blocks when zoomed in, estimated from dots further out)
function updatePeopleLegend() {
  const P = PEOPLE[VIEW];
  if (!RACE_META || (VIEW !== 'race' && !PEOPLE_META)) return;
  const b = map.getBounds(),
    [w, e, s, n] = [b.getWest(), b.getEast(), b.getSouth(), b.getNorth()],
    G = P.groups.length,
    cnt = new Array(G).fill(0),
    L = dotLevel(),
    per = [500, 100, 1][L];
  if (L === 2) {
    for (const k of blockKeys()) {
      if (!usable(k)) continue;
      const B = BLOCKS.get(k);
      for (let i = 0; i < B.n; i++)
        if (B.x[i] >= w && B.x[i] <= e && B.y[i] >= s && B.y[i] <= n) for (let g = 0; g < G; g++) cnt[g] += inBlock(B, i, g);
    }
  } else
    for (const [k] of wantedDots()) {
      const d = DOTS.get(k);
      if (!d) continue;
      const [X0, Y0, X1, Y1] = inBox(d.box, mercX(w), mercY(n), mercX(e), mercY(s));
      for (let i = 0; i < d.n; i++)
        if (d.xy[2 * i] >= X0 && d.xy[2 * i] <= X1 && d.xy[2 * i + 1] >= Y0 && d.xy[2 * i + 1] <= Y1) cnt[d.code[i]]++;
    }

  const tot = cnt.reduce((a, c) => a + c, 0) || 1,
    all = tot * per,
    order = cnt.map((_, i) => i).sort((a, c) => cnt[c] - cnt[a]),
    share = (i) => (cnt[i] / tot) * 100,
    each = PEOPLE_PER() === 1 ? P.one : PEOPLE_PER() + ' ' + P.many;
  document.getElementById('raceLegend').innerHTML =
    `<div class="big"><span class="num">${all >= 1e6 ? (all / 1e6).toFixed(1) + 'M' : Math.round(all / 1000) + 'k'}</span>` +
    `<span class="what">${P.many} in view${L === 2 ? '' : ' (estimated from the dots)'}<br>${VIEW === 'race' ? '2020 Census' : 'Census survey, 2020–2024'}</span></div>` +
    `<div class="bar">${order.map((i) => `<span style="width:${share(i).toFixed(2)}%;background:${P.groups[i][1]}"></span>`).join('')}</div>` +
    legendRows(order.map((i) => [P.groups[i][1], P.groups[i][0], Math.round(cnt[i] * per).toLocaleString(), share(i).toFixed(1) + '%'])) +
    `<p class="note">` +
    (VIEW === 'race'
      ? `All groups except Hispanic or Latino are non-Hispanic; Hispanic or Latino people can be of any race. One dot for every ${each} at this zoom, placed at random inside its Census block.`
      : `How workers aged 16 and over usually got to work. One dot for every ${each} at this zoom, placed at random in the right neighborhood, not at anyone's home.`) +
    `</p>`;
}
const legendRows = (rows) =>
  rows.map(([color, name, count, share]) => `<div class="r"><i style="background:${color}"></i><span>${name}</span><b>${count}</b><small>${share}</small></div>`).join('');

// start (or refresh) the dots for the current view
async function showPeople() {
  if (VIEW === 'crime') return showIncidents();
  if (!peopleSet()) return renderPeople();
  if (!RACE_META || (VIEW !== 'race' && !PEOPLE_META)) {
    try {
      [RACE_META, PEOPLE_META] = await Promise.all([RACE_META || fetchJSON('d/meta.json'), PEOPLE_META || (VIEW === 'race' ? null : fetchJSON('p/meta.json'))]);
    } catch (e) {
      return;
    }
    RACE_META.people = Object.values(RACE_META.totals).reduce((a, b) => a + b, 0);
    setHeader();
    if (!peopleSet()) return;
  }
  for (const [k, u] of wantedDots()) loadDotFile(k, u);
  if (dotLevel() === 2) {
    if (![...DOTS.keys()].some((k) => k.startsWith(VIEW))) loadDotFile(VIEW + '0', (VIEW === 'race' ? 'd/0' : 'p/' + PEOPLE[VIEW].file + '0') + '.wasm'); // something to show meanwhile
    const want = blockKeys();
    for (const k of want) loadBlockTile(k);
    for (const k of [...BLOCKS.keys()]) if (BLOCKS.size > BLOCKS_KEEP && !want.includes(k)) BLOCKS.delete(k); // keep memory in check
  }
  const using = wantedDots().map((w) => w[0]);
  for (const k of [...DOTS.keys()])
    if (DOTS.size > DOTS_KEEP && !using.includes(k)) {
      freeDots(DOTS.get(k));
      DOTS.delete(k);
    }
  renderPeople();
}
