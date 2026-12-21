#!/usr/bin/env python3
"""
IDC restaurant master list builder: everything within 30 miles of ZIP 32615.

Steps (run in order, each writes a file into --out, default ./idc_pull):
  1. overture   Pull food places from Overture Maps (free, no key).
  2. dbpr       Load the Florida DBPR food-license CSV you download by hand.
  3. merge      Combine seed list + Overture + DBPR, de-duplicate.
  4. google     Look up each place on Google Places (New) for place_id and distance.
  5. export     Write idc_restaurant_master.xlsx.
  6. refresh    Every 3 months: re-check Google status for all saved places; writes a review list.

Setup:  pip install duckdb pandas openpyxl requests
Google: export GOOGLE_MAPS_API_KEY=...   (Places API (New) must be enabled)

Google terms: only the place_id is kept long term. Website, hours and menus from Google
are fetched live when needed and never written to the master. Websites in the master
come from Overture or from the restaurant's own pages.

Example:
  python pull_restaurants.py overture --release 2026-10-15.0
  python pull_restaurants.py dbpr --file hrfood.csv
  python pull_restaurants.py merge --seed idc_gainesville_restaurant_master.xlsx
  python pull_restaurants.py google
  python pull_restaurants.py export
"""
import argparse, math, os, re, sys, time, difflib, json
from pathlib import Path

CENTER = (29.7916, -82.4942)   # approx. centre of ZIP 32615 (Alachua, FL). Check once with Google.
RADIUS_MI = 30.0
# DBPR rows only give county, so keep the counties that touch the radius; Google fixes distance later.
COUNTIES = {"ALACHUA", "GILCHRIST", "LEVY", "MARION", "PUTNAM", "BRADFORD", "UNION", "COLUMBIA", "CLAY", "SUWANNEE"}
# Overture categories that mean "a place to eat". Drinks-only and sweets are kept but flagged.
FOOD_WORDS = ("restaurant", "food", "pizza", "burger", "bbq", "barbecue", "sushi", "diner", "cafe", "bakery",
              "deli", "sandwich", "steakhouse", "seafood", "taco", "bar_and_grill", "bar", "pub", "brewery",
              "coffee", "ice_cream", "dessert", "caterer", "fast_food", "buffet", "noodle", "ramen", "wings")
OUT_OF_SCOPE = ("coffee", "ice_cream", "dessert", "bakery", "juice", "bubble_tea", "caterer", "brewery")


def miles(a, b):
    """Great-circle distance in miles between (lat, lon) pairs."""
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(h))


def bbox(center, radius):
    dlat = radius / 69.0
    dlon = radius / (69.0 * math.cos(math.radians(center[0])))
    return center[0] - dlat, center[0] + dlat, center[1] - dlon, center[1] + dlon


def norm(name):
    n = re.sub(r"\(.*?\)", " ", (name or "").lower()).replace("&", " and ")
    n = re.sub(r"\b(the|llc|inc|co|restaurant|grill|grille|bar|and)\b", " ", n)
    return re.sub(r"[^a-z0-9]+", "", n)


def same_place(a, b):
    """True if two records are probably the same restaurant."""
    na, nb = norm(a["name"]), norm(b["name"])
    if not na or not nb:
        return False
    short, long_ = sorted((na, nb), key=len)
    close = (na == nb or difflib.SequenceMatcher(None, na, nb).ratio() >= 0.88
             or (len(short) >= 6 and long_.startswith(short)))
    if not close:
        return False
    za, zb = a.get("zip", ""), b.get("zip", "")
    if za and zb and za != zb:
        return False
    sa, sb = street_no(a.get("address", "")), street_no(b.get("address", ""))
    if sa and sb:
        return sa == sb          # same street number: same place; different number: another location
    return bool(za and zb)       # no street numbers to compare: need a matching ZIP


def street_no(addr):
    m = re.match(r"\s*(\d+)", addr or "")
    return m.group(1) if m else ""


def load_json(p):
    return json.loads(Path(p).read_text()) if Path(p).exists() else []


def save_json(p, data):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    Path(p).write_text(json.dumps(data, indent=1))


# ---------------------------------------------------------------- 1. Overture
def cmd_overture(a):
    import duckdb
    s, n, w, e = bbox(CENTER, RADIUS_MI)
    path = f"s3://overturemaps-us-west-2/release/{a.release}/theme=places/type=place/*"
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    q = f"""
      SELECT id, names.primary AS name, categories.primary AS category,
             websites[1] AS website, phones[1] AS phone,
             addresses[1].freeform AS address, addresses[1].locality AS city, addresses[1].postcode AS zip,
             ST_Y(ST_GeomFromWKB(geometry)) AS lat, ST_X(ST_GeomFromWKB(geometry)) AS lon,
             confidence
      FROM read_parquet('{path}', hive_partitioning=1)
      WHERE bbox.xmin BETWEEN {w} AND {e} AND bbox.ymin BETWEEN {s} AND {n}
        AND addresses[1].region = 'FL'
    """
    try:
        con.execute("INSTALL spatial; LOAD spatial;")
        df = con.execute(q).df()
    except Exception as ex:
        sys.exit(f"Overture query failed: {ex}\nCheck --release (list: https://docs.overturemaps.org/release-calendar/) and network access to S3.")
    rows = []
    for r in df.to_dict("records"):
        cat = (r["category"] or "").lower()
        if not any(w_ in cat for w_ in FOOD_WORDS):
            continue
        if miles(CENTER, (r["lat"], r["lon"])) > RADIUS_MI:
            continue
        rows.append(dict(name=r["name"], address=r["address"] or "", city=r["city"] or "", zip=str(r["zip"] or "")[:5],
                         cuisine=cat.replace("_", " "), website=r["website"] or "", phone=r["phone"] or "",
                         lat=r["lat"], lon=r["lon"], source="overture", overture_id=r["id"],
                         confidence=r["confidence"], out_of_scope=any(w_ in cat for w_ in OUT_OF_SCOPE)))
    save_json(Path(a.out) / "overture.json", rows)
    print(f"Overture: {len(rows)} food places inside {RADIUS_MI:.0f} miles")


# ---------------------------------------------------------------- 2. DBPR
def cmd_dbpr(a):
    import pandas as pd
    df = pd.read_csv(a.file, dtype=str, encoding="latin-1", on_bad_lines="skip").fillna("")
    cols = {c.lower().strip(): c for c in df.columns}

    def pick(*words):
        for k, v in cols.items():
            if all(w in k for w in words):
                return v
        return None
    c_name = pick("dba") or pick("business", "name") or pick("name")
    c_addr = pick("location", "address") or pick("address")
    c_city = pick("city")
    c_zip = pick("zip")
    c_cty = pick("county")
    c_type = pick("license", "type") or pick("type")
    if not (c_name and c_cty):
        sys.exit(f"Could not find name/county columns. Columns are: {list(df.columns)}")
    rows = []
    for r in df.to_dict("records"):
        if r[c_cty].strip().upper() not in COUNTIES:
            continue
        rows.append(dict(name=r[c_name].strip().title(), address=(r[c_addr] if c_addr else "").strip().title(),
                         city=(r[c_city] if c_city else "").strip().title(), zip=(r[c_zip] if c_zip else "")[:5],
                         cuisine="", website="", lat=None, lon=None, source="dbpr",
                         license_type=r[c_type] if c_type else ""))
    save_json(Path(a.out) / "dbpr.json", rows)
    print(f"DBPR: {len(rows)} licensed establishments in {len(COUNTIES)} counties (includes bars, caterers, cafeterias)")


# ---------------------------------------------------------------- 3. merge
CHAINS = ("mcdonald", "burger king", "wendy", "taco bell", "subway", "chick-fil-a", "chick fil a", "starbucks",
          "dunkin", "domino", "papa john", "pizza hut", "waffle house", "popeyes", "kfc", "arby", "sonic",
          "chipotle", "panera", "jersey mike", "firehouse", "publix", "wawa", "zaxby", "five guys", "wingstop",
          "applebee", "chili", "olive garden", "outback", "texas roadhouse", "longhorn", "ihop", "denny",
          "cracker barrel", "bojangles", "krystal", "moe's", "tijuana flats", "cava", "blaze", "newk", "mcalister")


def is_chain(name):
    n = (name or "").lower()
    return any(c in n for c in CHAINS)


def cmd_merge(a):
    from openpyxl import load_workbook
    out = Path(a.out)
    merged = []
    if a.seed and Path(a.seed).exists():
        ws = load_workbook(a.seed, data_only=True)["Restaurants"]
        for r in list(ws.iter_rows(values_only=True))[1:]:
            _id, name, addr, cuis, typ, web, wstat, plan, notes = (list(r) + [None] * 9)[:9]
            if name:
                merged.append(dict(name=name, address=addr or "", city="", zip=(re.findall(r"\b3\d{4}\b", addr or "") or [""])[0],
                                   cuisine=cuis or "", website=web or "", source="seed", chain=(typ == "Chain"),
                                   notes=notes or "", lat=None, lon=None, out_of_scope=False))
    added = {"overture": 0, "dbpr": 0}
    for src in ("overture", "dbpr"):
        for rec in load_json(out / f"{src}.json"):
            hit = next((m for m in merged if same_place(m, rec)), None)
            if hit:
                for k in ("website", "phone", "lat", "lon", "overture_id", "cuisine", "zip", "city"):
                    if rec.get(k) and not hit.get(k):
                        hit[k] = rec[k]
                hit["source"] = hit["source"] + "+" + src if src not in hit["source"] else hit["source"]
            else:
                rec["chain"] = is_chain(rec["name"])
                rec["notes"] = ""
                merged.append(rec)
                added[src] += 1
    save_json(out / "merged.json", merged)
    print(f"Merged: {len(merged)} places (added {added['overture']} from Overture, {added['dbpr']} from DBPR)")


# ---------------------------------------------------------------- 4. google
def cmd_google(a):
    import requests
    key = os.environ.get("GOOGLE_MAPS_API_KEY")
    if not key:
        sys.exit("Set GOOGLE_MAPS_API_KEY first.")
    out = Path(a.out)
    places = load_json(out / "merged.json")
    done = {p["name"] + "|" + p.get("address", ""): p for p in load_json(out / "google_done.json")}
    url = "https://places.googleapis.com/v1/places:searchText"
    hdr = {"X-Goog-Api-Key": key, "Content-Type": "application/json",
           "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.businessStatus"}
    s, n, w, e = bbox(CENTER, RADIUS_MI)
    for i, p in enumerate(places):
        k = p["name"] + "|" + p.get("address", "")
        if k in done:
            p.update({x: done[k].get(x) for x in ("place_id", "in_range", "business_status")})
            continue
        body = {"textQuery": f'{p["name"]} {p.get("address", "")} {p.get("city", "")} FL'.strip(), "maxResultCount": 1,
                "locationBias": {"rectangle": {"low": {"latitude": s, "longitude": w}, "high": {"latitude": n, "longitude": e}}}}
        try:
            r = requests.post(url, json=body, headers=hdr, timeout=20)
            r.raise_for_status()
            g = (r.json().get("places") or [None])[0]
        except Exception as ex:
            print(f"  {p['name']}: Google error {ex}")
            continue
        if g:
            gname = g.get("displayName", {}).get("text", "")
            ok = difflib.SequenceMatcher(None, norm(gname), norm(p["name"])).ratio() >= 0.7
            loc = g.get("location", {})
            d = miles(CENTER, (loc.get("latitude", 0), loc.get("longitude", 0))) if loc else None
            p["place_id"] = g["id"] if ok else ""
            p["in_range"] = bool(ok and d is not None and d <= RADIUS_MI)
            p["business_status"] = g.get("businessStatus", "") if ok else ""
            # lat/lon are used in memory for the distance check only and are not saved
        else:
            p["place_id"], p["in_range"], p["business_status"] = "", None, ""
        done[k] = {x: p.get(x) for x in ("place_id", "in_range", "business_status")}
        if i % 25 == 0:
            save_json(out / "google_done.json", [dict(v, name=k.split("|")[0], address=k.split("|")[1]) for k, v in done.items()])
        time.sleep(0.05)
    save_json(out / "google_done.json", [dict(v, name=k.split("|")[0], address=k.split("|")[1]) for k, v in done.items()])
    save_json(out / "merged.json", places)
    got = sum(1 for p in places if p.get("place_id"))
    print(f"Google: matched {got} of {len(places)} places; dropped later if in_range is False")


# ---------------------------------------------------------------- 5. export
def cmd_export(a):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment
    places = [p for p in load_json(Path(a.out) / "merged.json") if p.get("in_range") is not False]
    places.sort(key=lambda p: (p.get("chain", False), p["name"].lower()))
    wb = Workbook()
    ws = wb.active
    ws.title = "Restaurants"
    ws.append(["ID", "Name", "Address", "City", "ZIP", "Cuisine", "Chain or local", "Website", "Google place_id",
               "Status", "In deck scope", "Menu source plan", "Sources", "Notes"])
    for i, p in enumerate(places, 1):
        plan = ("Chain public menu list" if p.get("chain") else
                "Scrape own website (menu, hours)" if p.get("website") else "Find website; if none, Google data live")
        ws.append([f"R{i:04d}", p["name"], p.get("address", ""), p.get("city", ""), p.get("zip", ""), p.get("cuisine", ""),
                   "Chain" if p.get("chain") else "Local", p.get("website", ""), p.get("place_id", ""),
                   p.get("business_status", ""), "No" if p.get("out_of_scope") else "Yes", plan, p.get("source", ""),
                   p.get("notes", "")])
    for c in ws[1]:
        c.font = Font(name="Arial", bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1F3A5F")
    for col, wd in zip("ABCDEFGHIJKLMN", [8, 30, 34, 14, 8, 22, 12, 32, 30, 14, 10, 30, 18, 40]):
        ws.column_dimensions[col].width = wd
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = ws.dimensions
    f = Path(a.out) / "idc_restaurant_master.xlsx"
    wb.save(f)
    print(f"Wrote {f} with {len(places)} places")


# ---------------------------------------------------------------- 6. refresh (run every 3 months)
def cmd_refresh(a):
    """Re-check every saved place_id against Google's live status. Writes a review list; deletes nothing.
    The status is read live and reported, not stored in the master (Google allows only place_id to be kept)."""
    import requests
    key = os.environ.get("GOOGLE_MAPS_API_KEY")
    if not key:
        sys.exit("Set GOOGLE_MAPS_API_KEY first.")
    places = [p for p in load_json(Path(a.out) / "merged.json") if p.get("place_id")]
    hdr = {"X-Goog-Api-Key": key, "X-Goog-FieldMask": "id,displayName,businessStatus"}
    review = []
    for i, p in enumerate(places):
        try:
            r = requests.get(f"https://places.googleapis.com/v1/places/{p['place_id']}", headers=hdr, timeout=20)
            if r.status_code == 404:
                status = "NOT_FOUND"
            else:
                r.raise_for_status()
                status = r.json().get("businessStatus", "UNKNOWN")
        except Exception as ex:
            status = f"ERROR {ex}"
        if status != "OPERATIONAL":
            review.append(dict(name=p["name"], address=p.get("address", ""), place_id=p["place_id"], status=status))
        time.sleep(0.05)
    stamp = time.strftime("%Y-%m-%d")
    save_json(Path(a.out) / f"review_{stamp}.json", review)
    print(f"Checked {len(places)} places; {len(review)} need review (closed, not found or errors). See review_{stamp}.json")
    for x in review[:40]:
        print(f"  {x['status']:<22} {x['name']}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="idc_pull")
    sub = ap.add_subparsers(dest="cmd", required=True)
    o = sub.add_parser("overture"); o.add_argument("--release", required=True)
    d = sub.add_parser("dbpr"); d.add_argument("--file", required=True)
    m = sub.add_parser("merge"); m.add_argument("--seed")
    sub.add_parser("google")
    sub.add_parser("export")
    sub.add_parser("refresh")
    a = ap.parse_args()
    globals()["cmd_" + a.cmd](a)


if __name__ == "__main__":
    main()
