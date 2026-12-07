"""One-off check: how far the model's high/low water times are from the published tide tables.

For each venue it loads the 15-minute model sea level around the reference port, removes the weather
(surge) part using the model's de-tided sea level, and prints the high and low waters at every wet cell
nearby. It also prints the UKHO EasyTide predictions for the reference ports (when reachable), so the
two can be compared cell by cell. Output goes to the log; nothing is uploaded.

Env: CMEMS_USERNAME / CMEMS_PASSWORD, optional START (YYYY-MM-DD, default 2 days ago).
"""
import json, math, os, sys, urllib.request, datetime as dt
import numpy as np
import copernicusmarine as cm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SSH15 = 'cmems_mod_nws_phy-ssh_anfc_1.5km-2D_PT15M-i'
DETIDED = 'cmems_mod_nws_phy-ssh_anfc_1.5km-2D-detided_PT1H-i'
DLAT, DLON = 0.05, 0.08
STATIONS = {'brightlingsea': 'Brightlingsea', 'medway': 'Sheerness', 'solent': 'Portsmouth', 'weymouth': 'Portland',
            'poole': 'Poole', 'torbay': 'Torquay', 'plymouth': 'Plymouth', 'falmouth': 'Falmouth',
            'hayling': 'Chichester Harbour', 'chichester': 'Chichester Harbour', 'pwllheli': 'Pwllheli',
            'clyde': 'Millport', 'strangford': 'Strangford', 'burnham': 'Burnham-on-Crouch',
            'dublin': 'Dublin (North Wall)', 'belfast': 'Belfast', 'harwich': 'Harwich', 'thames': 'Southend', 'whitstable': 'Whitstable',
            'forth': 'Leith', 'menai': 'Menai Bridge', 'dee': 'Liverpool (Gladstone Dock)', 'exe': 'Exmouth', 'salcombe': 'Salcombe',
            'dart': 'Dartmouth', 'fowey': 'Fowey', 'milford': 'Milford Haven', 'swansea': 'Mumbles', 'oban': 'Oban', 'cork': 'Cobh'}


def log(*a):
    print(*a, flush=True)


def load(ds_id, lat, lon, t0, t1):
    u, p = os.environ['CMEMS_USERNAME'], os.environ['CMEMS_PASSWORD']
    ds = cm.open_dataset(dataset_id=ds_id, variables=['zos'], minimum_latitude=lat - DLAT, maximum_latitude=lat + DLAT,
                         minimum_longitude=lon - DLON, maximum_longitude=lon + DLON,
                         start_datetime=t0.strftime('%Y-%m-%dT%H:%M:%S'), end_datetime=t1.strftime('%Y-%m-%dT%H:%M:%S'),
                         username=u, password=p)
    return ds['zos'].load()


def extremes(s, t):
    """(kind, epoch seconds, height) with parabolic refinement; drops same-kind neighbours (double tides)."""
    out = []
    for i in range(1, len(s) - 1):
        a, b, c = s[i - 1], s[i], s[i + 1]
        if np.isnan([a, b, c]).any():
            continue
        if (b > a and b >= c) or (b < a and b <= c):
            den = a - 2 * b + c
            off = 0.5 * (a - c) / den if den else 0.0
            k = 'H' if b > a else 'L'
            x = (k, t[i] + off * (t[i + 1] - t[i]), b - 0.25 * (a - c) * off)
            if out and out[-1][0] == k:
                if (x[2] > out[-1][2]) == (k == 'H'):
                    out[-1] = x
                continue
            out.append(x)
    # drop shallow wiggles: an extreme less than 15 cm from both neighbours
    clean = []
    for i, x in enumerate(out):
        nb = [out[j][2] for j in (i - 1, i + 1) if 0 <= j < len(out)]
        if nb and all(abs(x[2] - h) < 0.15 for h in nb):
            continue
        clean.append(x)
    return clean


def fmt(ev, base):
    return ' '.join(f"{k}{int(round((t - base) / 60))}:{int(round(h * 100))}" for k, t, h in ev)


def gk(d, *names):
    """Case-insensitive key lookup (EasyTide's JSON has changed case before)."""
    low = {k.lower(): v for k, v in d.items()} if isinstance(d, dict) else {}
    for n in names:
        if n.lower() in low:
            return low[n.lower()]
    return None


def easytide():
    """{venue id: [(kind 'H'|'L', epoch s)]} from UKHO EasyTide's free 7-day predictions (times in UTC)."""
    out = {}
    try:
        req = lambda u: json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30))
        st = req('https://easytide.admiralty.co.uk/Home/GetStations')
        feats = gk(st, 'features') or st if isinstance(st, dict) else st
        props = lambda f: gk(f, 'properties') or f
        name_of = lambda f: str(gk(props(f), 'Name') or '')
        for vid, name in STATIONS.items():
            hits = [f for f in feats if name_of(f).lower() == name.lower()] or [f for f in feats if name.lower() in name_of(f).lower()]
            if not hits:
                log(f'ET {vid}: no station named {name}')
                continue
            f = hits[0]
            sid = gk(props(f), 'Id')
            d = req(f'https://easytide.admiralty.co.uk/Home/GetPredictionData?stationId={sid}')
            evs = gk(d, 'tidalEventList') or []
            if not evs:
                log(f'ET {vid}: unexpected reply {json.dumps(d)[:400]}')
                continue
            pairs = []
            for e in evs:
                k0, when = gk(e, 'EventType'), str(gk(e, 'DateTime') or '')
                if k0 is None or not when:
                    continue
                kind = str(k0)   # EasyTide sends 0 = high water, 1 = low water (or the words)
                t = dt.datetime.fromisoformat(when.replace('Z', '+00:00'))
                t = t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)
                pairs.append(('H' if kind.lower().startswith('high') or kind == '0' else 'L', t.timestamp()))
            out[vid] = pairs
            log(f"ET {vid} {sid} {name_of(f)} | " + ' '.join(f"{k}{dt.datetime.fromtimestamp(t, dt.timezone.utc):%m-%dT%H:%M}" for k, t in pairs))
    except Exception as ex:
        log('EasyTide not reachable:', str(ex)[:300])
    return out


def compare(vid, model, table):
    """Mean minutes model minus table for HW and LW, matching each table event to the nearest model one within 2 h."""
    res = {'H': [], 'L': []}
    for k, t in table:
        c = [(mt - t) / 60 for mk, mt, _ in model if mk == k and abs(mt - t) < 7200]
        if c:
            res[k].append(min(c, key=abs))
    txt = ' '.join(f"{k}W n{len(v)} mean {np.mean(v):+.0f} sd {np.std(v):.0f} min" for k, v in res.items() if v)
    log(f'CMP {vid} | model minus EasyTide: {txt or "no matches"}')


def main():
    if not os.environ.get('CMEMS_USERNAME'):
        sys.exit('no Copernicus login')
    now = dt.datetime.now(dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    t0 = dt.datetime.strptime(os.environ['START'], '%Y-%m-%d').replace(tzinfo=dt.timezone.utc) if os.environ.get('START') \
        else now - dt.timedelta(days=2)
    t1 = now + dt.timedelta(days=7)
    base = t0.timestamp()
    log(f'BASE {t0:%Y-%m-%dT%H:%MZ} (times below are minutes after this; heights cm vs model mean sea level)')
    et = easytide()
    cfg = json.load(open(os.path.join(ROOT, 'data', 'venues.json')))
    for v in cfg['venues']:
        if v.get('inland') or 'refPos' not in v:
            continue   # lakes and reservoirs have no tide
        lat, lon = v['refPos']
        try:
            z = load(SSH15, lat, lon, t0, t1)
        except Exception as ex:
            log(f"V {v['id']} 15-min load failed ({str(ex)[:200]}), trying from 14 days ago")
            t0b = now - dt.timedelta(days=14)
            z = load(SSH15, lat, lon, t0b, t1)
        try:
            d = load(DETIDED, lat, lon, t0, t1)
        except Exception as ex:
            log(f"V {v['id']} detided load failed: {str(ex)[:200]}")
            d = None
        tz = z['time'].values.astype('datetime64[s]').astype('int64').astype(float)
        log(f"V {v['id']} steps {len(tz)} from {dt.datetime.fromtimestamp(tz[0], dt.timezone.utc):%Y-%m-%dT%H:%M} "
            f"to {dt.datetime.fromtimestamp(tz[-1], dt.timezone.utc):%Y-%m-%dT%H:%M} ref {lat},{lon}")
        Z = z.values
        D = None
        if d is not None:
            td = d['time'].values.astype('datetime64[s]').astype('int64').astype(float)
            D = d.values
        lats, lons = z['latitude'].values, z['longitude'].values
        best = (1e9, [])
        for j, la in enumerate(lats):
            for i, lo in enumerate(lons):
                s = Z[:, j, i]
                if np.isnan(s).mean() > 0.5:
                    continue
                dist = math.hypot((la - lat) * 111.2, (lo - lon) * 111.2 * math.cos(math.radians(lat)))
                tide = s
                if D is not None and not np.isnan(D[:, j, i]).all():
                    tide = s - np.interp(tz, td, D[:, j, i])
                    log(f"T {v['id']} {la:.4f} {lon_fmt(lo)} {dist:.1f}km | {fmt(extremes(tide, tz), base)}")
                if dist < 1.2:
                    log(f"A {v['id']} {la:.4f} {lon_fmt(lo)} {dist:.1f}km | {fmt(extremes(s, tz), base)}")
                if dist < best[0]:
                    best = (dist, extremes(tide, tz))
        if et.get(v['id']):
            compare(v['id'], best[1], et[v['id']])


def lon_fmt(x):
    return f'{x:.4f}'


if __name__ == '__main__':
    main()
