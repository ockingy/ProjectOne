import pytest

from forecast.config import DEFAULT_MIN_SAMPLE_SIZE, min_sample_size


@pytest.mark.parametrize(
    "env, expected",
    [
        ({}, DEFAULT_MIN_SAMPLE_SIZE),
        ({"FORECAST_MIN_SAMPLE_SIZE": ""}, DEFAULT_MIN_SAMPLE_SIZE),
        ({"FORECAST_MIN_SAMPLE_SIZE": "50"}, 50),
    ],
)
def test_min_sample_size(env, expected):
    assert min_sample_size(env) == expected
