"""Pipeline settings. Read from the environment so runs can be tuned without code changes."""

import os

# Parts seen in fewer tests than this, for a make/model/engine/band, are hidden.
DEFAULT_MIN_SAMPLE_SIZE = 200
MILEAGE_BAND_SIZE = 10_000


def min_sample_size(env: dict[str, str] | None = None) -> int:
    env = os.environ if env is None else env
    raw = env.get("FORECAST_MIN_SAMPLE_SIZE", "").strip()
    return int(raw) if raw else DEFAULT_MIN_SAMPLE_SIZE
