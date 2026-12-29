"""Builds the offline map data in geo/ from public datasets. Only needed to refresh that data.

usage: python3 tools/build_geo.py <downloads> <repo>

<downloads> must hold:
  gn/cities500.zip, gn/admin1.txt, gn/country.txt   GeoNames (CC BY 4.0): cities500, admin1CodesASCII, countryInfo
  ne/countries.geojson, ne/admin1.geojson           Natural Earth (public domain): 50m countries, 10m states and provinces
  cen/counties.zip                                  US Census Bureau county gazetteer (public domain)
Needs npx, which fetches mapshaper to simplify the outlines.
"""
import io, json, os, subprocess, sys, zipfile

src, repo = sys.argv[1:3]
out = os.path.join(repo, "geo")
os.makedirs(out, exist_ok=True)
rd = lambda *p: open(os.path.join(src, *p), encoding="utf-8")

countries = {}
for line in rd("gn", "country.txt"):
    if not line.startswith("#") and line.strip():
        c = line.rstrip("\r\n").split("\t")
        countries[c[0]] = c[4]
regions = {}
for line in rd("gn", "admin1.txt"):
    code, name = line.rstrip("\r\n").split("\t")[:2]
    regions[code] = name
json.dump({"countries": countries, "regions": regions}, open(os.path.join(out, "names.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

# name, country, region, latitude, longitude, population. Smaller towns are kept for the US only, to limit the size.
rows = []
with zipfile.ZipFile(os.path.join(src, "gn", "cities500.zip")) as z, z.open("cities500.txt") as f:
    for line in io.TextIOWrapper(f, "utf-8"):
        c = line.rstrip("\n").split("\t")
        pop = int(c[14] or 0)
        if c[7] in ("PPLH", "PPLQ", "PPLW") or (pop < 5000 and c[8] != "US" and c[7] != "PPLC"):
            continue
        rows.append((c[1], c[8], c[10], round(float(c[4]), 3), round(float(c[5]), 3), pop))
rows.sort(key=lambda r: -r[5])
with zipfile.ZipFile(os.path.join(src, "cen", "counties.zip")) as z, z.open(z.namelist()[0]) as f:
    lines = io.TextIOWrapper(f, "utf-8")
    head = [h.strip() for h in next(lines).split("\t")]
    for line in lines:
        c = dict(zip(head, (x.strip() for x in line.split("\t"))))
        name = c["NAME"].replace(" Census Area", " County").replace(" City and Borough", " County").replace(" Borough", " County")
        rows.append((name, "US", c["USPS"], round(float(c["INTPTLAT"]), 3), round(float(c["INTPTLONG"]), 3), 0))
with open(os.path.join(out, "places.tsv"), "w", encoding="utf-8") as f:
    f.writelines("\t".join(map(str, r)) + "\n" for r in rows)

shape = lambda *a: subprocess.run(["npx", "-y", "mapshaper@0.6", *a], check=True)
shape(os.path.join(src, "ne", "countries.geojson"), "-filter", "ISO_A2_EH != 'AQ'", "-each", "id = ISO_A2_EH", "-filter-fields", "id",
      "-simplify", "25%", "keep-shapes", "-rename-layers", "a", "-o", os.path.join(out, "world.json"), "format=topojson", "quantization=20000")
shape(os.path.join(src, "ne", "admin1.geojson"), "-filter", "iso_a2 != 'AQ'", "-each", "id = gn_a1_code || '', cc = iso_a2", "-filter-fields", "id,cc",
      "-simplify", "5%", "keep-shapes", "-rename-layers", "a", "-o", os.path.join(out, "regions.json"), "format=topojson", "quantization=60000")
for n in sorted(os.listdir(out)):
    print(n, os.path.getsize(os.path.join(out, n)))
