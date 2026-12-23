"""STEP files (AP214, mm) for the standard parts library.

    node tools/export_parts.ts parts.json
    pip install cadquery
    python tools/parts_step.py parts.json out/

Every solid is checked before it is written: valid B-rep, closed, positive volume.
"""
import json
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cadquery as cq

TONES = {"steel": (0.6, 0.65, 0.68), "dark": (0.29, 0.33, 0.35), "thread": (0.5, 0.55, 0.57), "seal": (0.17, 0.48, 0.36), "body": (0.31, 0.45, 0.52), "accent": (0.71, 0.33, 0.18)}


def rev(pts):
    return cq.Workplane("XZ").polyline([tuple(p) for p in pts]).close().revolve(360, (0, 0), (0, 1))


def hexagon(s, z0, z1):
    # Corners at 30°, flats perpendicular to x, as in the mesh.
    pts = [(s / math.sqrt(3) * math.cos(math.radians(30 + 60 * i)), s / math.sqrt(3) * math.sin(math.radians(30 + 60 * i))) for i in range(6)]
    return cq.Workplane("XY", origin=(0, 0, z0)).polyline(pts).close().extrude(z1 - z0)


def loft(rings):
    solid = None
    for (r0, z0, x0), (r1, z1, x1) in zip(rings, rings[1:]):
        s = cq.Solid.makeLoft([cq.Wire.makeCircle(r, cq.Vector(x, 0, z), cq.Vector(0, 0, 1)) for r, z, x in ((r0, z0, x0), (r1, z1, x1))], True)
        solid = s if solid is None else solid.fuse(s)
    return cq.Workplane(obj=solid)


def local(p):
    t = p["type"]
    if t == "rev":
        w = rev(p["pts"])
        if "drill" in p:
            d = p["drill"]
            zs = [z for _, z in p["pts"]]
            for k in range(d["n"]):
                a = (k + 0.5) * 2 * math.pi / d["n"]
                tool = cq.Workplane("XY", origin=(d["pcd"] / 2 * math.cos(a), d["pcd"] / 2 * math.sin(a), min(zs) - 1)).circle(d["d"] / 2).extrude(max(zs) - min(zs) + 2)
                w = w.cut(tool)
        return w
    if t == "loft":
        return loft(p["outer"]).cut(loft(p["inner"]))
    if t == "hex":
        s, z0, z1 = p["s"], p["z0"], p["z1"]
        w = hexagon(s, z0, z1)
        rim, far = 0.475 * s, 0.7 * s
        drop = (far - rim) * math.tan(math.radians(30))
        lo = [(0, z0), (rim, z0), (far, z0 + drop)] if "z0" in p["chamfer"] else [(0, z0), (far, z0)]
        hi = [(far, z1 - drop), (rim, z1), (0, z1)] if "z1" in p["chamfer"] else [(far, z1), (0, z1)]
        w = w.intersect(rev(lo + hi))
        if p["bore"]:
            w = w.cut(cq.Workplane("XY", origin=(0, 0, z0 - 1)).circle(p["bore"] / 2).extrude(z1 - z0 + 2))
        return w
    if t == "cap":
        w = cq.Workplane("XY", origin=(0, 0, p["z0"])).circle(p["d"] / 2).extrude(p["z1"] - p["z0"])
        return w.cut(hexagon(p["s"], p["z1"] - p["t"], p["z1"] + 1))
    if t == "torus":
        return cq.Workplane(obj=cq.Solid.makeTorus(p["R"], p["r"]))
    if t == "box":
        a, b = p["min"], p["max"]
        return cq.Workplane("XY").box(*[b[i] - a[i] for i in range(3)], centered=False).translate(tuple(a))
    raise ValueError(t)


def placed(p):
    f = p["frame"]
    return local(p).val().moved(cq.Location(cq.Plane(origin=tuple(f["at"]), xDir=tuple(f["x"]), normal=tuple(f["z"]))))


def write(job):
    part, out = job
    try:
        shapes = [(p["tone"], placed(p)) for p in part["prims"]]
        for _, s in shapes:
            if not s.isValid() or s.Volume() <= 0:
                return part["id"], "invalid solid", None
        volume = None
        if part["family"] == "joint":
            asm = cq.Assembly(name=part["id"])
            for i, (tone, s) in enumerate(shapes):
                asm.add(s, name=f"p{i}", color=cq.Color(*TONES[tone]))
            result = asm.toCompound()
        else:
            # One part is one body: bolt head, shank and thread zone, or valve body and operator, are merged.
            result = shapes[0][1]
            for _, s in shapes[1:]:
                result = result.fuse(s)
            # Joining leftover face seams is cosmetic and can break curved unions. It also changes its input, hence the copy;
            # the untouched body is used when the tidied one is not valid.
            tidy = result.copy().clean() if len(shapes) > 1 else result
            result = tidy if tidy.isValid() else result
            if len(result.Solids()) != 1 or not result.isValid():
                return part["id"], f"{len(result.Solids())} solids after merging", None
            volume = result.Volume()
        d = Path(out) / part["folder"]
        d.mkdir(parents=True, exist_ok=True)
        path = d / f'{part["id"]}.step'
        if part["family"] == "joint":
            asm.export(str(path))
        else:
            cq.exporters.export(cq.Workplane(obj=result), str(path))
        b = result.BoundingBox()
        return part["id"], None, {"file": str(path), "size": [b.xlen, b.ylen, b.zlen], "volume": volume}
    except Exception as e:  # reported with the part that caused it
        return part["id"], repr(e), None


if __name__ == "__main__":
    data = json.loads(Path(sys.argv[1]).read_text())
    for p in data["parts"]:
        p["folder"] = data["names"][p["family"]].replace(" ", "_")
    failed, report = [], {}
    with ProcessPoolExecutor(3) as pool:
        for pid, error, info in pool.map(write, [(p, sys.argv[2]) for p in data["parts"]], chunksize=4):
            if error:
                failed.append((pid, error))
            else:
                report[pid] = info
    (Path(sys.argv[2]) / "report.json").write_text(json.dumps(report))
    print(f"{len(report)} STEP files, {len(failed)} failed")
    for f in failed[:20]:
        print(" ", *f)
    sys.exit(bool(failed))
