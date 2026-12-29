import { yearStats } from "./stats.js";

const DAY = 864e5, MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const int = n => Math.round(n).toLocaleString("en");
const one = n => n >= 100 ? int(n) : n.toFixed(1).replace(/\.0$/, "");
const short = n => n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}k` : n >= 10 ? int(n) : one(n);
const EL = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

function metrics(u, timed) {
  const ft = u.short === "mi" ? 3.28084 : 1, up = ft === 1 ? "m" : "ft";
  return [
    { k: "dist", name: "Distance", unit: u.short, v: s => s.dist / u.k, f: one, a: a => a.dist / u.k },
    { k: "time", name: timed ? "Active time" : "Moving time", unit: "h", v: s => s.moving / 3600, f: one, a: a => a.moving / 3600 },
    { k: "count", name: "Activities", unit: "", v: s => s.count, f: int, a: () => 1 },
    { k: "days", name: "Active days", unit: "", v: s => s.activeDays, f: int },
    { k: "elev", name: "Elevation gain", unit: up, v: s => s.elev * ft, f: int, a: a => a.elev * ft, sparse: true },
    { k: "cal", name: "Calories", unit: "", v: s => s.cal, f: int, a: a => a.cal || 0, sparse: true },
    { k: "streak", name: "Longest streak", unit: "days", v: s => s.streak, f: int },
    { k: "long", name: "Longest activity", unit: u.short, v: s => (s.longest?.dist || 0) / u.k, f: one },
  ];
}
const say = (m, x) => x > 0 ? `${m.f(x)}${m.unit ? ` ${m.unit === "days" && x === 1 ? "day" : m.unit}` : ""}` : "–";
// Better or worse than b. Zero elevation or calories usually means "not recorded", so those get no verdict.
function verdict(m, a, b) {
  if (a == null || b == null || (!a && !b) || (m.sparse && (!a || !b))) return { cls: "none", text: "–" };
  if (!b) return { cls: "up", text: "Up from none" };
  const p = Math.round((a - b) / b * 100);
  if (!p) return { cls: "same", text: "Same" };
  return { cls: p > 0 ? "up" : "down", text: p > 999 ? `${Math.round(a / b)} times` : `${Math.abs(p)}%` };
}
const WORD = { up: "Up ", down: "Down " };
const mark = (d, extra = "") => `<span class="mk ${d.cls}"${WORD[d.cls] ? ` aria-label="${d.text.startsWith("Up") ? "" : WORD[d.cls]}${d.text}${extra}" role="img"` : ""}>${d.text}${extra}</span>`;

// Where today falls, so an unfinished year is only ever compared up to the same date.
function clock() {
  const n = new Date(), m = n.getMonth(), d = n.getDate();
  return { year: n.getFullYear(), m, label: `${d} ${MON[m]}`, past: x => x.getUTCMonth() < m || (x.getUTCMonth() === m && x.getUTCDate() <= d) };
}
function ticks(max) {
  max ||= 1; // all zeros still needs an axis
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw);
  const out = []; for (let t = 0; t < max + step * .999; t += step) out.push(t);
  return out;
}

const tip = EL("div", "tip"); tip.hidden = true; document.body.append(tip);
export function showTip(html, x, y) {
  tip.innerHTML = html; tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + "px";
  tip.style.top = (y - r.height - 14 < 8 ? y + 18 : y - r.height - 14) + "px";
}
export const hideTip = () => { tip.hidden = true; };

function bars(m, all, A, B, W) {
  const H = 210, L = 38, T = 24, Bm = 24, band = (W - L) / all.length, w = Math.min(24, band - 4);
  const tk = ticks(Math.max(...all.map(s => m.v(s)))), top = tk.at(-1), y = v => T + (H - T - Bm) * (1 - v / top);
  let g = tk.map(t => `<line x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grd"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${short(t)}</text>`).join("");
  all.forEach((s, i) => {
    const v = m.v(s), x = L + band * (i + .5), h = y(0) - y(v), r = Math.min(4, h), on = s.year === A ? "a" : s.year === B ? "b" : "";
    if (h > 0) g += `<path class="bar ${on}" d="M${x - w / 2} ${y(0)}V${y(v) + r}q0 ${-r} ${r} ${-r}H${x + w / 2 - r}q${r} 0 ${r} ${r}V${y(0)}Z"/>`;
    if (on && v > 0 && (on === "a" || band >= 30)) g += `<text class="val" x="${x}" y="${y(v) - 6}" text-anchor="middle">${short(v)}</text>`;
    g += `<text class="${on ? "on" : ""}" x="${x}" y="${H - 6}" text-anchor="middle">${band >= 36 ? s.year : `’${String(s.year).slice(2)}`}</text>`;
    g += `<rect class="hit" data-i="${i}" x="${L + band * i}" y="0" width="${band}" height="${H}"/>`;
  });
  const box = EL("figure", "cmp-chart", `<figcaption>${m.name}${m.unit ? ` <span>${m.unit}</span>` : ""}</figcaption><svg width="${W}" height="${H}" role="img" aria-label="${m.name} by year. The table below has every value.">${g}</svg>`);
  box.querySelectorAll(".hit").forEach(h => {
    const s = all[h.dataset.i];
    h.onpointermove = h.onpointerdown = e => showTip(`<b>${s.year}</b><span>${say(m, m.v(s))}</span>`, e.clientX, e.clientY);
    h.onpointerleave = hideTip;
  });
  return box;
}

// Running total by day of the year. Dates use a leap-year axis so the same date lines up in both years.
function race(m, a, b, W) {
  const H = 300, L = 44, R = W < 520 ? 64 : 104, T = 16, Bm = 26, now = new Date();
  const slot = d => Math.round((Date.UTC(2024, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2024, 0, 1)) / DAY);
  const today = slot(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
  const run = s => {
    const add = new Array(366).fill(0); let last = 365;
    for (const x of s.acts) add[slot(x.date)] += m.a(x);
    if (s.year === now.getFullYear()) last = today;
    let t = 0; return add.slice(0, last + 1).map(v => t += v);
  };
  const A = run(a), B = run(b), tk = ticks(Math.max(A.at(-1), B.at(-1))), top = tk.at(-1);
  const x = i => L + (W - L - R) * i / 365, y = v => T + (H - T - Bm) * (1 - v / top);
  const path = r => "M" + r.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("L");
  let ya = y(A.at(-1)), yb = y(B.at(-1));
  if (Math.abs(ya - yb) < 34) { const mid = Math.min(H - Bm - 34, Math.max(T + 22, (ya + yb) / 2)), up = ya <= yb ? 1 : -1; ya = mid - 17 * up; yb = mid + 17 * up; }
  const end = (s, r, cls, ly) => `<circle class="dot ${cls}" cx="${x(r.length - 1)}" cy="${y(r.at(-1))}" r="4"/><text class="on" x="${W - R + 12}" y="${ly}">${s.year}</text><text x="${W - R + 12}" y="${ly + 15}">${say(m, r.at(-1))}</text>`;
  const svg = tk.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grd"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${short(t)}</text>`).join("")
    + MON.map((n, i) => W < 520 && i % 2 ? "" : `<text x="${x(slot(new Date(Date.UTC(2024, i, 15))))}" y="${H - 6}" text-anchor="middle">${n}</text>`).join("")
    + `<path class="ln b" d="${path(B)}"/><path class="ln a" d="${path(A)}"/>${end(b, B, "b", yb)}${end(a, A, "a", ya)}<line class="cross" y1="${T}" y2="${H - Bm}" visibility="hidden"/><rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}"/>`;
  const box = EL("div", "", `<svg width="${W}" height="${H}" role="img" aria-label="${m.name} added up through the year, ${a.year} against ${b.year}">${svg}</svg>`);
  const hit = box.querySelector(".hit"), cross = box.querySelector(".cross");
  hit.onpointermove = hit.onpointerdown = e => {
    const r = hit.getBoundingClientRect(), i = Math.max(0, Math.min(365, Math.round((e.clientX - r.left) / r.width * 365))), d = new Date(Date.UTC(2024, 0, 1 + i));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    const row = (s, q, c) => i < q.length ? `<span><i class="key ${c}"></i>${s.year}: ${say(m, q[i])}</span>` : "";
    showTip(`<b>By ${d.getUTCDate()} ${MON[d.getUTCMonth()]}</b>${row(a, A, "a")}${row(b, B, "b")}`, e.clientX, e.clientY);
  };
  hit.onpointerleave = () => { hideTip(); cross.setAttribute("visibility", "hidden"); };
  return box;
}

// Twelve months or four quarters: each against the same one in the other year, and against the one just before it.
function periods(m, A, B, before, size, W) {
  const now = clock(), n = 12 / size, live = A.year === now.year || B.year === now.year, cur = Math.floor(now.m / size);
  const names = size === 1 ? MON : ["Q1", "Q2", "Q3", "Q4"], word = size === 1 ? "month" : "quarter";
  const sum = (s, i, cut) => s.acts.reduce((t, a) => t + (Math.floor(a.date.getUTCMonth() / size) === i && (!cut || now.past(a.date)) ? m.a(a) : 0), 0);
  const val = (s, i) => s.year === now.year && i > cur ? null : sum(s, i, live && i === cur);
  const rows = names.map((name, i) => {
    const a = val(A, i), b = val(B, i), going = live && i === cur;
    const prev = i ? sum(A, i - 1) : before ? sum(before, n - 1) : null;
    return { name, a, b, vs: verdict(m, a, b), going, prev: a == null || going ? null : verdict(m, a, prev), cut: live && i === cur };
  });

  const H = 250, L = 44, T = 34, Bm = 26, band = (W - L) / n, w = Math.min(size === 1 ? 24 : 48, (band - 8) / 2);
  const tk = ticks(Math.max(...rows.flatMap(r => [r.a || 0, r.b || 0]))), top = tk.at(-1), y = v => T + (H - T - Bm) * (1 - v / top);
  let g = tk.map(t => `<line x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grd"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${short(t)}</text>`).join("");
  rows.forEach((r, i) => {
    const c = L + band * (i + .5);
    [["b", r.b, c - w - 1], ["a", r.a, c + 1]].forEach(([cls, v, x]) => {
      if (!v) return;
      const k = Math.min(4, y(0) - y(v), w / 2);
      g += `<path class="bar ${cls}" d="M${x} ${y(0)}V${y(v) + k}q0 ${-k} ${k} ${-k}H${x + w - k}q${k} 0 ${k} ${k}V${y(0)}Z"/>`;
    });
    const ty = y(Math.max(r.a || 0, r.b || 0)) - 8;
    if (r.vs.cls === "up") g += `<path class="mup" d="M${c - 6} ${ty}h12l-6 -10z"/>`;
    if (r.vs.cls === "down") g += `<path class="mdown" d="M${c - 6} ${ty - 10}h12l-6 10z"/>`;
    g += `<text x="${c}" y="${H - 6}" text-anchor="middle">${band < 30 ? r.name[0] : r.name}</text><rect class="hit" data-i="${i}" x="${L + band * i}" y="0" width="${band}" height="${H}"/>`;
  });
  const up = rows.filter(r => r.vs.cls === "up").length, down = rows.filter(r => r.vs.cls === "down").length;
  const cell = (r, v) => v == null ? `<td class="muted">Not yet</td>` : `<td>${say(m, v)}</td>`;
  const box = EL("section", "cmp-box", `<h3>${size === 1 ? "Month by month" : "Quarter by quarter"}: ${m.name.toLowerCase()}</h3>
<p class="cmp-key"><span><i class="key b"></i>${B.year}</span><span><i class="key a"></i>${A.year}</span><span class="mk up">${up} better</span><span class="mk down">${down} behind</span></p>
<svg width="${W}" height="${H}" role="img" aria-label="${m.name} by ${word}, ${A.year} against ${B.year}. The table below has every value.">${g}</svg>
<div class="cmp-scroll" tabindex="0" role="region" aria-label="${m.name} by ${word}"><table><thead><tr><th scope="col">${size === 1 ? "Month" : "Quarter"}</th><th scope="col">${A.year}</th><th scope="col">${B.year}</th><th scope="col">Against ${B.year}</th><th scope="col">Against the ${word} before</th></tr></thead><tbody>${rows.map(r => `<tr><th scope="row">${r.name}${r.cut ? "*" : ""}</th>${cell(r, r.a)}${cell(r, r.b)}<td>${mark(r.vs)}</td><td>${r.going ? `<span class="muted">Still going</span>` : r.prev ? mark(r.prev) : `<span class="muted">–</span>`}</td></tr>`).join("")}</tbody></table></div>
${live ? `<p class="muted note">* Counts both years up to ${now.label} only, because ${now.year} isn’t finished.</p>` : ""}`);
  box.querySelectorAll(".hit").forEach(h => {
    const r = rows[h.dataset.i];
    h.onpointermove = h.onpointerdown = e => showTip(`<b>${r.name}${r.cut ? ` to ${now.label}` : ""}</b><span><i class="key a"></i>${A.year}: ${r.a == null ? "Not yet" : say(m, r.a)}</span><span><i class="key b"></i>${B.year}: ${r.b == null ? "Not yet" : say(m, r.b)}</span>${WORD[r.vs.cls] ? `<span>${r.vs.text.startsWith("Up") ? "" : WORD[r.vs.cls]}${r.vs.text}</span>` : ""}`, e.clientX, e.clientY);
    h.onpointerleave = hideTip;
  });
  return box;
}

// v holds the view's own choices: { a, b, metric }
export function renderCompare(root, { acts, years, sport, u, timed, accent, v }) {
  hideTip();
  root.style.setProperty("--acc", accent);
  if (years.length < 2) { root.replaceChildren(EL("p", "muted", "A comparison needs at least two years, and this file only has one.")); return; }
  if (!years.includes(v.a)) v.a = years[0];
  if (!years.includes(v.b) || v.b === v.a) v.b = years.find(y => y < v.a) ?? years.find(y => y !== v.a);
  const again = () => renderCompare(root, { acts, years, sport, u, timed, accent, v });
  const all = []; for (let y = years.at(-1); y <= years[0]; y++) all.push(yearStats(acts, y, sport));
  const A = all.find(s => s.year === v.a), B = all.find(s => s.year === v.b);
  const ms = metrics(u, timed).filter(m => all.some(s => m.v(s) > 0)), now = new Date().getFullYear();
  const W = root.clientWidth;

  const head = EL("div", "cmp-head", `<h2 class="ph"><span>${v.a} against</span><em>${v.b}.</em></h2>`);
  const pick = (label, key, other) => {
    const l = EL("label", "fld", label), s = EL("select");
    s.innerHTML = years.filter(y => y !== v[other]).map(y => `<option${y === v[key] ? " selected" : ""}>${y}</option>`).join("");
    s.onchange = () => { v[key] = +s.value; again(); root.querySelectorAll(".cmp-head select")[key === "a" ? 0 : 1].focus(); };
    l.append(s); return l;
  };
  const sel = EL("div", "two-sel"); sel.append(pick("Year", "a", "b"), pick("Compare with", "b", "a")); head.append(sel);

  // With an unfinished year in the pair, both sides stop at today's date so the verdicts are fair.
  const today = clock(), live = v.a === now || v.b === now, soFar = acts.filter(a => today.past(a.date));
  const fair = s => live ? yearStats(soFar, s.year, sport) : s, FA = fair(A), FB = fair(B);
  const vs = ms.map(m => verdict(m, m.v(FA), m.v(FB))), tally = c => vs.filter(d => d.cls === c).length;
  const sum = EL("div", "cmp-sum", `<strong>${v.a} is ahead of ${v.b} on ${tally("up")} of ${ms.length} measures</strong><span class="mk up">${tally("up")} better</span><span class="mk down">${tally("down")} behind</span>${tally("same") ? `<span class="mk same">${tally("same")} the same</span>` : ""}`);
  const tiles = EL("div", "cmp-tiles", ms.map((m, i) => `<div class="${vs[i].cls}"><span class="lab">${m.name}</span><b>${say(m, m.v(FA))}</b><span>${say(m, m.v(FB))} in ${v.b}</span>${mark(vs[i], { up: " better", down: " behind" }[vs[i].cls] && vs[i].text.endsWith("%") ? { up: " better", down: " behind" }[vs[i].cls] : "")}</div>`).join(""));
  const partial = live ? EL("p", "muted note", `${now} isn’t finished, so these totals count both years up to ${today.label} only.`) : "";

  const rm = ms.filter(m => m.a), cur = rm.find(m => m.k === v.metric) || rm[0], parts = [];
  if (cur) {
    const ctl = EL("div", "cmp-measure", `<span class="muted">Show</span>`);
    rm.forEach(m => {
      const b = EL("button", "op", m.name); b.setAttribute("aria-pressed", String(m === cur));
      b.onclick = () => { v.metric = m.k; again(); root.querySelector(".cmp-measure [aria-pressed=true]").focus({ preventScroll: true }); };
      ctl.append(b);
    });
    const line = EL("section", "cmp-box", `<h3>Running total: ${cur.name.toLowerCase()}</h3>`); line.append(race(cur, A, B, W - 50));
    const before = all.find(s => s.year === v.a - 1);
    parts.push(ctl, periods(cur, A, B, before, 1, W - 50), periods(cur, A, B, before, 3, W - 50), line);
  }

  const legend = `<p class="cmp-key"><span><i class="key a"></i>${v.a}</span><span><i class="key b"></i>${v.b}</span><span><i class="key"></i>Other years</span></p>`;
  const multi = EL("section", "cmp-box", `<h3>Every year</h3>${legend}`), cols = W > 700 ? 2 : 1, cw = Math.floor((W - 50 - (cols - 1) * 36) / cols);
  const gr = EL("div", "cmp-multi"); gr.style.gridTemplateColumns = `repeat(${cols},${cw}px)`;
  gr.append(...ms.filter(m => ["dist", "time", "count", "days", "elev", "cal"].includes(m.k)).map(m => bars(m, all, v.a, v.b, cw))); multi.append(gr);

  const table = EL("section", "cmp-box", `<h3>All the numbers</h3><div class="cmp-scroll" tabindex="0" role="region" aria-label="All the numbers by year"><table><thead><tr><th scope="col">Year</th>${ms.map(m => `<th scope="col">${m.name}</th>`).join("")}</tr></thead><tbody>${[...all].reverse().map((s, i, list) => {
    const p = list[i + 1], cut = s.year === now, prior = p && cut ? yearStats(soFar, p.year, sport) : p, self = cut ? yearStats(soFar, now, sport) : s;
    return `<tr><th scope="row">${s.year}</th>${ms.map(m => {
      const d = p ? verdict(m, m.v(self), m.v(prior)) : { cls: "none", text: "" };
      return `<td>${say(m, m.v(s))}<br>${d.cls === "none" ? "" : mark(d)}</td>`;
    }).join("")}</tr>`;
  }).join("")}</tbody></table></div><p class="muted note">Arrows compare each year with the one before it.${years[0] === now ? ` For ${now}, both years are counted up to ${today.label}.` : ""}</p>`);
  root.replaceChildren(...[head, sum, tiles, partial, ...parts, multi, table].filter(Boolean));
}
