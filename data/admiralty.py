"""Daily ADMIRALTY UK Tidal API (Foundation tier) files for tide AUTO. Off until the ADMIRALTY_KEY secret is set.

For each tidal venue in data/venues.json: high and low water at the nearest tidal height station, and the tidal stream
(set and rate over time) at the Admiralty stream stations (chart diamonds) inside the venue box. Writes
out/adm/<venue>/latest.json only (no dated copies: replaced data is deleted, Terms 10.1(j)), uploads it to the R2
bucket under adm/, and deletes adm/ files for venues that did not refresh today. The Worker serves adm/* only to Pro
licence holders (Terms 8.4) and the app deletes its copy 24 hours after download (Terms 5.7).

Terms: ADMIRALTY API Terms of Use v1.0 plus the Foundation Module. Every screen showing this data must carry
"Contains ADMIRALTY® data: © Crown copyright and database right" (clause 2.3). Not for navigation (5.2(b)).

Fair use: Foundation allows 20,000 calls a month. One run = 2 station lists + (1 events + up to MAX_DIA streams) per
venue, about 30 x 9 + 2 = 272 calls, so about 8,200 a month at one run a day.

The endpoint paths below are the documented Discovery-tier layout with the Foundation base; override any of them with
repository variables (ADM_BASE, ADM_HEIGHT_STATIONS, ADM_EVENTS, ADM_STREAM_STATIONS, ADM_STREAM) once the Module and
Technical Overview are in hand. The run summary prints the field names and types of the first record of each response
(never the values: the repository is public, so a summary is publishing) so the field mapping can be checked.
"""
import json, math, os, re, sys, datetime as dt
from urllib.request import Request, urlopen

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'out', 'adm')
CREDIT = 'Contains ADMIRALTY® tidal data: © Crown Copyright and database right.'   # the app shows it on two lines
NOTICE = 'Not for navigation'
KEEP_HOURS = 24          # phones delete their copy this long after download (Terms 5.7)
DAYS = 2                 # today and tomorrow: all a phone may keep
MAX_DIA = 8              # stream stations per venue (keeps the run inside the Foundation fair-use limit)
PAD = 0.03

BASE = os.environ.get('ADM_BASE') or 'https://admiraltyapi.azure-api.net/uktidalapi-foundation/api/V2'
P_HSTN = os.environ.get('ADM_HEIGHT_STATIONS') or '/Stations'
P_EVENTS = os.environ.get('ADM_EVENTS') or '/Stations/{id}/TidalEvents?duration={days}'
P_SSTN = os.environ.get('ADM_STREAM_STATIONS') or '/TidalStreams/Stations'
P_STREAM = os.environ.get('ADM_STREAM') or '/TidalStreams/{id}/TidalStreamRates?duration={days}'


def log(*a):
    print(*a, flush=True)


def get(path, key):
    req = Request(BASE + path, headers={'Ocp-Apim-Subscription-Key': key, 'Accept': 'application/json'})
    with urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode('utf-8'))


# ---------- tolerant field mapping (pure: tested in tests/test_admiralty.py) ----------

def _pick(d, *names):
    """First value whose key matches one of names, case-insensitively, at the top level or under 'properties'."""
    if not isinstance(d, dict):
        return None
    pools = [d] + ([d['properties']] if isinstance(d.get('properties'), dict) else [])
    for pool in pools:
        low = {k.lower(): v for k, v in pool.items()}
        for n in names:
            if n.lower() in low and low[n.lower()] is not None:
                return low[n.lower()]
    return None


def _items(resp):
    """A list of records from a GeoJSON FeatureCollection, a bare list, or {'value'|'items'|'data': [...]}."""
    if isinstance(resp, list):
        return resp
    if isinstance(resp, dict):
        for k in ('features', 'value', 'items', 'data', 'stations', 'events'):
            if isinstance(resp.get(k), list):
                return resp[k]
    return []


def stations(resp):
    """[{id, name, lat, lon}] from a stations response."""
    out = []
    for f in _items(resp):
        lat = _pick(f, 'latitude', 'lat')
        lon = _pick(f, 'longitude', 'lon', 'lng')
        g = f.get('geometry') if isinstance(f, dict) else None
        if (lat is None or lon is None) and isinstance(g, dict) and isinstance(g.get('coordinates'), list):
            lon, lat = g['coordinates'][:2]
        sid = _pick(f, 'id', 'stationid', 'station_id')
        if sid is None or lat is None or lon is None:
            continue
        out.append({'id': str(sid), 'name': _pick(f, 'name', 'stationname') or str(sid), 'lat': float(lat), 'lon': float(lon)})
    return out


def _iso(s):
    """Admiralty times are UTC (GMT), sometimes without a zone. Returns epoch seconds."""
    s = str(s).strip().replace(' ', 'T')
    s = re.sub(r'\.\d+', '', s)
    if s.endswith('Z'):
        s = s[:-1]
    s = re.sub(r'[+-]00:?00$', '', s)
    return dt.datetime.strptime(s[:19] if len(s) >= 19 else s[:16], '%Y-%m-%dT%H:%M:%S' if len(s) >= 19 else '%Y-%m-%dT%H:%M').replace(tzinfo=dt.timezone.utc).timestamp()


def iso(t):
    return dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')


def events(resp):
    """[{k: 'HW'|'LW', t: ISO UTC, h: metres above chart datum}] from a tidal events response."""
    out = []
    for e in _items(resp):
        kind = str(_pick(e, 'eventtype', 'type', 'event') or '').lower()
        k = 'HW' if 'high' in kind or kind == 'hw' else 'LW' if 'low' in kind or kind == 'lw' else None
        when = _pick(e, 'datetime', 'time', 'date')
        if not k or not when:
            continue
        try:
            t = _iso(when)
        except ValueError:
            continue
        h = _pick(e, 'height', 'value')
        out.append({'k': k, 't': iso(t), 'h': None if h is None else round(float(h), 2)})
    out.sort(key=lambda x: x['t'])
    return out


def stream_series(resp):
    """{'t': [epoch s], 'd': [set °T], 'r': [rate kn]} from a stream rates response, sorted by time."""
    rows = []
    for e in _items(resp):
        when = _pick(e, 'datetime', 'time', 'date')
        d = _pick(e, 'direction', 'set', 'dir', 'bearing')
        r = _pick(e, 'rate', 'speed', 'knots', 'velocity')
        if when is None or d is None or r is None:
            continue
        try:
            rows.append((int(_iso(when)), round(float(d)) % 360, round(float(r), 2)))
        except ValueError:
            continue
    rows.sort()
    return {'t': [x[0] for x in rows], 'd': [x[1] for x in rows], 'r': [x[2] for x in rows]}


def dist_km(a, b):
    return math.hypot((b[1] - a[1]) * math.cos(math.radians(a[0])) * 111.195, (b[0] - a[0]) * 111.195)


def nearest(sts, lat, lon):
    return min(sts, key=lambda s: dist_km((lat, lon), (s['lat'], s['lon'])), default=None)


def height_station(venue, stations):
    """Require an explicit station identity; geographic proximity alone is not enough.
    The 5 km limit is a conservative review gate, not a hydraulic validation.
    An explicit ID is allowed only when configured after reviewing the station.
    """
    def norm(s):
        return re.sub(r'[^a-z0-9]+', '', str(s).lower())
    sid = venue.get('admHeightStationId')
    ref = venue.get('ref')
    matches = [s for s in stations if (s['id'] == str(sid) if sid is not None
               else bool(ref) and norm(s['name']) == norm(ref))]
    if len(matches) != 1:
        raise ValueError('height station identity missing or ambiguous; review station mapping')
    st = matches[0]
    if dist_km(venue['refPos'], (st['lat'], st['lon'])) > 5:
        raise ValueError('height station more than 5 km from requested reference; review mapping')
    # A borrowed port's clock cannot be used to retime a different local stream.
    if venue.get('hwFrom'):
        raise ValueError('borrowed reference requires separate reviewed phase mapping')
    return st


def in_box(sts, bbox, pad=PAD, limit=MAX_DIA):
    """Stream stations inside the venue box, nearest the middle first, at most limit."""
    w, s, e, n = bbox
    mid = ((s + n) / 2, (w + e) / 2)
    hits = [x for x in sts if s - pad <= x['lat'] <= n + pad and w - pad <= x['lon'] <= e + pad]
    return sorted(hits, key=lambda x: dist_km(mid, (x['lat'], x['lon'])))[:limit]


# ---------- run ----------

def shape(x):
    """Field names and types only, never the values: ADMIRALTY data must not reach the public run summary or logs."""
    if isinstance(x, dict):
        return {k: shape(v) for k, v in x.items()}
    if isinstance(x, list):
        return [shape(x[0])] if x else []
    return type(x).__name__


def sample(rep, label, resp):
    first = (_items(resp)[:1] or [resp])[0]
    rep.append(f'**{label}** fields: `{json.dumps(shape(first))[:600]}`\n')


def main():
    key = os.environ.get('ADMIRALTY_KEY')
    if not key:
        log('No ADMIRALTY_KEY secret: nothing to do.')
        return
    cfg = json.load(open(os.path.join(ROOT, 'data', 'venues.json')))
    now = dt.datetime.now(dt.timezone.utc).replace(second=0, microsecond=0)
    rep = [f'# ADMIRALTY tide files, {now:%Y-%m-%d %H:%MZ}\n', f'Base `{BASE}`. {CREDIT}\n']
    calls = 0
    hraw = get(P_HSTN, key); calls += 1
    hst = stations(hraw)
    sample(rep, 'Height stations', hraw)
    try:
        sraw = get(P_SSTN, key); calls += 1
        sst = stations(sraw)
        sample(rep, 'Stream stations', sraw)
    except Exception as ex:
        sst = []
        rep.append(f'Stream stations not available at `{P_SSTN}`: {str(ex)[:200]}\n')
    log(f'{len(hst)} height stations, {len(sst)} stream stations')
    files, failed, shown = [], [], set()
    for v in cfg['venues']:
        if v.get('inland') or not v.get('refPos'):
            continue
        try:
            st = height_station(v, hst)
            eraw = get(P_EVENTS.format(id=st['id'], days=DAYS), key); calls += 1
            if 'events' not in shown:
                sample(rep, 'Tidal events', eraw); shown.add('events')
            hw = events(eraw)
            dias = []
            for s in in_box(sst, v['bbox']):
                try:
                    raw = get(P_STREAM.format(id=s['id'], days=DAYS), key); calls += 1
                    if 'stream' not in shown:
                        sample(rep, 'Stream rates', raw); shown.add('stream')
                    ser = stream_series(raw)
                    if len(ser['t']) >= 2:
                        dias.append({'n': s['name'], 'lat': s['lat'], 'lon': s['lon'], **ser})
                except Exception as ex:
                    log(f'  stream {s["id"]} failed: {str(ex)[:150]}')
            doc = {'id': v['id'], 'fetched': iso(now.timestamp()), 'keepHours': KEEP_HOURS, 'credit': CREDIT,
                   'notice': NOTICE, 'station': st, 'hw': hw, 'dias': dias}
            d = os.path.join(OUT, v['id'])
            os.makedirs(d, exist_ok=True)
            path = os.path.join(d, 'latest.json')
            json.dump(doc, open(path, 'w'), separators=(',', ':'), ensure_ascii=False)
            files.append((f"adm/{v['id']}/latest.json", path))
            rep.append(f"- {v['name']}: HW/LW at {st['name']} ({len(hw)} events), {len(dias)} stream stations")
        except Exception as ex:
            failed.append(v['id'])
            rep.append(f"- {v['name']}: failed, {str(ex)[:200]}")
    rep.append(f'\n{calls} API calls this run (Foundation limit 20,000 a month).')
    os.makedirs(OUT, exist_ok=True)
    open(os.path.join(OUT, 'report.md'), 'w').write('\n'.join(rep) + '\n')
    upload(files)
    if failed and len(failed) == len([v for v in cfg['venues'] if not v.get('inland')]):
        sys.exit('Every venue failed: check the key and the endpoint paths in the report.')


def upload(files):
    need = ('R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_ENDPOINT')
    if not all(os.environ.get(k) for k in need):
        log('R2 secrets not set: skipping upload')
        return
    import boto3
    s3 = boto3.client('s3', endpoint_url=os.environ['R2_ENDPOINT'], aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],
                      aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'], region_name='auto')
    bucket = os.environ.get('R2_BUCKET') or 'sailhack-data'
    fresh = {k for k, _ in files}
    for key, path in files:
        s3.upload_file(path, bucket, key, ExtraArgs={'ContentType': 'application/json', 'CacheControl': 'private, max-age=3600'})
        log('uploaded', key)
    for o in s3.list_objects_v2(Bucket=bucket, Prefix='adm/').get('Contents', []):
        if o['Key'] not in fresh:      # a venue that failed today: don't keep yesterday's data
            s3.delete_object(Bucket=bucket, Key=o['Key'])
            log('deleted', o['Key'])


if __name__ == '__main__':
    main()
