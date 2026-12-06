"""One-off check: how far the model's high/low water times are from the published tide tables.

For each venue it loads the 15-minute model sea level around the reference port, removes the weather
(surge) part using the model's de-tided sea level, and prints the high and low waters at every wet cell
nearby. It also prints the UKHO EasyTide predictions for the reference ports (when reachable), so the
two can be compared cell by cell. Output goes to the log; nothing is uploaded.

Env: CMEMS_USERNAME / CMEMS_PASSWORD, optional START (YYYY-MM-DD, default 35 days ago).
"""
import json, math, os, sys, urllib.request, datetime as dt
import numpy as np
import copernicusmarine as cm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SSH15 = 'cmems_mod_nws_phy-ssh_anfc_1.5km-2D_PT15M-i'
DETIDED = 'cmems_mod_nws_phy-ssh_anfc_1.5km-2D-detided_PT1H-i'
DLAT, DLON = 0.05, 0.08
STATIONS = {'brightlingsea': 'Brightlingsea', 'medway': 'Sheerness', 'solent': 'Portsmouth',
            'weymouth': 'Weymouth', 'poole': 'Poole'}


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


def easytide():
    try:
        req = lambda u: json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30))
        st = req('https://easytide.admiralty.co.uk/Home/GetStations')
        feats = st.get('features', st) if isinstance(st, dict) else st
        for vid, name in STATIONS.items():
            hits = [f for f in feats if f.get('properties', {}).get('Name', '').lower() == name.lower()]
            if not hits:
                hits = [f for f in feats if name.lower() in f.get('properties', {}).get('Name', '').lower()]
            for f in hits[:2]:
                sid = f['properties'].get('Id')
                d = req(f'https://easytide.admiralty.co.uk/Home/GetPredictionData?stationId={sid}')
                ev = ' '.join(f"{e['EventType'][0]}{e['DateTime'][:16]}:{e.get('Height')}" for e in d.get('tidalEventList', []))
                log(f"ET {vid} {sid} {f['properties'].get('Name')} | {ev}")
    except Exception as ex:
        log('EasyTide not reachable:', str(ex)[:300])


def main():
    if not os.environ.get('CMEMS_USERNAME'):
        sys.exit('no Copernicus login')
    now = dt.datetime.now(dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    t0 = dt.datetime.strptime(os.environ['START'], '%Y-%m-%d').replace(tzinfo=dt.timezone.utc) if os.environ.get('START') \
        else now - dt.timedelta(days=35)
    t1 = now + dt.timedelta(days=7)
    base = t0.timestamp()
    log(f'BASE {t0:%Y-%m-%dT%H:%MZ} (times below are minutes after this; heights cm vs model mean sea level)')
    easytide()
    cfg = json.load(open(os.path.join(ROOT, 'data', 'venues.json')))
    for v in cfg['venues']:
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


def lon_fmt(x):
    return f'{x:.4f}'


if __name__ == '__main__':
    main()
