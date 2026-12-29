// Writes a PDF with no library: each page is a set of placed JPEGs, plus a bookmark.
// pages: [{ w, h, title, images: [{ jpeg: Blob, pw, ph, x, y, w, h, r }] }]
// w, h, x, y and r (corner radius) are in points, measured from the top left; pw and ph are the JPEG's pixels.
export function imagesToPDF(pages) {
  const parts = [], offsets = []; let at = 0;
  const enc = new TextEncoder(), f = n => +n.toFixed(2);
  const put = x => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); at += b.size ?? b.length; };
  const obj = (n, body, stream) => {
    offsets[n] = at; put(`${n} 0 obj\n${body}\n`);
    if (stream) { put("stream\n"); put(stream); put("\nendstream\n"); }
    put("endobj\n");
  };
  // Object numbers: 1-3 fixed, then page, contents and images for each page, then the bookmarks.
  let next = 4;
  const ids = pages.map(p => { const n = next; next += 2 + p.images.length; return n; });
  const mark = i => next + i;

  // Rounded rectangle used to clip a card's corners.
  const clip = (x, y, w, h, r) => {
    const k = r * .5523, X = x + w, Y = y + h, p = (...a) => a.map(f).join(" ");
    return `${p(x + r, y)} m ${p(X - r, y)} l ${p(X - r + k, y, X, y + r - k, X, y + r)} c ${p(X, Y - r)} l ${p(X, Y - r + k, X - r + k, Y, X - r, Y)} c ${p(x + r, Y)} l ${p(x + r - k, Y, x, Y - r + k, x, Y - r)} c ${p(x, y + r)} l ${p(x, y + r - k, x + r - k, y, x + r, y)} c h W n `;
  };

  put("%PDF-1.4\n"); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, "<< /Type /Catalog /Pages 2 0 R /Outlines 3 0 R /PageMode /UseOutlines >>");
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${ids.map(n => `${n} 0 R`).join(" ")}] >>`);
  obj(3, `<< /Type /Outlines /Count ${pages.length} /First ${mark(0)} 0 R /Last ${mark(pages.length - 1)} 0 R >>`);
  pages.forEach((p, i) => {
    const n = ids[i];
    const draw = p.images.map((m, j) => {
      const y = p.h - m.y - m.h;
      return `q ${m.r ? clip(m.x, y, m.w, m.h, m.r) : ""}${f(m.w)} 0 0 ${f(m.h)} ${f(m.x)} ${f(y)} cm /I${j} Do Q`;
    }).join("\n");
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.w)} ${f(p.h)}] /Resources << /XObject << ${p.images.map((_, j) => `/I${j} ${n + 2 + j} 0 R`).join(" ")} >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, `<< /Length ${draw.length} >>`, draw);
    p.images.forEach((m, j) => obj(n + 2 + j, `<< /Type /XObject /Subtype /Image /Width ${m.pw} /Height ${m.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.jpeg.size} >>`, m.jpeg));
  });
  pages.forEach((p, i) => obj(mark(i), `<< /Title (${String(p.title).replace(/[^\w .-]/g, "")}) /Parent 3 0 R${i ? ` /Prev ${mark(i - 1)} 0 R` : ""}${i < pages.length - 1 ? ` /Next ${mark(i + 1)} 0 R` : ""} /Dest [${ids[i]} 0 R /Fit] >>`));
  const xref = at, n = offsets.length;
  put(`xref\n0 ${n}\n0000000000 65535 f \n${offsets.slice(1).map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
