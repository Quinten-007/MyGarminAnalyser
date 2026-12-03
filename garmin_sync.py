"""
Garmin sync: haalt je data op via de Personal API en voegt ze toe aan garmin_data.js

Gebruik (PowerShell, in deze map):
  $env:GARMIN_API_KEY = "jouw-key"
  python garmin_sync.py            # eerste keer: laatste 120 dagen + alle hardloopactiviteiten
  python garmin_sync.py --days 365 # meer dagdata ophalen (eerste keer)

Elke run vult de bestaande data aan, dus je historie groeit. Er worden geen
namen, locaties of GPS-gegevens bewaard.
"""
import json, os, re, shutil, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import date, timedelta
from pathlib import Path

BASE = "https://personal.connectapi.garmin.com"
OUT = Path("garmin_data.js")        # wat het dashboard leest
STORE = Path("garmin_data.json")    # wat dit script leest en bijwerkt


def load_env():
    """Leest KEY=waarde regels uit .env (naast dit script) in de omgeving."""
    p = Path(__file__).with_name(".env")
    if not p.exists():
        return
    for line in p.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            k = k.replace("export ", "").strip()
            os.environ.setdefault(k, v.strip().strip('"').strip("'"))


def get_token(key):
    req = urllib.request.Request(
        BASE + "/personalapitoken-service/personal-api/personal-api-key/token",
        method="POST", headers={"Authorization": f"ApiKey {key}"})
    body = urllib.request.urlopen(req, timeout=30).read().decode()
    try:
        d = json.loads(body)
        return d.get("access_token") or d.get("accessToken") or d["token"]
    except (json.JSONDecodeError, KeyError, AttributeError):
        return body.strip()


GAVE_UP = False


def api(token, path, params=None):
    """GET met automatische wachttijd bij 'te veel verzoeken' (429)."""
    global GAVE_UP
    url = BASE + path + ("?" + urllib.parse.urlencode(params) if params else "")
    for attempt in range(5):
        req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
        try:
            return json.loads(urllib.request.urlopen(req, timeout=60).read().decode() or "null")
        except urllib.error.HTTPError as e:
            if e.code == 429:
                wait = int(e.headers.get("Retry-After") or 0) or min(20 * 2 ** attempt, 180)
                print(f"  Garmin vraagt om te wachten, {wait}s...")
                time.sleep(wait)
                continue
            print(f"  (overgeslagen {path.split('/')[-1]}: HTTP {e.code})")
            return None
        except Exception as e:
            print(f"  (overgeslagen {path.split('/')[-1]}: {e})")
            return None
    GAVE_UP = True
    print("  Te vaak geblokkeerd. Voortgang wordt bewaard, draai het script straks opnieuw.")
    return None


def save(data):
    txt = json.dumps(data)
    STORE.write_text(txt, encoding="utf-8")
    OUT.write_text("window.GARMIN = " + txt + ";", encoding="utf-8")


def parse_loose(text):
    """Leest JSON, ook als een editor (zoals Prettier) het bestand herformatteerd heeft."""
    text = text[text.index("{"):].rstrip().rstrip(";")
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        text = re.sub(r'([{,]\s*)([A-Za-z0-9_]+)\s*:', r'\1"\2":', text)  # sleutels zonder aanhalingstekens
        text = re.sub(r',(\s*[}\]])', r'\1', text)                        # losse komma's
        return json.loads(text)


def load():
    for f in (STORE, OUT):
        if f.exists():
            try:
                d = parse_loose(f.read_text(encoding="utf-8"))
                for k in ("activities", "days", "vo2"):
                    d.setdefault(k, {})
                return d
            except Exception as e:
                shutil.copy(f, str(f) + ".bak")
                print(f"  {f.name} was onleesbaar ({e}). Kopie bewaard als {f.name}.bak")
    return {"activities": {}, "days": {}, "vo2": {}}


def chunks(start, end, n=28):
    while start <= end:
        yield start, min(start + timedelta(days=n - 1), end)
        start += timedelta(days=n)


def main():
    load_env()
    key = os.environ.get("GARMIN_API_KEY")
    if not key:
        sys.exit('Geen key gevonden. Zet in .env een regel: GARMIN_API_KEY=jouw-key')
    days = int(sys.argv[sys.argv.index("--days") + 1]) if "--days" in sys.argv else 120
    token = get_token(key)
    data = load()
    first_run = not data["activities"]
    today = date.today()

    # 1. Hardloopactiviteiten (met paginering)
    print("Activiteiten ophalen...")
    start = 0
    while True:
        items = api(token, "/activitylist-service/activities/search/activities",
                    {"start": start, "limit": 50}) or []
        new = 0
        for a in items:
            if "running" not in (a.get("activityType") or {}).get("typeKey", ""):
                continue
            aid = str(a["activityId"])
            if aid not in data["activities"]:
                new += 1
            data["activities"][aid] = {
                "date": a["startTimeLocal"][:10],
                "km": round((a.get("distance") or 0) / 1000, 2),
                "dur": round(a.get("duration") or 0),
                "hr": a.get("averageHR"), "maxhr": a.get("maxHR"),
                "load": round(a["activityTrainingLoad"]) if a.get("activityTrainingLoad") else None,
                "te": a.get("aerobicTrainingEffect"),
                "f5k": a.get("fastestSplit_5000"), "f1609": a.get("fastestSplit_1609"),
                "cad": a.get("averageRunningCadenceInStepsPerMinute"),
            }
        if len(items) < 50 or (new == 0 and not first_run):
            break
        start += 50
        time.sleep(1)
    print(f"  {len(data['activities'])} hardloopactiviteiten in totaal")

    # 2. Dagdata per blok van 28 dagen (rusthartslag, stress, Body Battery, stappen)
    d0 = today - timedelta(days=days)
    print(f"Dagdata ophalen vanaf {d0}...")
    for x, y in chunks(d0, today):
        r = api(token, "/usersummary-service/v2/dailysummaries", {"startDate": x, "endDate": y}) or {}
        for it in (r.get("data") if isinstance(r, dict) else r) or []:
            row = data["days"].setdefault(it["calendarDate"], {})
            hr, st, bb = it.get("heartRate") or {}, it.get("stress") or {}, it.get("bodyBattery") or {}
            st_steps = ((it.get("movement") or {}).get("steps") or {}).get("value")
            for k, v in (("rhr", hr.get("restingValue")), ("stress", st.get("avgLevel")),
                         ("bbHigh", bb.get("maxValue")), ("bbLow", bb.get("minValue")), ("steps", st_steps)):
                if v is not None:
                    row[k] = v
        time.sleep(1)

    # 3. Slaap per dag, alleen voor dagen waarop je horloge data had en die nog ontbreken
    data.setdefault("sleepDone", [])
    todo = [k for k in sorted(data["days"]) if k >= d0.isoformat()
            and "rhr" in data["days"][k] and k not in data.setdefault("sleepDone", [])
            or k >= (today - timedelta(days=3)).isoformat() and k in data["days"]]
    print(f"Slaap ophalen voor {len(todo)} dagen (dit duurt even)...")
    for i, iso in enumerate(todo, 1):
        if GAVE_UP:
            break
        sl = api(token, "/sleep-service/sleep/dailySleep", {"date": iso}) or {}
        if sl.get("sleepTimeSeconds"):
            row = data["days"][iso]
            row["sleepH"] = round(sl["sleepTimeSeconds"] / 3600, 2)
            row["sleepScore"] = ((sl.get("sleepScores") or {}).get("overall") or {}).get("value")
        if not GAVE_UP and iso not in data["sleepDone"]:
            data["sleepDone"].append(iso)
        if i % 10 == 0:
            save(data)
            print(f"  {i}/{len(todo)}")
        time.sleep(2)
    for k in [k for k, v in data["days"].items() if not v]:
        del data["days"][k]

    # 4. HRV en VO2max (per blok van 28 dagen)
    print("HRV en VO2max ophalen...")
    for a, b in chunks(d0, today):
        if GAVE_UP:
            break
        h = api(token, f"/hrv-service/hrv/daily/{a}/{b}") or {}
        for x in h.get("hrvSummaries", []):
            if x.get("lastNightAvg") is not None:
                data["days"].setdefault(x["calendarDate"], {})["hrv"] = x["lastNightAvg"]
        v = api(token, f"/metrics-service/metrics/maxmet/daily/{a}/{b}") or []
        for x in v:
            g = x.get("generic") or {}
            if g.get("vo2MaxValue"):
                data["vo2"][g["calendarDate"]] = g["vo2MaxValue"]
        time.sleep(1)

    data["updated"] = today.isoformat()
    save(data)
    print("Klaar." if not GAVE_UP else "Deels klaar.", "Open garmin_dashboard.html (data t/m", today.isoformat() + ").")


if __name__ == "__main__":
    main()