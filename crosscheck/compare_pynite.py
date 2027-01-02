"""Solves the same structures with PyNite and lists every mismatch.

    python crosscheck/compare_pynite.py cases.jsonl
"""
import contextlib
import io
import json
import math
import sys
import warnings

import numpy as np
from Pynite import FEModel3D

warnings.filterwarnings("ignore")
LIMIT = 1e-6  # of the largest value of the same kind on the structure


def model_of(sections):
    m = FEModel3D()
    for name, (E, A, I) in sections.items():
        m.add_material(name, E * 1e6, E * 4e5, 0.3, 0.0)
        # Only the in-plane values matter: movement out of the plane is held.
        m.add_section(name, A, 1e-4, I, 1e-4)
    return m


def node(m, name, x, y, right=False, up=False, turn=False):
    m.add_node(name, x, y, 0)
    m.def_support(name, right, up, True, True, True, turn)


def solve(m):
    """None if PyNite finds the structure unstable."""
    with contextlib.redirect_stdout(io.StringIO()) as said:
        try:
            m.analyze_linear(check_stability=True)
        except Exception as error:
            return None, f"{type(error).__name__}: {error}"
    text = said.getvalue()
    if "nstable" in text or "ingular" in text:
        return None, text.strip().splitlines()[0]
    moves = [n.DX["Combo 1"] for n in m.nodes.values()] + [n.DY["Combo 1"] for n in m.nodes.values()]
    if not all(math.isfinite(v) for v in moves):
        return None, "movements are not finite"
    return moves, ""


def is_singular(m):
    """Whether PyNite's own stiffness matrix lets something move freely.

    PyNite can return numbers from a singular matrix without saying so, so the
    matrix is judged by its smallest eigenvalue, scaled to a unit diagonal.
    """
    K = m.Ke("Combo 1", check_stability=False, sparse=False)
    free = []
    for i, n in enumerate(m.nodes.values()):
        held = (n.support_DX, n.support_DY, n.support_DZ, n.support_RX, n.support_RY, n.support_RZ)
        free += [6 * i + k for k in range(6) if not held[k]]
    K = np.asarray(K)[np.ix_(free, free)]
    d = np.sqrt(np.abs(np.diag(K)))
    # PyNite takes hinges out numerically, which leaves rounding noise where
    # the stiffness is really zero.
    if d.min() < 1e-6 * d.max():
        return True
    return np.linalg.eigvalsh(K / np.outer(d, d))[0] < 1e-12


class Check:
    """Pairs of values by kind, judged against the largest of their kind."""

    def __init__(self):
        self.pairs = {}

    def add(self, kind, app, other, where):
        self.pairs.setdefault(kind, []).append((app, other, where))

    def worst(self):
        out = {}
        for kind, pairs in self.pairs.items():
            size = max(max(abs(a), abs(b)) for a, b, _ in pairs)
            # Where every value is zero there is only rounding to compare. Forces are in
            # kN and come from larger ones, so their rounding is larger than a movement's.
            if size < (1e-12 if kind in ("movement", "turn") else 1e-9):
                out[kind] = (0.0, "")
                continue
            out[kind] = max((abs(a - b) / size, f"{where}: app {a:.9g}, other {b:.9g}") for a, b, where in pairs)
        return out


HELD = {"pin": (True, True, False), "roller": (False, True, False), "fixed": (True, True, True)}


def beam(case):
    p = case["project"]
    L = p["length"]
    m = model_of({"s": (p["E"], 1.0, p["I"])})
    supports = {s["x"]: s["type"] for s in p["supports"]}
    xs = sorted({0.0, L, *supports})
    for i, x in enumerate(xs):
        kind = HELD[supports[x]] if x in supports else (False, False, False)
        node(m, f"N{i}", x, 0, *kind)
    for i in range(len(xs) - 1):
        m.add_member(f"M{i}", f"N{i}", f"N{i + 1}", "s", "s")

    def span(x):
        return min(max(i for i, a in enumerate(xs) if a <= x), len(xs) - 2)

    for load in p["loads"]:
        if load["type"] == "point":
            i = span(load["x"])
            m.add_member_pt_load(f"M{i}", "FY", -load["P"], load["x"] - xs[i])
        elif load["type"] == "moment":
            i = span(load["x"])
            m.add_member_pt_load(f"M{i}", "MZ", load["M"], load["x"] - xs[i])
        else:
            for i in range(len(xs) - 1):
                a, b = max(load["start"], xs[i]), min(load["end"], xs[i + 1])
                if b > a:
                    m.add_member_dist_load(f"M{i}", "FY", -load["w"], -load["w"], a - xs[i], b - xs[i])
    moves, why = solve(m)
    if moves is None:
        return True, why
    if "problem" in case:
        return False, m
    c = Check()
    for r in case["reactions"]:
        n = m.nodes[f"N{xs.index(min(xs, key=lambda x: abs(x - r['x'])))}"]
        c.add("reaction", r["up"], n.RxnFY["Combo 1"], f"support at {r['x']}")
        c.add("reaction moment", r["moment"], n.RxnMZ["Combo 1"], f"support at {r['x']}")
    for s in case["stations"]:
        i = span(s["x"])
        member, x = m.members[f"M{i}"], s["x"] - xs[i]
        c.add("shear", s["V"], member.shear("Fy", x), f"x = {s['x']:.4f}")
        c.add("moment", s["M"], SAG * member.moment("Mz", x), f"x = {s['x']:.4f}")
        c.add("movement", s["y"], member.deflection("dy", x), f"x = {s['x']:.4f}")
    return c, ""


# PyNite's member moment is positive when it hogs; its axial force when it pushes.
SAG = -1
PULL = -1


def plane(case, joints, bars, loads, sections):
    """A truss or frame. Bars run the way the app reads them."""
    m = model_of(sections)
    ends = {}
    for a, b, _, ra, rb in bars:
        ends.setdefault(a, []).append(ra)
        ends.setdefault(b, []).append(rb)
    for j in joints:
        right, up, turn = HELD[j["support"]] if j["support"] else (False, False, False)
        # With every end released nothing turns the node, so PyNite needs it held.
        node(m, j["name"], j["x"], j["y"], right, up, turn or all(ends.get(j["name"], [True])))
    for k, (a, b, section, ra, rb) in enumerate(bars):
        m.add_member(f"M{k}", a, b, section, section)
        if ra or rb:
            m.def_releases(f"M{k}", Rzi=ra, Rzj=rb)
    index = {frozenset(bar[:2]): k for k, bar in enumerate(bars)}
    place = {j["name"]: (j["x"], j["y"]) for j in joints}
    for load in loads:
        if load["type"] == "joint":
            m.add_node_load(load["joint"], "FX", load["right"])
            m.add_node_load(load["joint"], "FY", -load["down"])
            m.add_node_load(load["joint"], "MZ", load.get("moment", 0))
            continue
        k = index[frozenset((load["from"], load["to"]))]
        if load["type"] == "uniform":
            m.add_member_dist_load(f"M{k}", "FX", load["right"], load["right"])
            m.add_member_dist_load(f"M{k}", "FY", -load["down"], -load["down"])
            continue
        # Distances are from the load's own `from`, which may be the far end here.
        length = math.dist(place[load["from"]], place[load["to"]])
        along = (lambda d: d) if bars[k][0] == load["from"] else (lambda d: length - d)
        if load["type"] == "part":
            x1, x2 = sorted((along(load["start"]), along(load["end"])))
            m.add_member_dist_load(f"M{k}", "FX", load["right"], load["right"], x1, x2)
            m.add_member_dist_load(f"M{k}", "FY", -load["down"], -load["down"], x1, x2)
        elif load["type"] == "moment":
            m.add_member_pt_load(f"M{k}", "MZ", load["moment"], along(load["at"]))
        else:
            m.add_member_pt_load(f"M{k}", "FX", load["right"], along(load["at"]))
            m.add_member_pt_load(f"M{k}", "FY", -load["down"], along(load["at"]))
    return m


def read_way(place, a, b):
    """Left to right, or bottom to top."""
    (ax, ay), (bx, by) = place[a], place[b]
    return (by < ay) if abs(bx - ax) < 1e-9 else (bx < ax)


def compare_joints(c, m, case, joints):
    for j, d in zip(joints, case["displacements"]):
        n = m.nodes[j["name"]]
        c.add("movement", d["right"], n.DX["Combo 1"], f"joint {j['name']} right")
        c.add("movement", d["up"], n.DY["Combo 1"], f"joint {j['name']} up")
        if d.get("turn") is not None:
            c.add("turn", d["turn"], n.RZ["Combo 1"], f"joint {j['name']}")
    for r in case["reactions"]:
        n = m.nodes[r["joint"]]
        c.add("reaction", r["up"], n.RxnFY["Combo 1"], f"support {r['joint']} up")
        if r["type"] != "roller":
            c.add("reaction", r["right"], n.RxnFX["Combo 1"], f"support {r['joint']} right")
        if r["type"] == "fixed":
            c.add("reaction moment", r["moment"], n.RxnMZ["Combo 1"], f"support {r['joint']}")


def truss(case):
    p = case["project"]
    joints = p["joints"]
    bars = [(b["from"], b["to"], "s", True, True) for b in p["members"]]
    loads = [{"type": "joint", "joint": j["name"], "right": j["right"], "down": j["down"]} for j in joints]
    m = plane(case, joints, bars, loads, {"s": (p["E"], p["A"] * 1e-6, 1e-5)})
    moves, why = solve(m)
    if moves is None:
        return True, why
    if "problem" in case:
        return False, m
    c = Check()
    compare_joints(c, m, case, joints)
    for k, force in enumerate(case["forces"]):
        c.add("axial", force, PULL * m.members[f"M{k}"].axial(0.0), f"member {bars[k][0]}{bars[k][1]}")
    return c, ""


def frame(case):
    p = case["project"]
    joints = p["joints"]
    place = {j["name"]: (j["x"], j["y"]) for j in joints}
    bars = []
    for b in p["members"]:
        bar = (b["from"], b["to"], b["group"], b["releaseFrom"], b["releaseTo"])
        if read_way(place, b["from"], b["to"]):
            bar = (b["to"], b["from"], b["group"], b["releaseTo"], b["releaseFrom"])
        bars.append(bar)
    m = plane(case, joints, bars, case.get("loads", p["cases"][0]["loads"]), {g["name"]: (g["E"], g["A"], g["I"]) for g in p["groups"]})
    moves, why = solve(m)
    if moves is None:
        return True, why
    if "problem" in case:
        return False, m
    c = Check()
    compare_joints(c, m, case, joints)
    for k, solved in enumerate(case["members"]):
        member = m.members[f"M{k}"]
        name = f"member {solved['start']}{solved['end']}"
        for s in solved["stations"]:
            x = s["x"]
            c.add("axial", s["N"], PULL * member.axial(x), f"{name} at {x:.4f}")
            c.add("shear", s["V"], member.shear("Fy", x), f"{name} at {x:.4f}")
            c.add("moment", s["M"], SAG * member.moment("Mz", x), f"{name} at {x:.4f}")
            c.add("movement", s["u"], member.deflection("dx", x), f"{name} at {x:.4f} along")
            c.add("movement", s["y"], member.deflection("dy", x), f"{name} at {x:.4f} across")
    return c, ""


def main(path):
    tally = {}
    worst = {}
    mismatches = []
    for line in open(path):
        case = json.loads(line)
        kind = case["kind"]
        t = tally.setdefault(kind, {"solved by both": 0, "unstable for both": 0, "unstable, but PyNite gave numbers": 0, "refused by the app": 0, "disagree": 0, "values": 0})
        if case.get("problem", {}).get("kind") == "invalid":
            t["refused by the app"] += 1
            continue
        # For a structure the app calls unstable, `why` is the model that PyNite solved.
        result, why = {"beam": beam, "truss": truss, "frame": frame}[kind](case)
        if "problem" in case:
            if result is True:
                t["unstable for both"] += 1
            elif is_singular(why):
                t["unstable, but PyNite gave numbers"] += 1
            else:
                t["disagree"] += 1
                mismatches.append((case["n"], kind, f"the app says: {case['problem']['message']} PyNite solves it."))
            continue
        if result is True:
            t["disagree"] += 1
            mismatches.append((case["n"], kind, f"the app solves it. PyNite: {why}"))
            continue
        t["values"] += sum(len(pairs) for pairs in result.pairs.values())
        bad = False
        for quantity, (off, where) in result.worst().items():
            key = (kind, quantity)
            if off > worst.get(key, (0.0, 0, ""))[0]:
                worst[key] = (off, case["n"], where)
            if off > LIMIT:
                bad = True
                mismatches.append((case["n"], kind, f"{quantity} differs by {off:.2e} at {where}"))
        t["disagree" if bad else "solved by both"] += 1

    for kind, t in tally.items():
        print(kind, t)
    print("largest difference, as a share of the largest value of its kind:")
    for (kind, quantity), (off, n, where) in sorted(worst.items()):
        print(f"  {kind:6} {quantity:16} {off:.1e}  structure {n}, {where}")
    print(f"mismatches: {len(mismatches)}")
    for n, kind, what in mismatches:
        print(f"  structure {n} ({kind}): {what}")
    # A run that compared nothing must not look like a pass.
    refused = sum(t["refused by the app"] for t in tally.values())
    if refused or not all(t["solved by both"] for t in tally.values()):
        print(f"NOT A VALID RUN: the app refused {refused} structures, or none of a kind were solved")
        sys.exit(2)
    sys.exit(1 if mismatches else 0)


main(sys.argv[1])
