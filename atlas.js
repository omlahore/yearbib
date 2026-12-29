import { loadGeo, locate, choosePlace, km } from "./places.js";
import { groupOf } from "./stats.js";
import { frame, units } from "./cards.js";
import { showTip, hideTip } from "./compare.js";

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const EL = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const R = Math.PI / 180, plural = (n, w, many = `${w}s`) => `${n.toLocaleString("en")} ${n === 1 ? w : many}`;

/* ---- projections: [lon, lat] to [x, y] with y down, or null when out of sight ---- */
function equalEarth([lon, lat]) {
  const t = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat * R)), a = t * t, b = a * a * a;
  return [2 * Math.sqrt(3) * lon * R * Math.cos(t) / (3 * (9 * .003796 * a * b + 7 * .000893 * b + 3 * -.081106 * a + 1.340264)), -t * (.003796 * a * b + .000893 * b - .081106 * a + 1.340264)];
}
// Lambert azimuthal equal-area, centred on whatever is being drawn, so no country looks stretched.
function centred(lon0, lat0) {
  const s0 = Math.sin(lat0 * R), c0 = Math.cos(lat0 * R);
  return ([lon, lat]) => {
    const l = (lon - lon0) * R, s = Math.sin(lat * R), c = Math.cos(lat * R), d = s0 * s + c0 * c * Math.cos(l);
    if (d < -.2) return null;
    const k = Math.sqrt(2 / (1 + d)); return [k * c * Math.sin(l), -k * (c0 * s - s0 * c * Math.cos(l))];
  };
}
const boxOf = pts => pts.reduce((b, p) => p ? [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])] : b, [Infinity, Infinity, -Infinity, -Infinity]);
// Scales a projection so that pts fill the W by H box.
function fit(proj, pts, W, H, pad, minSpan = 0) {
  const b = boxOf(pts.map(proj)), w = Math.max(b[2] - b[0], minSpan), h = Math.max(b[3] - b[1], minSpan), k = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h);
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  return p => { const q = proj(p); return q && [W / 2 + (q[0] - cx) * k, H / 2 + (q[1] - cy) * k]; };
}
const pathOf = (shapes, p, W, H) => shapes.flatMap(s => s.rings).map(r => {
  const q = r.map(p); if (q.some(x => !x)) return "";
  const b = boxOf(q); if (b[2] < -20 || b[3] < -20 || b[0] > W + 20 || b[1] > H + 20 || (b[2] - b[0] < .4 && b[3] - b[1] < .4)) return "";
  return "M" + q.map(x => `${x[0].toFixed(1)} ${x[1].toFixed(1)}`).join("L") + "Z";
}).join("");

// The parts of a country or state to frame: its main landmass and big neighbours, not far-flung islands.
function mainRings(shapes) {
  const rs = shapes.flatMap(s => s.rings).map(r => { const b = boxOf(r); return { r, a: (b[2] - b[0]) * (b[3] - b[1]) * Math.cos((b[1] + b[3]) / 2 * R), c: { lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2 } }; }).sort((x, y) => y.a - x.a);
  return rs.filter(x => x.a > rs[0].a * .05 && km(x.c, rs[0].c) < 3500);
}

// Fits an outline and its spots in the box. A few small islands have no outline, so those are framed by the spots alone.
function frameOn(shapes, spots, W, H, pad) {
  const land = mainRings(shapes).flatMap(x => x.r), at = spots.map(s => [s.lon, s.lat]), b = boxOf(land.length ? land : at);
  return fit(centred((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), [...land, ...at], W, H, pad, land.length ? 0 : .02);
}

/* ---- maps ---- */
// Bubbles sized by area. The biggest are drawn first so that small ones stay visible on top.
function bubbles(spots, p, max, big, k) {
  return [...spots].sort((a, b) => b.n - a.n).map(s => {
    const q = p([s.lon, s.lat]); if (!q) return "";
    return `<circle class="spot" data-key="${esc(s.key)}" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${(k * 3.5 + Math.sqrt(s.n / max) * big).toFixed(1)}" stroke-width="${1.3 * k}"/>`;
  }).join("");
}
const star = (x, y, r) => `<path class="star" d="M${Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * .45 : r; return `${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}`; }).join("L")}Z"/>`;

// Labels go right, left, above or below a spot, and are left out when there is no free room.
// apart is how far a spot must be from every labelled one, so that a crowd of places gets a single name.
function labels(spots, p, W, H, size, max, big, limit = 99, apart = 0) {
  const used = [], named = [], hit = b => b[0] < 2 || b[1] < 2 || b[2] > W - 2 || b[3] > H - 2 || used.some(u => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]);
  const dots = spots.map(s => p([s.lon, s.lat])).filter(Boolean), m = size * .4;
  let out = "", n = 0;
  for (const s of [...spots].sort((a, b) => b.n - a.n)) {
    if (n >= limit) break;
    const q = p([s.lon, s.lat]); if (!q || named.some(m => Math.hypot(m[0] - q[0], m[1] - q[1]) < apart)) continue;
    const r = size * .3 + Math.sqrt(s.n / max) * big + size * .35, w = s.name.length * size * .56, h = size * 1.15;
    const spot = [[q[0] + r, q[1] - h / 2, "start"], [q[0] - r - w, q[1] - h / 2, "end"], [q[0] - w / 2, q[1] - r - h, "middle"], [q[0] - w / 2, q[1] + r, "middle"]].find(([x, y]) => !hit([x, y, x + w, y + h])
      // Never over or right beside another place's dot, or the name would seem to belong to it.
      && !dots.some(d => Math.hypot(d[0] - q[0], d[1] - q[1]) > Math.max(apart, 1) && d[0] > x - m * 2 && d[0] < x + w + m * 2 && d[1] > y - m && d[1] < y + h + m));
    if (!spot) continue;
    const [x, y, a] = spot; used.push([x, y, x + w, y + h]); named.push(q); n++;
    out += `<text class="lbl${s.faint ? " faint" : ""}" font-size="${size}" text-anchor="${a}" x="${(a === "start" ? x : a === "end" ? x + w : x + w / 2).toFixed(1)}" y="${(y + size * .92).toFixed(1)}">${esc(s.name)}</text>`;
  }
  return out;
}
const svg = (W, H, label, body) => `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${body}</svg>`;

function worldMap(g, v, W, H, k = 1) {
  const p = fit(equalEarth, [[-180, 0], [180, 0], [0, 83], [0, -56]], W, H, 4), seen = new Set(v.countries.map(c => c.cc));
  const edge = Array.from({ length: 59 }, (_, i) => [-180, -58 + i * 2.4]), q = [...edge, ...edge.map(([, y]) => [180, y]).reverse()].map(p);
  const max = Math.max(...v.spots.map(s => s.n)), home = p([v.spots[0].lon, v.spots[0].lat]);
  return svg(W, H, `World map with ${plural(v.spots.length, "place")} in ${plural(v.countries.length, "country", "countries")}`,
    `<path class="sea" d="M${q.map(x => x.map(n => n.toFixed(1)).join(" ")).join("L")}Z"/><path class="land" d="${pathOf(g.world.filter(c => !seen.has(c.id)), p, W, H)}"/>`
    + g.world.filter(c => seen.has(c.id)).map(c => `<path class="land on" data-cc="${c.id}" d="${pathOf([c], p, W, H)}"/>`).join("")
    + bubbles(v.spots, p, max, 11 * k, k) + star(...home, 8 * k));
}

// One country. The US gets the usual insets for Alaska and Hawaii so the lower 48 can fill the frame.
function countryMap(g, c, W, H, k = 1) {
  const all = g.regions.filter(r => r.cc === c.cc), seen = new Set(c.regions.map(r => r.id)), max = Math.max(...c.spots.map(s => s.n));
  const part = (shapes, spots, w, h, inset) => {
    const p = frameOn(shapes.length ? shapes : g.world.filter(x => x.id === c.cc), spots, w, h, (inset ? 6 : 16) * k);
    const near = inset ? [] : g.world.filter(x => x.id !== c.cc);
    return `<path class="land dim" d="${pathOf(near, p, w, h)}"/><path class="land" d="${pathOf(shapes.filter(s => !seen.has(s.id)), p, w, h)}"/>${shapes.filter(s => seen.has(s.id)).map(s => `<path class="land on" data-region="${s.id}" d="${pathOf([s], p, w, h)}"/>`).join("")}`
      + bubbles(spots, p, max, (inset ? 8 : 14) * k, inset ? k * .8 : k) + labels(spots, p, w, h, 11 * k, max, (inset ? 8 : 14) * k, inset ? 3 : 14, (inset ? 16 : 30) * k);
  };
  const label = `Map of ${c.name} with ${plural(c.spots.length, "place")}`;
  if (c.cc !== "US") return svg(W, H, label, part(all, c.spots, W, H));
  const far = ["US.AK", "US.HI"], iw = [W * .25, W * .17], ih = H * .29, y = H - ih - 6 * k;
  return svg(W, H, label, `${part(all.filter(r => !far.includes(r.id)), c.spots.filter(s => !far.includes(s.region)), W, H * .88)}`
    + far.map((id, i) => `<svg x="${i ? iw[0] + 14 * k : 6 * k}" y="${y}" width="${iw[i]}" height="${ih}"><rect class="inset" width="${iw[i]}" height="${ih}" rx="${8 * k}"/>${part(all.filter(r => r.id === id), c.spots.filter(s => s.region === id), iw[i], ih, true)}</svg>`).join(""));
}

function regionMap(g, r, W, H) {
  const shape = g.regions.filter(x => x.id === r.id), max = Math.max(...r.spots.map(s => s.n));
  const p = frameOn(shape.length ? shape : g.world.filter(x => x.id === r.cc), r.spots, W, H, 14);
  return svg(W, H, `Map of ${r.name}`, `<path class="land dim" d="${pathOf(g.regions.filter(x => x.id !== r.id && x.cc === r.cc), p, W, H)}"/><path class="land on" d="${pathOf(shape, p, W, H)}"/>` + bubbles(r.spots, p, max, 11, 1) + labels(r.spots, p, W, H, 11, max, 11, 6, r.spots.length > 6 ? 34 : 0));
}

// A close-up of the busiest area in a state, when several places sit too close together to tell apart.
function closeUp(g, r, W, H) {
  const top = r.spots[0], near = r.spots.filter(s => km(s, top) < 75);
  if (near.length < 4) return null;
  const pts = near.map(s => [s.lon, s.lat]), b = boxOf(pts), p = fit(centred((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), pts, W, H, 44, .006), max = Math.max(...near.map(s => s.n));
  const names = new Set(near.map(s => s.name));
  const towns = (g.byRegion.get(r.id) || []).filter(t => t.pop > 1e5 && !names.has(t.name) && km(t, top) < 110).slice(0, 5).map(t => ({ ...t, n: 0, faint: true }));
  const land = g.regions.filter(x => x.id === r.id);
  return { near, top, html: svg(W, H, `Close-up around ${top.name}`, `<path class="land on" d="${pathOf(land, p, W, H)}"/>${towns.map(t => { const q = p([t.lon, t.lat]); return `<circle class="town" cx="${q[0]}" cy="${q[1]}" r="2"/>`; }).join("")}${bubbles(near, p, max, 16, 1)}${labels([...near, ...towns], p, W, H, 11, max, 16)}`) };
}

/* ---- grouping ---- */
function gather(acts, found, g) {
  const spots = new Map();
  for (const a of acts) {
    const at = found.get(a.id); if (!at) continue;
    // An activity on both sides of a border shows in each place with its distance shared between them.
    const sides = at.twin ? [at, at.twin] : [at];
    for (const p of sides) {
      const s = spots.get(p.key) || { ...p, ids: new Set(), n: 0, dist: 0, moving: 0, first: Infinity, last: 0, sports: {} }, y = a.date.getUTCFullYear(), sp = groupOf(a.type);
      s.ids.add(a.id); s.n = s.ids.size; s.dist += a.dist / sides.length; s.moving += a.moving / sides.length; s.first = Math.min(s.first, y); s.last = Math.max(s.last, y); s.sports[sp] = (s.sports[sp] || 0) + 1;
      spots.set(p.key, s);
    }
  }
  const up = (items, key, make) => {
    const m = new Map();
    for (const s of items) {
      const k = s[key], x = m.get(k) || { ...make(s), spots: [], ids: new Set(), n: 0, dist: 0, moving: 0, first: Infinity, last: 0 };
      x.spots.push(s); s.ids.forEach(id => x.ids.add(id)); x.n = x.ids.size; x.dist += s.dist; x.moving += s.moving; x.first = Math.min(x.first, s.first); x.last = Math.max(x.last, s.last); m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  };
  const list = [...spots.values()].sort((a, b) => b.n - a.n);
  const countries = up(list, "cc", s => ({ cc: s.cc, name: g.names.countries[s.cc] || s.cc }));
  for (const c of countries) c.regions = up(c.spots, "region", s => ({ id: s.region, cc: s.cc, name: g.names.regions[s.region] || s.name }));
  return { spots: list, countries, n: new Set(list.flatMap(s => [...s.ids])).size };
}
const span = x => x.first === x.last ? String(x.first) : `${x.first} to ${x.last}`;

/* ---- cards to share, 1080 x 1920 ---- */
function shareCard(g, v, c, o, i, total) {
  const u = o.u, W = 912, rows = c ? (c.regions.length > 1 ? c.regions : c.spots) : v.countries, H = c ? 560 : 470, most = rows[0].n, room = c ? 6 : 8;
  const row = x => `<div class="plrow"><div><b>${esc(x.name)}</b><span>${plural(x.n, "activity", "activities")}${x.dist > 0 ? ` · ${u.d(x.dist)} ${u.short}` : ""}</span></div><i><i style="width:${Math.max(2, x.n / most * 100)}%"></i></i></div>`;
  const body = `<div class="yb-mid col plc"><div class="plmap">${c ? countryMap(g, c, W, H, 2) : worldMap(g, v, W, H, 2)}</div>
<div class="plrows">${rows.slice(0, room).map(row).join("")}${rows.length > room ? `<p class="yb-note">and ${plural(rows.length - room, `more ${!c ? "country" : c.regions.length < 2 ? "place" : c.cc === "US" ? "state" : "region"}`, c ? undefined : "more countries")}</p>` : ""}</div></div>`;
  const small = c && c.regions.length > 1 ? plural(c.regions.length, c.cc === "US" ? "state" : "region") : "";
  const l1 = c ? esc(c.name) + "," : plural(v.countries.length, "country", "countries") + ",", l2 = small || plural((c || v).spots.length, "place");
  return frame({ ...o, cap: o.when, tag: `0${i + 1} / 0${total}`.replace(/0(\d\d)/g, "$1") }, 0, c ? "Where I moved" : "Around the world", l1, `${l2}.`, body);
}

/* ---- page ---- */
// v holds the view's own choices: { year }. ctx.starts() returns GPS start points, or null when the file has none.
export async function renderAtlas(root, ctx) {
  const { data, sport, u, theme, name, contours, v, thumb, save, alive } = ctx;
  hideTip(); root.style.setProperty("--acc", theme.accent);
  if (!root.dataset.ready) root.replaceChildren(EL("p", "muted", "Finding your places…"));
  let g, res;
  try {
    g = await loadGeo();
    const starts = await ctx.starts(t => { if (alive() && !root.dataset.ready) root.firstChild.textContent = t; });
    res = await locate(data.activities, starts, { titles: !!data.garminText });
  } catch { if (alive()) root.replaceChildren(EL("p", "muted", "The maps could not be loaded. Please refresh the page and try again.")); return; }
  if (!alive()) return;
  root.dataset.ready = "1";
  const again = () => renderAtlas(root, ctx), years = [...new Set(data.activities.map(a => a.date.getUTCFullYear()))].sort((a, b) => b - a);
  if (v.year && !years.includes(v.year)) v.year = 0;
  const acts = data.activities.filter(a => (!v.year || a.date.getUTCFullYear() === v.year) && (sport === "All" || groupOf(a.type) === sport)), w = gather(acts, res.found, g);

  const head = EL("div", "cmp-head", `<h2 class="ph"><span>Everywhere</span><em>you’ve moved.</em></h2>`), pick = EL("label", "fld at-year", "Year"), sel = EL("select");
  sel.innerHTML = `<option value="0">All years</option>${years.map(y => `<option${y === v.year ? " selected" : ""}>${y}</option>`).join("")}`;
  sel.onchange = async () => { v.year = +sel.value; await again(); root.querySelector(".at-year select")?.focus(); };
  pick.append(sel); head.append(pick);
  if (!w.n) {
    const why = !res.found.size ? (data.garminText ? "None of the activity names in this file mention a place." : data.peloton ? "Peloton files have no locations, so there is no map for them. Try a Garmin file or a Strava zip." : "This file has no locations in it. Try a Garmin file or a Strava zip.") : "No activities with a location match this year and sport.";
    root.replaceChildren(head, EL("p", "muted", why)); return;
  }

  const states = w.countries.reduce((t, c) => t + c.regions.length, 0), stat = (l, b, s = "") => `<div><span class="lab">${l}</span><b>${b}</b><span>${s}</span></div>`;
  const tiles = EL("div", "cmp-tiles", stat("Countries", w.countries.length) + stat("States and regions", states) + stat("Places", w.spots.length) + stat("Activities on the map", w.n.toLocaleString("en"), `of ${acts.length.toLocaleString("en")}. The rest have no location.`));
  const wide = root.clientWidth - 2, facts = x => `${plural(x.n, "activity", "activities")}${x.dist > 0 ? ` · ${u.d(x.dist)} ${u.short}` : ""}`;
  const world = EL("section", "cmp-box at-world", `<div class="at-top"><h3>The whole world</h3><p class="cmp-key"><span><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${star(8, 8, 7)}</svg> ${esc(w.spots[0].name)}, your most visited</span><span>Bigger circles mean more activities</span></p></div>${worldMap(g, w, 960, 470, wide < 600 ? 2 : 1)}
<nav class="pills" aria-label="Jump to a country">${w.countries.map(c => `<a class="op" href="#at-${c.cc}">${esc(c.name)} <span class="muted">${c.n}</span></a>`).join("")}</nav>`);

  const list = (items, most) => `<ol class="at-list">${items.map(x => `<li><span>${esc(x.name)}</span><span>${facts(x)}</span><i style="width:${Math.max(2, x.n / most * 100)}%"></i></li>`).join("")}</ol>`;
  const sections = w.countries.map(c => {
    const s = EL("section", "cmp-box at-country"); s.id = `at-${c.cc}`; s.tabIndex = -1;
    const solo = c.regions.length === 1, kind = c.cc === "US" ? "state" : "region";
    s.innerHTML = `<div class="at-top"><h3>${esc(c.name)}</h3><p class="cmp-key"><span>${facts(c)}</span><span>${solo ? esc(c.regions[0].name) : plural(c.regions.length, kind)}</span><span>${span(c)}</span></p></div>
<div class="at-split"><div>${countryMap(g, c, 620, 400, wide < 600 ? 1.6 : 1)}</div>${solo ? "@" : list(c.regions, c.regions[0].n)}</div>
<div class="at-regions">${c.regions.map(r => {
      const z = closeUp(g, r, 300, 210);
      return `<article class="at-card"><h4>${esc(r.name)}</h4><p>${facts(r)} · ${span(r)}</p>${regionMap(g, r, 300, 210)}${list(r.spots.slice(0, 5), r.spots[0].n)}${r.spots.length > 5 ? `<details><summary>${plural(r.spots.length - 5, "more place")}</summary>${list(r.spots.slice(5), r.spots[0].n)}</details>` : ""}</article>`
        + (z ? `<article class="at-card"><h4>Around ${esc(z.top.name)}</h4><p>Close-up of ${plural(z.near.length, "place")}</p>${z.html}${list(z.near.slice(0, 5), z.near[0].n)}</article>` : "");
    }).join("")}</div>`;
    // With a single state or region, its close-up sits beside the country instead of on a row of its own.
    if (solo) {
      const side = s.querySelector(".at-split"), grid = s.querySelector(".at-regions");
      side.lastChild.remove(); side.append(grid.firstElementChild); if (!grid.children.length) grid.remove();
    }
    return s;
  });

  const o = { u, theme, contours, name: name || "Athlete", when: v.year ? `Season ${v.year}` : span({ first: years.at(-1), last: years[0] }) };
  const kinds = [null, ...w.countries], share = EL("section", "cmp-box", `<h3>Cards to share</h3>`), grid = EL("div", "grid");
  grid.append(...kinds.map((c, i) => {
    const html = shareCard(g, w, c, o, i, kinds.length), title = c ? c.name : "World", box = EL("div", "cardbox"), t = thumb(html, Math.min(290, Math.max(210, (wide - 104) / 3)));
    t.setAttribute("role", "img"); t.setAttribute("aria-label", `${title} card`);
    const row = EL("div", "cb-row", `<span>${esc(title)}</span>`), b = EL("button", "op", "Save");
    b.setAttribute("aria-label", `Save the ${title} card`);
    b.onclick = () => save(html, `yearbib-places-${title.toLowerCase().replace(/[^a-z]+/g, "-")}${v.year ? `-${v.year}` : ""}.png`);
    row.append(b); box.append(t, row); return box;
  }));
  share.append(grid);

  const parts = [head, tiles, world, ...sections, share];
  if (res.check.length) {
    const fix = EL("section", "cmp-box", `<h3>Check these places</h3><p class="muted note">Garmin’s file gives a name but no coordinates, and more than one place has each of these names. Change any that are wrong. Your choices are remembered in this browser.</p>`), rows = EL("div", "at-fix");
    for (const x of res.check) {
      const l = EL("label", "fld", `${esc(x.name)} (${plural(x.n, "activity", "activities")})`), s = EL("select");
      s.innerHTML = (x.both ? `<option value="both"${x.pick.twin ? " selected" : ""}>Both ${esc(g.names.regions[x.both.region])} and ${esc(g.names.regions[x.both.twin.region])}</option>` : "") + x.options.map(p => `<option value="${esc(p.key)}"${!x.pick.twin && p.key === x.pick.key ? " selected" : ""}>${esc(p.name)}, ${esc(g.names.regions[p.region] || "")}, ${esc(g.names.countries[p.cc])}</option>`).join("");
      s.onchange = () => { choosePlace(x.k, s.value); again(); };
      l.append(s); rows.append(l);
    }
    fix.append(rows); parts.push(fix);
  }
  parts.push(EL("p", "muted note", `${data.garminText ? "Places come from Garmin’s activity names, so each circle marks the middle of the town or county, not your exact route. " : ""}Place names from <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0), outlines from <a href="https://www.naturalearthdata.com">Natural Earth</a>.`));
  root.replaceChildren(...parts);

  const at = new Map(w.spots.map(s => [s.key, s]));
  root.onpointermove = root.onpointerdown = e => {
    const el = e.target.closest?.("[data-key],[data-cc],[data-region]"); if (!el || el.closest(".thumb")) return hideTip();
    const s = at.get(el.dataset.key) || w.countries.find(c => c.cc === el.dataset.cc) || w.countries.flatMap(c => c.regions).find(r => r.id === el.dataset.region); if (!s) return hideTip();
    const sp = s.sports && Object.entries(s.sports).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} ${n}`).join(" · ");
    showTip(`<b>${esc(s.name)}</b><span>${facts(s)}</span>${sp ? `<span>${sp}</span>` : ""}<span>${span(s)}</span>`, e.clientX, e.clientY);
  };
  root.onpointerleave = hideTip;
  root.onclick = e => { const el = e.target.closest?.(".at-world [data-cc]"); if (el) document.getElementById(`at-${el.dataset.cc}`)?.scrollIntoView({ behavior: "smooth" }); };
}
