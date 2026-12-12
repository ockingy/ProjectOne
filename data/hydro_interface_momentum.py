"""Closed-patch research experiments. Fixed sparse and adaptive shoreline paths."""
import numpy as np
from scipy.ndimage import label

from hydro_grouped_momentum import groups
from hydro_solver import DRY, G, flux, momentum_sources, state, step, velocities
from hydro_subcell_momentum import (DX, FOUR, N, cell_volume, coarse_fluxes,
                                    overlap_events, validate_bed)


class Interfaces:
    """Compact wet pixels plus precomputed contacts, including reflective ghosts."""

    def __init__(self, z, wet, block):
        ids, self.count = groups(wet, block)
        self.idx = ids[wet] - 1
        self.size = np.bincount(self.idx)
        self.z = z[wet]
        self.beds = np.bincount(self.idx, self.z)
        pixels = np.full(z.shape, -1, dtype=int)
        pixels[wet] = np.arange(len(self.z))
        self.faces = []
        self.slope = np.zeros((2, len(self.z)))
        ny, nx = z.shape
        for axis in (0, 1):
            # Work along columns, transposing the grid for northward flux.
            p, b, g = (pixels, z, ids) if not axis else (pixels.T, z.T, ids.T)
            rows, cols = p.shape
            pad = ((0, 0), (1, 1))
            pp = np.pad(p, pad, mode='edge')
            zz = np.pad(b, pad, mode='edge')
            gg = np.pad(g, pad, mode='constant', constant_values=-1)
            left, right = gg[:, :-1], gg[:, 1:]
            # Relative to the pixel's own physical flux, internal pressure
            # cancels. Advected depth changes by z_pixel - max(z_L,z_R).
            r, c = np.nonzero((left == right) & (left > 0))
            top = np.maximum(zz[r, c], zz[r, c+1])
            self.slope[axis, pp[r, c]] += zz[r, c] - top
            self.slope[axis, pp[r, c+1]] -= zz[r, c+1] - top

            r, c = np.nonzero((left != right) & ((left > 0) | (right > 0)))
            i, j = pp[r, c], pp[r, c+1]
            # -1 is a zero sentinel appended by advance().
            interior = (c > 0) & (c < cols)
            take_l = (i >= 0) & (c > 0)
            take_r = (j >= 0) & (c < cols)
            edge = interior & (c % N == 0)
            bins = (r[edge] // N)*(cols//N+1) + c[edge]//N
            self.faces.append((i, j, zz[r, c], zz[r, c+1], c == 0, c == cols,
                               take_l, take_r, interior & ((i < 0) | (j < 0)),
                               edge, bins, (rows//N, cols//N+1)))

    def total(self, q):
        return np.array([np.bincount(self.idx, v) for v in q])

    def project(self, a):
        h = ((a[0]+self.beds)/self.size)[self.idx] - self.z
        if not np.isfinite(a).all() or np.any(h <= DRY):
            raise ValueError("Changing wet topology unsupported")
        q = state(h, *(a[1:]/a[0])[:, self.idx])
        if np.max(abs(self.total(q)-a))*DX**2 > 1e-7:
            raise ValueError("Projection ledger failed")
        return q

    def advance(self, q, dt, manning):
        u, v = velocities(q)
        div = state(self.slope[0]*u + self.slope[1]*v, u, v)
        padded = np.column_stack((q, np.zeros(3)))
        transfers = []
        for axis, face in enumerate(self.faces):
            i, j, zi, zj, west, east, take_l, take_r, bank, edge, bins, shape = face
            a, b = padded[:, i], padded[:, j]
            normal = axis+1
            a[normal, west] *= -1
            b[normal, east] *= -1
            l, r = flux(a, b, zi, zj, axis)
            if np.any(l[0, bank] != 0):
                raise ValueError("Changing wet topology unsupported")
            transfers.append(np.bincount(bins, l[0, edge]*dt*DX,
                                         minlength=np.prod(shape)).reshape(shape))
            base = q*(u if axis == 0 else v)
            base[normal] += .5*G*q[0]**2
            # Each pixel occurs at most once per side per axis.
            il, jr = i[take_l], j[take_r]
            div[:, il] += l[:, take_l] - base[:, il]
            div[:, jr] -= r[:, take_r] - base[:, jr]
        new = q - dt/DX*div
        if np.any(new[0] <= DRY):
            raise ValueError("Changing wet topology unsupported")
        momentum_sources(new, new[0] > DRY, dt, manning)
        return new, transfers[0], transfers[1].T


def adaptive_project(q, z, block, clearance, relief):
    """Project only deep, fully wet, low-relief blocks. Others retain pixel state."""
    ny, nx = z.shape
    def tiles(a):
        return a.reshape(-1, ny//block, block, nx//block, block)

    bed = tiles(z)[0]
    fields = tiles(q)
    axes = (1, 3)
    deep = (fields[0].min(axis=axes) > clearance)
    deep &= np.ptp(bed, axis=axes) <= relief
    # High bed pixels must also stay deep after flattening the surface.
    stage = (fields[0]+bed).mean(axis=axes)
    deep &= stage - bed.max(axis=axes) > clearance
    if block == 1 or not deep.any():
        return q, 0
    out = q.copy()
    result = tiles(out).transpose(1, 3, 0, 2, 4)
    sums = fields.sum(axis=(2, 4)).transpose(1, 2, 0)[deep]
    h = stage[deep, None, None] - bed.transpose(0, 2, 1, 3)[deep]
    projected = h[:, None]*(sums/sums[:, :1])[:, :, None, None]
    if (not np.isfinite(projected).all() or np.any(h <= DRY)
            or np.max(abs(projected.sum(axis=(2, 3))-sums))*DX**2 > 1e-7):
        raise ValueError("Adaptive projection ledger failed")
    result[deep] = projected
    return out, int(deep.sum())


def experiment(bed, eta, duration, *, block=5, dynamic=False, manning=.025,
               output_interval=2.5, max_dt=.25, clearance=.15, relief=.25, shoreline=DRY):
    """Return diagnostics and final reconstructed state. Metres, seconds, m³."""
    z = validate_bed(bed)
    eta = np.broadcast_to(np.asarray(eta, float), z.shape)
    if (not isinstance(block, int) or block < 1 or N % block
            or not np.isfinite(eta).all() or not np.isfinite(
                [duration, output_interval, max_dt, manning, clearance, relief, shoreline]).all()
            or not 0 < duration <= 60 or output_interval <= 0 or max_dt <= 0
            or duration/output_interval > 1000 or manning < 0
            or not DRY <= shoreline <= clearance or relief < 0):
        raise ValueError("Invalid experiment")
    h = np.maximum(eta-z, 0.)
    initial = cell_volume(h)
    ny, nx = initial.shape
    e = np.zeros((ny, nx+1))
    n = np.zeros((ny+1, nx))
    wet = h > DRY
    q = state(h, np.zeros_like(h), np.zeros_like(h))
    report = {}
    if dynamic:
        wet = h > shoreline
        active = np.ones_like(wet)
        labels, _ = label(wet, structure=FOUR)
    else:
        if np.any((h > 0) & ~wet):
            raise ValueError("Initial thin films unsupported")
        plan = Interfaces(z, wet, block)
        q = plan.project(plan.total(q[:, wet]))
        report.update(regions=plan.count, interface_faces=sum(len(f[0]) for f in plan.faces))
    t = residual = 0.
    steps = merges = splits = gained = lost = projected = 0
    records = []
    for target in np.r_[np.arange(0., duration, output_interval), duration]:
        while t < target-1e-10:
            if steps >= 100000:
                raise ValueError("Step budget exceeded")
            u, v = velocities(q)
            signal = float(np.max(abs(u)+abs(v)+2*np.sqrt(G*q[0])))
            dt = min(max_dt, target-t, .4*DX/max(signal, 1e-8))
            if dynamic:
                f = {}
                q, boundary = step(q, z, active, dt, DX, manning, mass_fluxes=f)
                if abs(boundary) > 1e-8:
                    raise ValueError("Closed boundary failed")
                de, dn, _ = coarse_fluxes(f["east_m3"], f["north_m3"])
                q, count = adaptive_project(q, z, block, clearance, relief)
                projected += count
                now = q[0] > shoreline
                if not np.array_equal(now, wet):
                    current, _ = label(now, structure=FOUR)
                    events = overlap_events(labels, current)
                    merges += events["new_components_with_multiple_predecessors"]
                    splits += events["old_components_with_multiple_successors"]
                    gained += int((now & ~wet).sum())
                    lost += int((wet & ~now).sum())
                    wet, labels = now, current
            else:
                new, de, dn = plan.advance(q, dt, manning)
                q = plan.project(plan.total(new))
            e += de
            n += dn
            steps += 1
            t += dt
        if dynamic:
            h = q[0]
        else:
            h[wet] = q[0]
        net = e[:, :-1]-e[:, 1:]+n[:-1, :]-n[1:, :]
        residual = max(residual, float(abs(cell_volume(h)-initial-net).max()))
        if residual > max(1e-7, 1e-10*initial.sum()):
            raise ValueError("Cell ledger failed")
        records.append(dict(time_s=float(target), east_m3=e.tolist(), north_m3=n.tolist()))
    if not dynamic:
        full = np.zeros((3,)+z.shape)
        full[:, wet] = q
        q = full
    mass = float(cell_volume(h).sum()-initial.sum())
    if abs(mass) > max(1e-7, 1e-10*initial.sum()):
        raise ValueError("Closed volume failed")
    report.update(records=records, steps=steps, max_cell_residual_m3=residual,
                  mass_residual_m3=mass, merges=merges, splits=splits,
                  wetted=gained, dried=lost, projected_block_steps=projected)
    return report, q
