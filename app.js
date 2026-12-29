import { readExport, readCSV, activitiesFromGarmin, readRoutes } from "./parse.js";
import { yearStats, years, groupOf } from "./stats.js";
import { renderCard, available, units, THEMES } from "./cards.js";
import { demo } from "./demo.js";
import { renderCompare } from "./compare.js";
import { imagesToPDF } from "./pdf.js";
import { renderAtlas } from "./atlas.js";

const $ = id => document.getElementById(id);
const st = { data: null, routes: new Map(), routesKey: "", theme: 0, sport: "All", bib: "Distance", mi: false, contours: true, name: "", year: 0, view: "cards", cmp: {}, atlas: {} };

function thumb(html, w) {
  const box = document.createElement("div");
  box.className = "thumb";
  box.style.width = w + "px"; box.style.height = w * 16 / 9 + "px";
  box.innerHTML = html;
  box.firstElementChild.style.transform = `scale(${w / 1080})`;
  return box;
}

function opts(s, routes, name) {
  return { u: units(st.mi), theme: THEMES[st.theme], contours: st.contours, name: name || "Alex", year: s.year, bib: st.bib, routes };
}

function landing() {
  const { s, routes } = demo(), o = opts(s, routes, "Alex");
  const stage = $("stage"), W = Math.min(302, (stage.clientWidth || 900) / 3.2);
  [["results", -11, -1.02], ["route", 10, 1.02], ["bib", -3, 0]].forEach(([k, rot, off], i) => {
    const t = thumb(renderCard(k, s, o), W);
    t.classList.add("deal");
    t.style.cssText += `;left:calc(50% + ${off * W - W / 2}px);top:${i === 2 ? 40 : 80}px;--r:${rot}deg;z-index:${i === 2 ? 3 : 2};animation-delay:${.35 + i * .15}s`;
    stage.append(t);
  });
  $("over").append(thumb(renderCard("profile", s, o), 220));
  const sc = $("scatter");
  [["bib", "01 · The bib", 2, 60, -4], ["results", "02 · Official results", 27, 220, 3], ["log", "05 · Training log", 52, 20, -2], ["route", "07 · Longest route", 77, 180, 5]].forEach(([k, label, x, y, rot]) => {
    const d = document.createElement("div"); d.className = "scat"; d.style.cssText = `left:${x}%;top:${y}px;transform:rotate(${rot}deg)`;
    d.append(thumb(renderCard(k, s, o), 240));
    const p = document.createElement("p"); p.textContent = label; d.append(p);
    sc.append(d);
  });
}

// Upload
const status = t => { $("status").textContent = t; $("hstatus").textContent = t; };
const setUnit = mi => { st.mi = mi; $("unit").value = mi ? "1" : "0"; };
function showRecap(data) {
  st.data = data; st.name = data.firstName || "";
  const ys = years(data.activities); st.year = ys[0]; st.routesKey = "";
  $("year").innerHTML = ys.map(y => `<option>${y}</option>`).join("");
  $("nm").value = st.name;
  if (data.miles != null) setUnit(data.miles);
  $("srcfld").hidden = !data.garminText; $("srcunit").value = data.miles ? "1" : "0";
  sportPills(); st.cmp = {}; st.atlas = {}; delete $("atlas").dataset.ready; setView("cards");
  $("found").textContent = `${data.activities.length} activities${data.sampleRoutes ? " in the sample" : " found"} · nothing uploaded`;
  $("landing").hidden = true; $("recap").hidden = false; scrollTo(0, 0);
  return draw();
}
$("sample").onclick = () => { const d = demo(); showRecap({ activities: d.acts, firstName: "Alex", sampleRoutes: d.routes }); };

async function open(file) {
  if (!file) return;
  status(`Reading ${file.name}…`);
  try {
    const data = await (/\.csv$/i.test(file.name) ? readCSV(file, /^en-US/i.test(navigator.language)) : readExport(file));
    if (!data.activities.length) throw new Error("No activities found in this export.");
    await showRecap(data);
    status("");
  } catch (e) {
    status(e.message || "Could not read this file. Use a CSV from Peloton or Garmin, or the zip Strava emails you.");
  }
}

// Options and card list for one year, from the current settings.
function plan(s, routes) {
  const o = opts(s, routes, st.name || "Athlete"), list = s.count ? available(s, routes) : [];
  o.total = list.length; o.timed = st.data.timed;
  if (!s.dist && o.bib === "Distance") o.bib = "Hours";
  return { s, o, list };
}

function setView(v) {
  st.view = v;
  for (const [name, panel, tab] of [["cards", "grid", "tabcards"], ["compare", "compare", "tabcompare"], ["atlas", "atlas", "tabatlas"]]) {
    $(panel).hidden = v !== name; $(tab).setAttribute("aria-selected", String(v === name));
  }
  document.querySelectorAll("[data-cards]").forEach(e => { e.hidden = (v !== "cards" && !(v === "atlas" && e.hasAttribute("data-atlas"))) || (e.id === "shareall" && !canShare); });
}

// Where each activity started, for files with GPS. Reads every route file once, then keeps the result.
function startPoints(data, tell) {
  if (data.sampleRoutes) return Promise.resolve(new Map([...data.sampleRoutes].map(([id, p]) => [id, { lat: p[0][0], lon: p[0][1] }])));
  if (!data.zip) return Promise.resolve(null);
  return data.starts ??= readRoutes(data.zip, data.base, data.activities, (n, of) => tell(`Finding your places: ${n.toLocaleString("en")} of ${of.toLocaleString("en")} routes read…`))
    .then(routes => new Map([...routes].map(([id, p]) => [id, { lat: p[0][0], lon: p[0][1] }])));
}

async function draw() {
  if (st.view === "compare") {
    $("ptitle").textContent = `${st.name || "Your"}${st.name ? "'s" : ""} years,`;
    return renderCompare($("compare"), { acts: st.data.activities, years: years(st.data.activities), sport: st.sport, u: units(st.mi), timed: st.data.timed, accent: THEMES[st.theme].accent, v: st.cmp });
  }
  if (st.view === "atlas") {
    $("ptitle").textContent = `${st.name || "Your"}${st.name ? "'s" : ""} places,`;
    const data = st.data, turn = st.turn = (st.turn || 0) + 1;
    return renderAtlas($("atlas"), {
      data, sport: st.sport, u: units(st.mi), theme: THEMES[st.theme], name: st.name, contours: st.contours, v: st.atlas, thumb,
      starts: tell => startPoints(data, tell), alive: () => st.data === data && st.turn === turn && st.view === "atlas",
      save: async (html, name) => download(await shot(html), name),
    });
  }
  const s = yearStats(st.data.activities, st.year, st.sport);
  const key = st.year + st.sport;
  if (st.routesKey !== key) {
    const need = s.longest ? [s.longest] : [];
    st.routes = st.data.sampleRoutes || await readRoutes(st.data.zip, st.data.base, need);
    st.routesKey = key;
  }
  $("ptitle").textContent = `${st.name || "Your"}${st.name ? "'s" : ""} ${st.year},`;
  const { o, list } = plan(s, st.routes);
  const grid = $("grid"), W = Math.max(200, Math.min(320, (grid.clientWidth - 56) / 3));
  $("pdfyear").textContent = `${st.year} as PDF`;
  $("saveall").textContent = `Save all ${list.length} cards`;
  grid.replaceChildren(...list.map(([k, label], i) => {
    const box = document.createElement("div"); box.className = "cardbox"; box.style.animationDelay = i * .08 + "s";
    const t = thumb(renderCard(k, s, o), W); t.setAttribute("role", "img"); t.setAttribute("aria-label", label + " card");
    const row = document.createElement("div"); row.className = "cb-row";
    row.innerHTML = `<span>0${i + 1} · ${label}</span>`;
    const b = document.createElement("button"); b.className = "op"; b.textContent = "Save";
    b.onclick = () => save(k, s, o, `${st.year}-${i + 1}-${k}.png`);
    row.append(b); box.append(t, row); return box;
  }));
  if (!list.length) grid.innerHTML = `<p class="muted">No ${st.sport === "All" ? "" : st.sport.toLowerCase() + " "}activities in ${st.year}.</p>`;
  st.last = { s, o, list };
}

const png = (k, s, o) => shot(renderCard(k, s, o));
async function shot(html) {
  const host = document.createElement("div"); host.innerHTML = html; $("render").append(host);
  try {
    // html-to-image drops stylesheet rules inside an SVG, so write a map's colours onto its shapes first.
    host.querySelectorAll(".map *").forEach(e => {
      const c = getComputedStyle(e);
      for (const k of ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-linejoin", "paint-order", "font-family", "font-weight"]) e.style.setProperty(k, c.getPropertyValue(k));
    });
    await document.fonts.ready;
    return await htmlToImage.toBlob(host.firstElementChild, { width: 1080, height: 1920, pixelRatio: 1, cacheBust: true });
  } finally { host.remove(); }
}
function download(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const save = async (k, s, o, name) => download(await png(k, s, o), name);

// One PDF page: a year's heading and card captions, laid out like the Cards view. The cards go on top as images.
const SHEET = { pad: 60, top: 170, w: 400, h: 400 * 16 / 9, gap: 40, cap: 54 };
function sheet(year, name, sport, labels) {
  const { pad, top, w, h, gap, cap } = SHEET, cols = labels.length > 6 ? 4 : Math.min(3, labels.length), rows = Math.ceil(labels.length / cols);
  // A year with only one or two cards still needs room for its heading.
  const W = pad * 2 + Math.max(cols, 2) * (w + gap) - gap, H = top + rows * (h + cap) + pad - 20;
  const at = labels.map((_, i) => ({ x: pad + (i % cols) * (w + gap), y: top + Math.floor(i / cols) * (h + cap) }));
  const el = document.createElement("div"); el.className = "sheet"; el.style.cssText = `width:${W}px;height:${H}px`;
  const h1 = document.createElement("h1"); h1.className = "ph";
  const a = document.createElement("span"), b = document.createElement("em");
  a.textContent = `${name ? `${name}'s` : "Your"} ${year},`; b.textContent = sport === "All" ? "in sport." : `${{ Run: "running", Ride: "riding", Walk: "walking", Swim: "swimming", Strength: "strength" }[sport]}.`;
  h1.append(a, b); el.append(h1);
  el.insertAdjacentHTML("beforeend", `<span class="wm"><i></i>yearbib<i></i></span>${labels.map((l, i) => `<p style="left:${at[i].x}px;top:${at[i].y + h + 14}px">0${i + 1} · ${l}</p>`).join("")}`);
  return { el, W, H, at };
}

// Draws every card for the given years, newest first, into one PDF with a page per year.
async function savePDF(ys, name) {
  const btns = [$("pdfall"), $("pdfyear")], say = t => { $("pdfst").hidden = !t; $("pdfst").textContent = t; };
  btns.forEach(b => { b.disabled = true; });
  try {
    say("Getting your cards ready…");
    // Settle every card first, so changing a setting part way through can't mix styles.
    const { data, sport, name: who } = st, jobs = [], plans = [];
    for (const y of ys) {
      const s = yearStats(data.activities, y, sport);
      if (s.count) plans.push(plan(s, new Map()));
    }
    for (const p of plans) {
      const routes = data.sampleRoutes || await readRoutes(data.zip, data.base, p.s.longest ? [p.s.longest] : []);
      const list = available(p.s, routes), o = { ...p.o, routes, total: list.length };
      if (list.length) jobs.push({ s: p.s, o, list });
    }
    if (!jobs.length) return say("There are no cards to save for this sport.");
    const pages = []; let fontEmbedCSS;
    await document.fonts.ready;
    const shoot = async (el, width, height, pixelRatio) => {
      const host = document.createElement("div"); host.append(el); $("render").append(host);
      try {
        fontEmbedCSS ??= await htmlToImage.getFontEmbedCSS(el);
        const canvas = await htmlToImage.toCanvas(el, { width, height, pixelRatio, fontEmbedCSS });
        const jpeg = await new Promise(r => canvas.toBlob(r, "image/jpeg", .92));
        if (!jpeg) throw new Error("no image");
        return { jpeg, pw: canvas.width, ph: canvas.height };
      } finally { host.remove(); }
    };
    const pt = .6; // sheet pixels to points
    for (const [i, { s, o, list }] of jobs.entries()) {
      say(`Drawing ${s.year} (${i + 1} of ${jobs.length})…`);
      const { el, W, H, at } = sheet(s.year, who, sport, list.map(([, label]) => label));
      const images = [{ ...await shoot(el, W, H, 1.5), x: 0, y: 0, w: W * pt, h: H * pt }];
      for (const [j, [k]] of list.entries()) {
        const box = document.createElement("div"); box.innerHTML = renderCard(k, s, o);
        images.push({ ...await shoot(box.firstElementChild, 1080, 1920, .75), x: at[j].x * pt, y: at[j].y * pt, w: SHEET.w * pt, h: SHEET.h * pt, r: 20 * pt });
      }
      pages.push({ w: W * pt, h: H * pt, title: s.year, images });
    }
    download(imagesToPDF(pages), name);
    say(`Saved ${pages.length === 1 ? pages[0].title : `${pages.length} years, one per page,`} to ${name}.`);
  } catch {
    say("The PDF could not be made. Please try again.");
  } finally { btns.forEach(b => { b.disabled = false; }); }
}

// Controls
const canShare = !!navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] });
function radio(el, values, cur, onPick, render) {
  el.replaceChildren(...values.map((v, i) => {
    const b = render(v, i); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(cur() === v));
    b.onclick = () => { onPick(v); [...el.children].forEach((c, j) => c.setAttribute("aria-checked", String(j === i))); draw(); };
    return b;
  }));
}
const pill = v => { const b = document.createElement("button"); b.className = "op"; b.textContent = v; return b; };
// Offer only the sports this file contains.
function sportPills() {
  const has = new Set(st.data.activities.map(a => groupOf(a.type)));
  st.sport = "All";
  radio($("sports"), ["All", ...["Run", "Ride", "Walk", "Swim", "Strength"].filter(g => has.has(g))], () => st.sport, v => { st.sport = v; }, pill);
}
function controls() {
  radio($("themes"), THEMES.map((_, i) => i), () => st.theme, v => { st.theme = v; $("tname").textContent = THEMES[v].name; }, (v) => {
    const b = document.createElement("button"); b.className = "sw"; b.style.background = THEMES[v].ground; b.setAttribute("aria-label", THEMES[v].name);
    b.innerHTML = `<i style="background:${THEMES[v].accent}"></i>`; return b;
  });
  $("tname").textContent = THEMES[0].name;
  radio($("bibs"), ["Distance", "Hours", "Activities"], () => st.bib, v => { st.bib = v; }, pill);
  $("year").onchange = e => { st.year = +e.target.value; draw(); };
  $("unit").onchange = e => { st.mi = e.target.value === "1"; draw(); };
  $("srcunit").onchange = e => {
    const mi = e.target.value === "1";
    st.data.activities = activitiesFromGarmin(st.data.garminText, mi).activities; setUnit(mi); draw();
  };
  let tm; $("nm").oninput = e => { st.name = e.target.value.trim(); clearTimeout(tm); tm = setTimeout(draw, 250); };
  $("contours").onclick = e => { st.contours = !st.contours; e.currentTarget.setAttribute("aria-checked", String(st.contours)); draw(); };
  $("saveall").onclick = async () => {
    const { s, o, list } = st.last;
    for (const [i, [k]] of list.entries()) { await save(k, s, o, `${st.year}-${i + 1}-${k}.png`); await new Promise(r => setTimeout(r, 300)); }
  };
  const tag = () => st.sport === "All" ? "" : `-${st.sport.toLowerCase()}`;
  $("pdfall").onclick = () => savePDF(years(st.data.activities), `yearbib-all-years${tag()}.pdf`);
  $("pdfyear").onclick = () => savePDF([st.year], `yearbib-${st.year}${tag()}.pdf`);
  $("tabcards").onclick = () => { setView("cards"); draw(); };
  $("tabcompare").onclick = () => { setView("compare"); draw(); };
  $("tabatlas").onclick = () => { setView("atlas"); draw(); };
  if (canShare) {
    $("shareall").onclick = async () => {
      const { s, o, list } = st.last;
      const files = await Promise.all(list.map(async ([k], i) => new File([await png(k, s, o)], `${st.year}-${i + 1}-${k}.png`, { type: "image/png" })));
      navigator.share({ files }).catch(() => {});
    };
  }
  const back = e => { e.preventDefault(); $("recap").hidden = true; $("landing").hidden = false; st.data = null; status(""); $("file").value = ""; };
  $("again").onclick = back; $("home").onclick = back;
}

const dz = $("dropzone"), over = $("dropall");
$("file").addEventListener("change", e => open(e.target.files[0]));
let depth = 0;
const hasFile = e => [...(e.dataTransfer?.types || [])].includes("Files");
addEventListener("dragenter", e => { if (!hasFile(e) || !$("recap").hidden) return; e.preventDefault(); if (++depth === 1) over.hidden = false; });
addEventListener("dragover", e => { if (hasFile(e)) e.preventDefault(); });
addEventListener("dragleave", e => { if (!hasFile(e)) return; if (--depth <= 0) { depth = 0; over.hidden = true; } });
addEventListener("drop", e => { if (!hasFile(e)) return; e.preventDefault(); depth = 0; over.hidden = true; dz.classList.remove("over"); if ($("recap").hidden) open(e.dataTransfer.files[0]); });
addEventListener("resize", () => { if (st.data) draw(); });
document.fonts.ready.then(landing);
controls();
export { groupOf };
