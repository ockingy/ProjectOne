"""Daily tidal stream + high water files from the Copernicus Marine North West Shelf forecast.

For each venue in data/venues.json: surface current (east/north) on the model's ~1.5 km grid, hourly for
up to 7 days, plus high and low water times from the model's sea level. Writes out/stream/<id>/<date>.json
and out/stream/<id>/latest.json, uploads them to Cloudflare R2 when the R2 secrets are set, and writes a
check report (markdown) for comparing the model with your chart's tidal diamonds.

Env: COPERNICUSMARINE_SERVICE_USERNAME / COPERNICUSMARINE_SERVICE_PASSWORD (from CMEMS_* secrets),
     optional R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET (default sailhack-data),
     optional STREAM_DATASET / SSH_DATASET to pin the dataset ids (otherwise found from the product).
Licence: free incl. commercial use; credit "Generated using E.U. Copernicus Marine Service Information".
"""
import json, math, os, re, sys, traceback, datetime as dt
import numpy as np
try:
    import copernicusmarine as cm
except ImportError:   # tests import the pure helpers without the toolbox
    cm = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'out')
PRODUCT = 'NWSHELF_ANALYSISFORECAST_PHY_004_013'
CREDIT = 'Generated using E.U. Copernicus Marine Service Information'
HOURS = 168
PAD = 0.03   # degrees of margin around each venue box
SSH15 = 'cmems_mod_nws_phy-ssh_anfc_1.5km-2D_PT15M-i'   # 15-minute sea level: sharper high/low water times


def log(*a):
    print(*a, flush=True)


def candidate_datasets():
    """Every forecast dataset id of the product, sub-daily first."""
    try:
        cat = cm.describe(product_id=PRODUCT, disable_progress_bar=True)
    except TypeError:
        cat = cm.describe(product_id=PRODUCT)
    text = json.dumps(cat, default=lambda o: getattr(o, '__dict__', str(o)))
    ids = sorted(set(re.findall(r'cmems_mod_nws_[A-Za-z0-9_.\-]+', text)))
    log('datasets in product:', ', '.join(ids))
    ids = [i for i in ids if not re.search(r'_\d{6}$', i) and 'detided' not in i]   # drop version labels and de-tided sets
    rank = lambda i: (0 if ('-cur_' in i or '-ssh_' in i) else 1, 0 if '2D' in i else 1, 0 if 'PT1H' in i else 1)
    return [i for i in sorted(ids, key=rank) if ('PT15M' in i or 'PT1H' in i) and 'anfc' in i]


def open_vars(ds_id, variables, bbox, t0, t1):
    w, s, e, n = bbox
    kw = dict(dataset_id=ds_id, variables=variables, minimum_longitude=w - PAD, maximum_longitude=e + PAD,
              minimum_latitude=s - PAD, maximum_latitude=n + PAD,
              start_datetime=t0.strftime('%Y-%m-%dT%H:%M:%S'), end_datetime=t1.strftime('%Y-%m-%dT%H:%M:%S'),
              username=os.environ['COPERNICUSMARINE_SERVICE_USERNAME'], password=os.environ['COPERNICUSMARINE_SERVICE_PASSWORD'])
    try:
        ds = cm.open_dataset(**kw, minimum_depth=0, maximum_depth=1)
    except Exception:
        ds = cm.open_dataset(**kw)
    if ds is None:
        raise RuntimeError('no data returned (check the Copernicus login)')
    if 'depth' in ds.dims:
        ds = ds.isel(depth=0)
    return ds.load()


def find_dataset(env_name, variables, bbox, t0, t1, cands):
    tries = [os.environ[env_name]] if os.environ.get(env_name) else cands
    for ds_id in tries:
        try:
            ds = open_vars(ds_id, variables, bbox, t0, t0 + dt.timedelta(hours=2))
            if all(v in ds for v in variables):
                log(f'{"/".join(variables)} from {ds_id}')
                return ds_id
        except Exception as ex:
            log(f'  {ds_id}: no {"/".join(variables)} ({str(ex)[:300]})')
            if ds_id == tries[0]:
                log(traceback.format_exc()[-2500:])
    raise RuntimeError(f'No dataset in {PRODUCT} has {variables}; set {env_name}')


def hourly(da, t0):
    """Keep values on the hour from t0 (drops 15-minute steps)."""
    times = da['time'].values.astype('datetime64[s]').astype('int64')
    want = [int(t0.timestamp()) + 3600 * h for h in range(HOURS)]
    idx = {t: i for i, t in enumerate(times)}
    keep = [idx[t] for t in want if t in idx]
    return da.isel(time=keep), len(keep)


def extremes(series, times):
    """High and low waters from a sea-level series: local max/min refined with a parabola."""
    out, s = [], np.asarray(series, float)
    for i in range(1, len(s) - 1):
        a, b, c = s[i - 1], s[i], s[i + 1]
        if np.isnan([a, b, c]).any():
            continue
        if (b > a and b >= c) or (b < a and b <= c):
            den = a - 2 * b + c
            off = 0.5 * (a - c) / den if den else 0.0
            t = times[i] + off * (times[i + 1] - times[i])
            h = b - 0.25 * (a - c) * off
            out.append({'t': dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
                        'h': round(float(h), 2), 'k': 'HW' if b > a else 'LW'})
    return tidy(out)


def tidy(out, min_dh=0.10):
    """Drop shallow wiggles: a high and low water pair less than min_dh metres apart (e.g. the stand of a
    double low water), then keep only the bigger of two same-kind neighbours, so HW and LW alternate."""
    out = list(out)
    while True:
        out = merge_same(out)
        i = next((i for i in range(len(out) - 1) if abs(out[i]['h'] - out[i + 1]['h']) < min_dh), None)
        if i is None:
            return out
        del out[i:i + 2]


def merge_same(out):
    clean = []
    for x in out:
        if clean and clean[-1]['k'] == x['k']:
            if (x['h'] > clean[-1]['h']) == (x['k'] == 'HW'):
                clean[-1] = x
            continue
        clean.append(x)
    return clean


def iso(t):
    return dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')


def parse_iso(s):
    return dt.datetime.strptime(s, '%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc).timestamp()


def apply_fix(hw, fix):
    """Correct model high/low water times to the tide tables. All in UTC.

    hw: [{'t': ISO UTC, 'h', 'k': 'HW'|'LW'}] from the model. fix: {'hw': minutes, 'lw': minutes} (None = no change).
    Returns (corrected list, warp) where warp = [[model epoch s, table epoch s], ...] at each high and low water.
    The app maps clock time to model time through warp, so the stream is stretched between high and low water
    (a fixed shift can't be right at both when they need different corrections)."""
    if not fix:
        return hw, []
    out, warp = [], []
    for x in hw:
        m = parse_iso(x['t'])
        t = m + 60 * (fix.get('hw', 0) if x['k'] == 'HW' else fix.get('lw', 0))
        if warp and t <= warp[-1][1]:      # never let corrected times cross
            continue
        out.append({**x, 't': iso(t)})
        warp.append([int(m), int(t)])
    return out, warp


# Published tide predictions that replace the model's high/low water times (open licence only).
# Marine Institute (Ireland) tide prediction, CC BY 4.0: https://data.gov.ie/dataset/marine-institute-tide-prediction
IMI_ERDDAP = 'https://erddap.marine.ie/erddap/tabledap/IMI-TidePrediction.csv'
IMI_CREDIT = 'Tide times: Marine Institute (Ireland), CC BY 4.0'
IMI_STATIONS = {'dublin': 'Dublin_Port', 'cork': 'Ringaskiddy'}


def imi_url(station, t0, t1):
    from urllib.parse import quote
    q = (f'time,Water_Level&stationID="{station}"'
         f'&time>={t0:%Y-%m-%dT%H:%M:%SZ}&time<={t1:%Y-%m-%dT%H:%M:%SZ}')
    return IMI_ERDDAP + '?' + quote(q, safe='=&,')


def parse_imi_csv(text):
    """ERDDAP csv: a header row, a units row, then time,Water_Level rows. Returns (epoch s list, metres list)."""
    import csv, io
    rows = list(csv.reader(io.StringIO(text)))
    head = [h.strip() for h in rows[0]]
    it, ih = head.index('time'), head.index('Water_Level')
    ts, hs = [], []
    for r in rows[2:]:
        try:
            t = dt.datetime.strptime(r[it].strip(), '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=dt.timezone.utc).timestamp()
            h = float(r[ih])
        except (ValueError, IndexError):
            continue
        if math.isnan(h):
            continue
        ts.append(t)
        hs.append(h)
    return ts, hs


def imi_extremes(station, t0, t1):
    """High and low waters from the Marine Institute's published prediction for a station (heights above LAT)."""
    from urllib.request import urlopen
    with urlopen(imi_url(station, t0 - dt.timedelta(hours=7), t1 + dt.timedelta(hours=7)), timeout=60) as r:
        ts, hs = parse_imi_csv(r.read().decode('utf-8'))
    if len(ts) < 50:
        raise RuntimeError(f'only {len(ts)} prediction rows for {station}')
    return extremes(hs, ts)


def align_to_table(model, table, max_min=150):
    """Match each model high/low water to the nearest published one of the same kind (within max_min minutes)
    and take its time. Heights stay the model's (the app only compares them with each other).
    Returns (corrected list, warp, matched count). Unmatched model times are left out."""
    out, warp, n = [], [], 0
    tab = [(parse_iso(x['t']), x['k']) for x in table]
    for x in model:
        m = parse_iso(x['t'])
        best = min((t for t, k in tab if k == x['k']), key=lambda t: abs(t - m), default=None)
        if best is None or abs(best - m) > 60 * max_min:
            continue
        if warp and best <= warp[-1][1]:
            continue
        out.append({**x, 't': iso(best)})
        warp.append([int(m), int(best)])
        n += 1
    return out, warp, n


def nearest_wet(lats, lons, wet, lat, lon):
    best, bi = 1e9, None
    for j, la in enumerate(lats):
        for i, lo in enumerate(lons):
            if wet[j, i]:
                d = (la - lat) ** 2 + ((lo - lon) * math.cos(math.radians(lat))) ** 2
                if d < best:
                    best, bi = d, (j, i)
    return bi


def setrate(u, v):
    """cm/s east/north -> (set in degrees true, rate in knots)."""
    return (math.degrees(math.atan2(u, v)) + 360) % 360, math.hypot(u, v) / 51.4444


def reference_distance_m(a, b):
    """Great-circle distance for two [latitude, longitude] positions."""
    la, lo, lb, ln = map(math.radians, (*a, *b))
    h = math.sin((lb-la)/2)**2 + math.cos(la)*math.cos(lb)*math.sin((ln-lo)/2)**2
    return round(6371000 * 2 * math.asin(math.sqrt(min(1., max(0., h)))))


def reference_info(venue, cell, ssh_source, table_station=None, borrowed=None):
    """Describe the actual height origin separately from the current field.
    A distance is a diagnostic, not proof of hydraulic connectivity.
    """
    local = {'name': venue.get('localRef', venue['ref']), 'requestedPos': venue['refPos'],
             'modelCell': cell, 'distanceM': reference_distance_m(venue['refPos'], cell),
             'dataset': ssh_source, 'heightReference': 'model_geoid'}
    if borrowed is not None:
        src = borrowed.get('tideReference')
        actual = dict(src['height']) if src else {'name': borrowed['ref'],
                 'modelCell': borrowed['refCell'], 'heightReference': 'model_geoid'}
        mode = 'borrowed_port_no_warp'
    else:
        actual = dict(local)
        mode = 'fixed_offset_unvalidated' if venue.get('fix') else 'native_model_time'
        if table_station:
            actual['publishedTimingStation'] = table_station
            mode = 'published_timing_station_unverified'
    return {'schema': 1, 'localHeightModel': local, 'height': actual,
            'phaseMode': mode, 'utc': True, 'streamWarpValidated': False,
            'borrowedFrom': venue.get('hwFrom') if borrowed is not None else None}


def model_time(warp, clock_s):
    """Mirror app stModelT for check reports; input/output UTC epoch seconds."""
    if not warp:
        return clock_s
    if clock_s <= warp[0][1]:
        return clock_s - (warp[0][1]-warp[0][0])
    for (a, t), (b, u) in zip(warp, warp[1:]):
        if clock_s <= u:
            return a + (clock_s-t)*(b-a)/(u-t)
    a, t = warp[-1]
    return clock_s - (t-a)


def build(venue, uv_id, ssh_id, t0, report):
    bbox = venue['bbox']
    t1 = t0 + dt.timedelta(hours=HOURS)
    uv = open_vars(uv_id, ['uo', 'vo'], bbox, t0, t1)
    ssh = uv if ssh_id == uv_id else open_vars(ssh_id, ['zos'], bbox, t0, t1)
    uo, nh = hourly(uv['uo'], t0)
    vo, _ = hourly(uv['vo'], t0)
    lats = uo['latitude'].values
    lons = uo['longitude'].values
    U = uo.values  # [hour, lat, lon] m/s
    V = vo.values
    wet = ~np.isnan(U[0])
    # quality: fewer than 3 wet neighbours = the model can barely see this water
    q = np.zeros_like(wet, dtype=int)
    for j in range(len(lats)):
        for i in range(len(lons)):
            if wet[j, i]:
                nb = wet[max(0, j - 1):j + 2, max(0, i - 1):i + 2].sum() - 1
                q[j, i] = 1 if nb >= 3 else 0
    w, s, e, n = bbox
    pts, uu, vv, qq, cells = [], [], [], [], []
    for j, la in enumerate(lats):
        for i, lo in enumerate(lons):
            if wet[j, i] and s - PAD <= la <= n + PAD and w - PAD <= lo <= e + PAD:
                pts.append([round(float(la), 4), round(float(lo), 4)])
                qq.append(int(q[j, i]))
                cells.append((j, i))
    for h in range(nh):
        for j, i in cells:
            a, b = U[h, j, i], V[h, j, i]
            uu.append(0 if np.isnan(a) else int(round(a * 100)))
            vv.append(0 if np.isnan(b) else int(round(b * 100)))
    # high water at the reference port (nearest wet model cell) from the full-resolution sea level
    z = ssh['zos']
    zl, zo = z['latitude'].values, z['longitude'].values
    zwet = ~np.isnan(z.isel(time=0).values)
    rj, ri = nearest_wet(zl, zo, zwet, *venue['refPos'])
    zt = z['time'].values.astype('datetime64[s]').astype('int64').astype(float)
    hw = extremes(z.values[:, rj, ri], zt)
    ssh_source = ssh_id
    try:   # 15-minute sea level at the same cell, when available, for sharper times
        lat, lon = float(zl[rj]), float(zo[ri])
        z15 = open_vars(SSH15, ['zos'], [lon - 0.01, lat - 0.01, lon + 0.01, lat + 0.01], t0, t1)['zos']
        series = z15.sel(latitude=lat, longitude=lon, method='nearest')
        if abs(float(series.latitude)-lat)>1e-5 or abs(float(series.longitude)-lon)>1e-5:
            raise ValueError('15-minute SSH returned a different reference cell')
        a = series.values
        if np.isnan(a).mean() < 0.2:
            hw = extremes(a, z15['time'].values.astype('datetime64[s]').astype('int64').astype(float))
            ssh_source = SSH15
    except Exception as ex:
        log('  15-minute sea level not used:', str(ex)[:200])
    hw_model = hw
    hw, warp = apply_fix(hw, venue.get('fix'))
    table_src = None
    station = IMI_STATIONS.get(venue['id'])
    if station:   # published open-licence predictions beat a fixed offset; keep the offset if they fail
        try:
            pub = imi_extremes(station, t0, t1)
            a_hw, a_warp, n = align_to_table(hw_model, pub)
            if n >= max(4, len(hw_model) * 3 // 4):
                hw, warp, table_src = a_hw, a_warp, f'Marine Institute prediction, {station.replace("_", " ")}'
                log(f'  tide times from {table_src}: {n} of {len(hw_model)} matched')
            else:
                log(f'  Marine Institute {station}: only {n} of {len(hw_model)} matched, kept the fixed offset')
        except Exception as ex:
            log(f'  Marine Institute {station} not used:', str(ex)[:200])
    if venue.get('hwFromDoc'):
        hw, hw_model, warp = venue['hwFromDoc']['hw'], venue['hwFromDoc']['hwModel'], []
    doc = {'id': venue['id'], 't0': t0.strftime('%Y-%m-%dT%H:%MZ'), 'step': 3600, 'hours': nh,
           'pts': pts, 'q': qq, 'u': uu, 'v': vv, 'hw': hw, 'hwModel': hw_model, 'warp': warp,
           'fix': venue.get('fix'), 'hwFrom': venue.get('hwFrom'), 'ref': venue['ref'],
           'refCell': [round(float(zl[rj]), 4), round(float(zo[ri]), 4)],
           'credit': CREDIT + (' · ' + IMI_CREDIT if table_src else ''), 'model': PRODUCT, 'datasets': [uv_id, ssh_id]}
    doc['tideReference'] = reference_info(venue, doc['refCell'], ssh_source,
                                          station if table_src else None, venue.get('hwFromDoc'))
    doc['tideReference']['currentDataset'] = uv_id
    doc['tideReference']['currentVariables'] = ['uo', 'vo']
    if table_src:
        doc['tideTable'] = table_src
        doc['fix'] = None
    write_report(report, venue, doc, lats, lons, U, V, wet, cells)
    return doc


def write_report(rep, venue, doc, lats, lons, U, V, wet, cells):
    n, low = len(doc['pts']), doc['q'].count(0)
    rep.append(f"\n## {venue['name']}\n")
    ref = doc['tideReference']
    local, height = ref['localHeightModel'], ref['height']
    rep.append(f"{n} model points ({low} low quality). Local SSH proxy for {local['name']}: "
               f"{local['modelCell']} ({local['distanceM']} m from requested coordinates), dataset {local['dataset']}.")
    rep.append(f"Actual height reference: {height['name']} at {height['modelCell']}; "
               f"timing mode: {ref['phaseMode']}. Stream phase correction is not independently validated.")
    if doc.get('tideTable'):
        rep.append(f"Times taken from the {doc['tideTable']} (CC BY 4.0); the stream is stretched to match.\n")
    if doc.get('fix'):
        rep.append(f"Configured timing offsets (not independent current validation): HW {doc['fix'].get('hw', 0):+d} min, LW {doc['fix'].get('lw', 0):+d} min.\n")
    if ref['borrowedFrom']:
        rep.append(f"High water is taken from {height['name']}; local currents are not warped to this borrowed port.\n")
    elif doc.get('hwFrom'):
        rep.append('Requested borrowed port unavailable; local SSH proxy used.\n')
    rep.append('| Tide | Time (UTC) | Model time | Height above model geoid (m; not chart datum) |\n|---|---|---|---|')
    raw = doc.get('hwModel') or []
    same = len(raw) == len(doc['hw'])
    for i, x in enumerate(doc['hw'][:6]):
        rep.append(f"| {x['k']} | {x['t'].replace('T', ' ')} | {raw[i]['t'][11:16] if same else ''} | {x['h']:+.2f} m |")
    hws = [x for x in doc['hw'] if x['k'] == 'HW']
    if not hws:
        return
    t0 = dt.datetime.strptime(doc['t0'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc)
    hw = dt.datetime.strptime(hws[0]['t'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc)
    checks = venue.get('checks') or []
    w, s, e, nn = venue['bbox']
    if not checks:
        cj, ci = nearest_wet(lats, lons, wet, (s + nn) / 2, (w + e) / 2)
        checks = [{'name': 'Middle of the venue box', 'lat': float(lats[cj]), 'lon': float(lons[ci])}]
    for c in checks:
        cj, ci = nearest_wet(lats, lons, wet, c['lat'], c['lon'])
        rep.append(f"\n**{c['name']}** (model cell {lats[cj]:.4f}, {lons[ci]:.4f}), hours from HW {venue['ref']} {hw:%a %H:%M} UTC. "
                   'Compare with the tidal diamond table on your chart (set in degrees true, rate in knots).\n')
        rep.append('| HW | Set | Rate |\n|---|---|---|')
        for k in range(-6, 7):
            clock = hw.timestamp() + k * 3600
            h = round((model_time(doc['warp'], clock) - t0.timestamp()) / 3600)
            if 0 <= h < U.shape[0] and not np.isnan(U[h, cj, ci]):
                st, rt = setrate(U[h, cj, ci] * 100, V[h, cj, ci] * 100)
                rep.append(f"| {k:+d} | {st:03.0f}° | {rt:.1f} |")


def preview(doc):
    """The strongest hour of the first day: a single snapshot the free venue preview shows as a Pro teaser."""
    n, best, bh = len(doc['pts']), -1, 0
    for h in range(min(24, doc['hours'])):
        sp = sum(math.hypot(doc['u'][h * n + i], doc['v'][h * n + i]) for i in range(n))
        if sp > best:
            best, bh = sp, h
    t0 = parse_iso(doc['t0'])
    return {'id': doc['id'], 't': iso(t0 + 3600 * bh), 'pts': doc['pts'], 'q': doc['q'],
            'u': doc['u'][bh * n:(bh + 1) * n], 'v': doc['v'][bh * n:(bh + 1) * n], 'credit': CREDIT}


def upload(files):
    need = ('R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_ENDPOINT')
    if not all(os.environ.get(k) for k in need):
        log('R2 secrets not set: skipping upload (files are in the workflow artifact)')
        return
    import boto3
    s3 = boto3.client('s3', endpoint_url=os.environ['R2_ENDPOINT'], aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],
                      aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'], region_name='auto')
    bucket = os.environ.get('R2_BUCKET') or 'sailhack-data'
    for key, path in files:
        s3.upload_file(path, bucket, key, ExtraArgs={'ContentType': 'application/json', 'CacheControl': 'public, max-age=3600'})
        log('uploaded', key)
    cutoff = (dt.date.today() - dt.timedelta(days=8)).isoformat()
    old = s3.list_objects_v2(Bucket=bucket, Prefix='stream/').get('Contents', [])
    for o in old:
        m = re.search(r'/(\d{4}-\d{2}-\d{2})\.json$', o['Key'])
        if m and m.group(1) < cutoff:
            s3.delete_object(Bucket=bucket, Key=o['Key'])
            log('deleted', o['Key'])


def main():
    for a, b in (('CMEMS_USERNAME', 'COPERNICUSMARINE_SERVICE_USERNAME'), ('CMEMS_PASSWORD', 'COPERNICUSMARINE_SERVICE_PASSWORD')):
        if os.environ.get(a) and not os.environ.get(b):
            os.environ[b] = os.environ[a]
    if not os.environ.get('COPERNICUSMARINE_SERVICE_USERNAME'):
        sys.exit('Missing the CMEMS_USERNAME and CMEMS_PASSWORD secrets (see the build plan, account A).')
    cfg = json.load(open(os.path.join(ROOT, 'data', 'venues.json')))
    t0 = dt.datetime.now(dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    date = t0.date().isoformat()
    cands = candidate_datasets()
    first = cfg['venues'][0]['bbox']
    uv_id = find_dataset('STREAM_DATASET', ['uo', 'vo'], first, t0, t0, cands)
    ssh_id = find_dataset('SSH_DATASET', ['zos'], first, t0, t0, [uv_id] + cands)
    report = [f'# Tide model check, {date}\n', f'Model: Copernicus Marine {PRODUCT}. Stream datasets: `{uv_id}`, sea level: `{ssh_id}`.']
    files, index, failed, done = [], [], [], {}
    for v in cfg['venues']:
        if v.get('inland') or not v.get('ref'):
            continue   # lakes: map only, no tide
        log('venue', v['id'])
        try:
            src = done.get(v.get('hwFrom'))
            if src:   # time this venue's stream from another port's high water (warp only applies to its own times)
                v = {**v, 'localRef': v['ref'], 'ref': src['ref'], 'hwFromDoc': src}
            doc = build(v, uv_id, ssh_id, t0, report)
            done[v['id']] = doc
        except Exception as ex:
            log('  FAILED', ex)
            failed.append(v['id'])
            report.append(f"\n## {v['name']}\n\nFailed: {ex}")
            continue
        d = os.path.join(OUT, 'stream', v['id'])
        os.makedirs(d, exist_ok=True)
        text = json.dumps(doc, separators=(',', ':'))
        for name in (date + '.json', 'latest.json'):
            path = os.path.join(d, name)
            open(path, 'w').write(text)
            files.append((f"stream/{v['id']}/{name}", path))
        path = os.path.join(d, 'preview.json')      # free teaser: one hour of stream, for the venue preview
        json.dump(preview(doc), open(path, 'w'), separators=(',', ':'))
        files.append((f"stream/{v['id']}/preview.json", path))
        index.append({'id': v['id'], 'date': date, 'hours': doc['hours'], 'pts': len(doc['pts']), 'kb': len(text) // 1024 + 1})
        log(f"  {len(doc['pts'])} points, {doc['hours']} hours, {len(doc['hw'])} HW/LW, {len(text) // 1024} KB")
    ipath = os.path.join(OUT, 'stream', 'index.json')
    os.makedirs(os.path.dirname(ipath), exist_ok=True)
    json.dump({'date': date, 'venues': index, 'credit': CREDIT}, open(ipath, 'w'), separators=(',', ':'))
    files.append(('stream/index.json', ipath))
    open(os.path.join(OUT, 'report.md'), 'w').write('\n'.join(report) + '\n')
    upload(files)
    if failed:
        sys.exit('Failed venues: ' + ', '.join(failed))


if __name__ == '__main__':
    main()
