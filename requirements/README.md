# Python packages for the GitHub Actions workflows

Each `.txt` is a full lock (every package, exact version and hash), installed with `pip install --require-hashes`,
so a workflow holding the R2 or Copernicus secrets only ever runs code that was checked in here.

To change one, edit its `.in` and regenerate:

    uv pip compile stream.in --python-version 3.12 --python-platform x86_64-manylinux_2_28 --generate-hashes --no-header -o stream.txt

Dependabot also proposes updates weekly.
