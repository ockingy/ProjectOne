"""One-off: look up each place in data/places_todo.json with OSM Nominatim (UK, Ireland, Isle of Man, Channel Islands),
1 request a second, and write data/places_geocoded.json for review."""
import json, os, time, requests
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'sailhack-venue-builder (github.com/ockingy/ProjectOne)'}
out = {}
for q in json.load(open(os.path.join(ROOT, 'data', 'places_todo.json')))['places']:
    try:
        r = requests.get('https://nominatim.openstreetmap.org/search', params={'q': q, 'format': 'jsonv2', 'limit': 1, 'countrycodes': 'gb,ie,im,je,gg'}, headers=UA, timeout=30)
        x = r.json()[0]; out[q] = [round(float(x['lat']), 4), round(float(x['lon']), 4), x['display_name'][:80]]
    except Exception as ex:
        out[q] = None
    print(q, out[q], flush=True)
    time.sleep(1.2)
json.dump(out, open(os.path.join(ROOT, 'data', 'places_geocoded.json'), 'w'), indent=0)
