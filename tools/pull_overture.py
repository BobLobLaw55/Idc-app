"""Pull food places from Overture Maps for each area in tools/areas.json.

Overture Places is open data (see https://docs.overturemaps.org/attribution/), so the
list can be stored. Writes data/places/<area>.json. Run by .github/workflows/pull-places.yml.
"""
import json, os, re, duckdb

REL = os.environ["REL"]
areas = json.load(open("tools/areas.json"))
want = [a.strip() for a in os.environ.get("AREAS", "").split(",") if a.strip()] or list(areas)
FOOD = re.compile(r"restaurant|food|pizza|burger|sushi|taco|bar_and_grill|grill|cafe|diner|steak|bbq|barbecue|wing|deli|sandwich|seafood|noodle|ramen|bistro|pub|brewery|gastropub|buffet|eatery|chicken|hot_dog|poke|bagel|bakery|breakfast|brunch|dessert|ice_cream|donut")

con = duckdb.connect()
for ext in ("httpfs", "spatial"):
    con.execute(f"INSTALL {ext}; LOAD {ext};")
con.execute("SET s3_region='us-west-2';")
src = f"s3://overturemaps-us-west-2/release/{REL}/theme=places/type=place/*"
cols = [r[0] for r in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{src}', hive_partitioning=1) LIMIT 1").fetchall()]
print("columns:", cols)
os.makedirs("data/places", exist_ok=True)

def strings(x):
    """Every string inside a (possibly nested) struct/list, in order."""
    if x is None: return []
    if isinstance(x, str): return [x]
    if isinstance(x, dict): return [s for v in x.values() for s in strings(v)]
    if isinstance(x, (list, tuple)): return [s for v in x for s in strings(v)]
    return []

has = set(cols)
catcols = [c for c in ("basic_category", "taxonomy", "categories") if c in has]
print("category columns:", catcols)

for aid in want:
    xmin, ymin, xmax, ymax = areas[aid]["bbox"]
    extra = ", operating_status" if "operating_status" in has else ""
    rows = con.execute(f"""
      SELECT id, names.primary AS name, {", ".join(catcols)}, confidence, websites, phones, addresses, brand{extra},
             ST_Y(geometry) AS lat, ST_X(geometry) AS lng
      FROM read_parquet('{src}', hive_partitioning=1)
      WHERE bbox.xmin BETWEEN {xmin} AND {xmax} AND bbox.ymin BETWEEN {ymin} AND {ymax}
    """).fetchall()
    names = [d[0] for d in con.description]
    out = []
    for r in rows:
        d = dict(zip(names, r))
        tags = []
        for c in catcols:
            for t in strings(d.get(c)):
                if t not in tags: tags.append(t)
        if not any(FOOD.search(t) for t in tags):
            continue
        addr = ((d["addresses"] or [{}])[0] or {})
        out.append({
            "id": d["id"], "name": d["name"], "basic": d.get("basic_category"), "tags": tags[:12],
            "confidence": round(d["confidence"] or 0, 3), "website": (d["websites"] or [None])[0], "phone": (d["phones"] or [None])[0],
            "address": addr.get("freeform"), "city": addr.get("locality"),
            "brand": ((d["brand"] or {}).get("names") or {}).get("primary") if d["brand"] else None,
            "status": d.get("operating_status"), "lat": round(d["lat"], 6), "lng": round(d["lng"], 6),
        })
    if out[:1]: print("sample:", json.dumps(out[0])[:400])
    json.dump({"area": aid, "release": REL, "count": len(out), "places": out}, open(f"data/places/{aid}.json", "w"), indent=0)
    print(aid, len(rows), "places,", len(out), "food")
