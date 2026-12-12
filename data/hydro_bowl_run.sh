#!/bin/bash
# Copy only historical inputs. Never reuse an output directory.
set -eu
src=${1:?historical Test_ParaBowl_v511}
out=${2:?new directory}
case ${3:?lake or halfdt} in
 lake) dt=3; steps=200; spool=2; ic=0 ;;
 halfdt) dt=1.5; steps=3520; spool=20; ic=1 ;;
 *) exit 2 ;;
esac
mkdir "$out"
mkdir "$out/outputs"
cp "$src"/{bctides.in,vgrid.in,hgrid.gr3,drag.gr3,station.bp} "$out/"
if [ "$ic" = 1 ]; then cp "$src/elev.ic" "$out/"; fi
days=$(awk -v n="$steps" -v dt="$dt" 'BEGIN{printf "%.14f",n*dt/86400}')
sed -E "s/^  rnday = .*/  rnday = $days/
s/^  dt = .*/  dt = $dt/
s/^  nspool = .*/  nspool = $spool/
s/^  ihfskip = .*/  ihfskip = $steps/
s/^  ic_elev = .*/  ic_elev = $ic/" "$src/param.nml" > "$out/param.nml"
cd "$out"
export OMP_NUM_THREADS=1
/usr/bin/time -v -o resources.txt mpirun -np 4 ~/schism/build/bin/pschism_OLDIO_TVD-VL > run.log 2>&1
test ! -s outputs/fatal.error
grep 'Run completed successfully' outputs/mirror.out
du -sb outputs
