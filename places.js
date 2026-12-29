// Works out where each activity happened, without sending anything online.
// Strava files have GPS, so those use the start of each route. Garmin's CSV has none, but Garmin names
// activities after the town or county ("Springfield Running"), so those use the name. Peloton has neither.

export const km = (a, b) => {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
};
const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^mt\.? /, "mount ").replace(/[’'.]/g, "").replace(/\s+/g, " ").trim();
const DAY = 864e5, STORE = "yearbib-places";

let geo;
export function loadGeo() {
  const get = f => fetch(`geo/${f}`).then(r => { if (!r.ok) throw new Error(`geo/${f}`); return r; });
  geo ??= Promise.all([get("names.json").then(r => r.json()), get("places.tsv").then(r => r.text()), get("world.json").then(r => r.json()), get("regions.json").then(r => r.json())]).then(([names, tsv, world, regions]) => {
    const byName = new Map(), cells = new Map(), byRegion = new Map();
    const push = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
    for (const line of tsv.split("\n")) {
      if (!line) continue;
      const [name, cc, reg, lat, lon, pop] = line.split("\t");
      const p = { name: name === "New York City" ? "New York" : name, cc, region: `${cc}.${reg}`, lat: +lat, lon: +lon, pop: +pop, key: `${name}|${cc}|${reg}|${lat}` };
      push(byName, norm(p.name), p);
      if (p.pop) push(cells, `${Math.floor(p.lat)},${Math.floor(p.lon)}`, p);
      push(byRegion, p.region, p);
    }
    return { names, byName, cells, byRegion, world: topo(world), regions: topo(regions) };
  }).catch(e => { geo = null; throw e; });
  return geo;
}

// TopoJSON to plain rings of [lon, lat].
function topo(t) {
  const [sx, sy] = t.transform.scale, [tx, ty] = t.transform.translate;
  const arcs = t.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]); });
  const ring = ids => ids.flatMap((i, n) => { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; return n ? a.slice(1) : a; });
  return t.objects.a.geometries.filter(g => g.arcs).map(g => ({ ...g.properties, rings: (g.type === "Polygon" ? [g.arcs] : g.arcs).flatMap(poly => poly.map(ring)) }));
}

const SPORT = /[\s-]+(walking|walk|running|run|jogging|cycling|biking|ride|hiking|hike|uncategorized|other|golf|tennis|pickleball|canoeing|kayak(ing)?|rowing|sup|stand up paddleboarding|paddleboarding|(open water )?swimming|(trail|street|track) running|(road|gravel|mountain) (cycling|biking)|skiing|snowboarding|multisport)$/i;
const GENERIC = /^(indoor|outdoor|treadmill|virtual|pool|lap|benchmark|power|morning|lunch|afternoon|evening|night|track|street|trail|road|casual|open water|easy|long|recovery|tempo|walking|running|cycling|hiking|biking|jogging|tennis|golf|cardio|workout|untitled|elliptical|yoga|strength|other)\b|\d/i;

// The place part of a Garmin title, or "" if it doesn't have one. exact means "Place Sport", Garmin's own format.
function placeName(title) {
  const t = title.trim(), first = t.split(" - ")[0].trim(), cut = first.replace(SPORT, "").trim();
  const name = cut && !GENERIC.test(cut) ? cut : "";
  return { name, exact: !!name && (cut !== first || first !== t) };
}

function fromTitles(acts, g) {
  const found = new Map(), groups = new Map(), loose = [], home = { lat: 0, lon: 0 };
  for (const a of acts) {
    const { name, exact } = placeName(a.name || "");
    const state = /\bin ([A-Z]{2})\b/.exec(a.name || "");
    if (state && g.names.regions[`US.${state[1]}`]) {
      const reg = `US.${state[1]}`, l = g.byRegion.get(reg), mean = k => l.reduce((s, p) => s + p[k], 0) / l.length;
      found.set(a.id, { name: `Somewhere in ${g.names.regions[reg]}`, cc: "US", region: reg, lat: mean("lat"), lon: mean("lon"), key: `${reg}|any` });
      continue;
    }
    if (!name) continue;
    const c = g.byName.get(norm(name));
    if (!c) { if (exact) loose.push(a); continue; }
    if (!exact && c.length > 8) continue;
    const k = norm(name), gr = groups.get(k) || { name, cands: c, acts: [] };
    gr.acts.push(a); groups.set(k, gr);
  }

  // Names with one possible match anchor the rest: most places people exercise are near home or on the same trip.
  const sure = [...groups.values()].filter(x => x.cands.length === 1).map(x => ({ ...x.cands[0], n: x.acts.length }));
  const main = sure.length ? sure.reduce((b, p) => {
    const w = sure.reduce((s, q) => s + (km(p, q) < 150 ? q.n : 0), 0); return w > b.w ? { p, w } : b;
  }, { w: 0 }).p : null;
  if (main) Object.assign(home, main);
  const chosen = {}; try { Object.assign(chosen, JSON.parse(localStorage.getItem(STORE))); } catch { /* storage is off */ }
  Object.assign(chosen, session);
  const check = [];
  for (const [k, x] of groups) {
    const score = p => {
      let s = Math.log10(Math.max(p.pop, 300));
      if (main) s -= 1.5 * Math.log10(1 + km(home, p) / 50) + 2 * Math.log10(1 + Math.min(...sure.map(q => km(p, q))) / 25);
      return s;
    };
    const ranked = x.cands.map(p => ({ p, s: score(p) })).sort((a, b) => b.s - a.s);
    // Border towns that share a name can count as both.
    const twin = ranked.slice(1, 5).find(r => km(r.p, ranked[0].p) < 15), both = twin && { ...ranked[0].p, twin: twin.p };
    const pick = chosen[k] === "both" && both ? { p: both } : ranked.find(r => r.p.key === chosen[k]) || ranked[0];
    for (const a of x.acts) found.set(a.id, pick.p);
    if (ranked.length > 1 && (chosen[k] || ranked[1].s > ranked[0].s - 1.2)) {
      const options = ranked.slice(0, 5).map(r => r.p);
      // A saved choice can rank lower than these, but it still has to be in the list.
      if (!pick.p.twin && !options.includes(pick.p)) options.push(pick.p);
      check.push({ k, name: x.name, n: x.acts.length, pick: pick.p, both, options });
    }
  }
  // A landmark that isn't in the place list takes the place logged closest to it in time.
  const placed = acts.filter(a => found.has(a.id));
  for (const a of loose) {
    const near = placed.reduce((b, p) => { const d = Math.abs(p.date - a.date); return d <= 2 * DAY && (!b || d < b.d) ? { d, p } : b; }, null);
    if (near) found.set(a.id, found.get(near.p.id));
  }
  return { found, check };
}
// Choices also stay in memory, so they work until the page closes when the browser blocks storage.
const session = {};
export function choosePlace(k, key) {
  session[k] = key;
  try { const c = JSON.parse(localStorage.getItem(STORE)) || {}; c[k] = key; localStorage.setItem(STORE, JSON.stringify(c)); } catch { /* storage is off */ }
}

// The town a GPS point belongs to: the nearest one, leaning towards bigger towns so suburbs' side streets don't win.
function nearest(pt, g) {
  const MAX = 300, LEAN = 15; // furthest town to accept in km, and the most a town's size can count for (over 30 million people)
  let best = null;
  for (const reach of [1, 2, 4, 8, 16, 32, 64, 180]) {
    const tall = Math.min(reach, 3); // three degrees of latitude is already past MAX
    for (let y = -tall; y <= tall; y++) for (let x = -reach; x <= reach; x++) {
      const lon = ((Math.floor(pt.lon) + x + 540) % 360) - 180;
      for (const p of g.cells.get(`${Math.floor(pt.lat) + y},${lon}`) || []) {
        const d = km(pt, p), s = d - 2 * Math.log10(p.pop);
        if (d < MAX && (!best || s < best.s)) best = { p, s };
      }
    }
    // Every town not looked at yet is at least this far away, so stop once none of them could win.
    const rest = 6371 * Math.asin(Math.cos(pt.lat * Math.PI / 180) * Math.sin(Math.min(reach, 90) * Math.PI / 180));
    if (rest >= MAX || (best && best.s <= rest - LEAN)) break;
  }
  return best && best.p;
}

// starts: Map of activity id to { lat, lon } for files with GPS, or null.
export async function locate(acts, starts, { titles }) {
  const g = await loadGeo();
  const { found, check } = titles ? fromTitles(acts, g) : { found: new Map(), check: [] };
  if (starts) for (const [id, pt] of starts) { const p = nearest(pt, g); if (p) found.set(id, p); }
  return { found, check };
}
