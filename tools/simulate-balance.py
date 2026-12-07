#!/usr/bin/env python3
"""Numerical balance simulation for 青云问道录 (Qingyun Wendao Lu).

Reads the REAL tables out of src/data/cultivationData.ts and the REAL formulas
out of src/utils/gameCalculations.ts / src/App.tsx, then simulates, stage by
stage (realmIndex 0..51), how long each stage takes under three play styles:

  * meditation only   — qiPerSecond = (3.2 + tier*2.8) * spirit-root qiMultiplier
  * auto-hunt          — best deterministically-winnable monster, reward / 4 s
  * sweep              — sum of sweepCultivation over every deterministically
                         clearable trial floor (tower / thunder abyss /
                         illusion realm), each ground on its own 30 s cooldown

Deterministic battle model (no RNG, no gear / treasure / pet / meridian /
sect bonuses — a lower bound on player power, so clearable floors and
winnable monsters are conservative):
  player dmg/round = max(min_dmg, attack - enemy defense)
  rounds to kill   = ceil(enemy hp / player dmg), must be <= round limit
  damage taken     = (rounds-1) * max(min_enemy_dmg, enemy attack - defense*0.72)
  win iff rounds <= limit and damage taken < player max hp.

Breakthrough: expected failures = (1-p)/p with p = clamp(base rate + root
tribulation bonus, 8, 98)%; each failure costs 30% of the stage requirement
(App.tsx handleAttemptBreakthrough: cultivation *= 0.7) and must be refilled
at the stage's best rate. Race / path / sect / pill bonuses are ignored, so
p is a lower bound and the refill time an upper bound.

Lifespan: age starts at 16, maxLifespan at 120 (human, no race/path bonus),
age advances 1/15 year per real second even while idle (App.tsx
LIFESPAN_YEARS_PER_SECOND = 1/15). On a successful breakthrough,
maxLifespan += next realm's lifespanGain. Index >= 48 (真仙) is infinite.

Sweep quirk verified in App.tsx handleSweepTrial: unlike meditation and
auto-hunt (both capped at requiredCultivation * 1.25), sweep adds cultivation
with NO cap, and it costs nothing and cannot fail.

Usage: python3 tools/simulate-balance.py [--csv out.csv] [--md out.md]
"""
import argparse
import csv
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "data" / "cultivationData.ts"

PROFILES = [
    # (label, qiMultiplier, tribulationBonus) — from SPIRIT_ROOT_POOL
    ("凡品·五行杂灵根 (30%)", 1.0, 2),
    ("宝品·沧溟青木灵根 (12%)", 1.8, 9),
    ("天品·太虚混沌仙胎 (2%)", 3.6, 22),
]

MAJOR_BOUNDARIES = [  # realmIndex of the last stage of each major realm
    (9, "炼气圆满"), (19, "筑基圆满"), (23, "金丹圆满"), (27, "元婴圆满"),
    (31, "化神圆满"), (35, "炼虚圆满"), (39, "合体圆满"), (43, "大乘圆满"),
    (47, "渡劫圆满"), (51, "真仙圆满"),
]


def _blocks(text, start_marker):
    """Yield the {...} object bodies inside the array starting at marker."""
    i = text.index(start_marker)
    depth, buf, out = 0, "", []
    started = False
    for ch in text[i:]:
        if ch == "{":
            depth += 1
            started = True
        if started:
            buf += ch
        if ch == "}":
            depth -= 1
            if started and depth == 0:
                out.append(buf)
                buf, started = "", False
                # stop at the closing "];" of the array: next non-space is ']'
        if started is False and buf == "" and out:
            pass
    return out


def _num(block, key):
    m = re.search(rf"{re.escape(key)}:\s*([0-9.]+)", block)
    return float(m.group(1)) if m else None


def _str(block, key):
    m = re.search(rf'{re.escape(key)}:\s*"([^"]+)"', block)
    return m.group(1) if m else None


def parse_realms(text):
    realms = []
    for b in _blocks(text, "export const REALM_STAGES"):
        req = _num(b, "requiredCultivation")
        if req is None:
            continue
        realms.append({
            "index": int(_num(b, "index")),
            "major": _str(b, "major"),
            "minor": _str(b, "minor"),
            "tier": int(_num(b, "tier")),
            "req": int(req),
            "life": int(_num(b, "lifespanGain")),
            "hp": int(_num(b, "maxHpBonus")),
            "atk": int(_num(b, "attackBonus")),
            "def": int(_num(b, "defenseBonus")),
            "base_rate": float(_num(b, "baseTribulationRate")),
        })
    realms.sort(key=lambda r: r["index"])
    return realms


def parse_monsters(text):
    mons = []
    for b in _blocks(text, "export const MONSTERS_CATALOG"):
        if _num(b, "cultivationReward") is None:
            continue
        mons.append({
            "id": _str(b, "id"), "name": _str(b, "name"),
            "hp": int(_num(b, "hp")), "atk": int(_num(b, "attack")),
            "def": int(_num(b, "defense")),
            "cult": int(_num(b, "cultivationReward")),
            "stones": int(_num(b, "stoneReward")),
        })
    return mons


def parse_tower_presets(text):
    floors = []
    for b in _blocks(text, "TOWER_FLOORS_CATALOG"):
        if _num(b, "sweepCultivation") is None:
            continue
        floors.append({
            "floor": int(_num(b, "floor")),
            "hp": int(_num(b, "hp")), "atk": int(_num(b, "attack")),
            "def": int(_num(b, "defense")),
            "sweep_cult": int(_num(b, "sweepCultivation")),
            "sweep_stones": int(_num(b, "sweepStones")),
        })
    floors.sort(key=lambda f: f["floor"])
    return floors


def can_win(atk, dfn, hp, e_hp, e_atk, e_def, max_rounds, min_dmg, min_e_dmg):
    dmg = max(min_dmg, atk - e_def)
    rounds = math.ceil(e_hp / dmg)
    if rounds > max_rounds:
        return False
    e_dmg = max(min_e_dmg, e_atk - dfn * 0.72)
    return (rounds - 1) * e_dmg < hp


def tower_floor(floor, presets):
    for p in presets:
        if p["floor"] == floor:
            return p
    extra = floor - len(presets)  # getTowerFloorDef: extra = floor - 15
    return {
        "floor": floor,
        "hp": round(18000 * 1.28 ** extra),
        "atk": round(900 * 1.22 ** extra),
        "def": round(275 * 1.20 ** extra),
        "sweep_cult": round(1200 + extra * 240),
        "sweep_stones": round(320 + extra * 55),
    }


def thunder_floor(floor):
    return {
        "floor": floor,
        "hp": round(1800 * 1.36 ** (floor - 1)),
        "atk": round(165 * 1.28 ** (floor - 1)),
        "def": round(62 * 1.25 ** (floor - 1)),
        "sweep_cult": round(140 + floor * 72),
        "sweep_stones": round(48 + floor * 22),
    }


def illusion_floor(floor):
    return {
        "floor": floor,
        "hp": round(4800 * 1.38 ** (floor - 1)),
        "atk": round(390 * 1.30 ** (floor - 1)),
        "def": round(155 * 1.27 ** (floor - 1)),
        "sweep_cult": round(260 + floor * 130),
        "sweep_stones": round(80 + floor * 35),
    }


def clearable_sweep(atk, dfn, hp, floor_fn, max_floor, min_realm, realm_idx,
                    max_rounds=16):
    """Total sweep cultivation per 30 s from one ground, floors 1..max.

    Floors are sequential: stop at the first unwinnable floor (you cannot
    clear floor N+1 without clearing N). max_floor caps the generated
    (unbounded) grounds at 30 so the loop terminates.
    """
    if realm_idx < min_realm:
        return 0, 0
    total, cleared = 0, 0
    for f in range(1, max_floor + 1):
        fl = floor_fn(f)
        if not can_win(atk, dfn, hp, fl["hp"], fl["atk"], fl["def"],
                       max_rounds, 5, 3):
            break
        total += fl["sweep_cult"]
        cleared = f
    return total, cleared


def fmt_h(seconds):
    if seconds < 60:
        return f"{seconds:.0f}s"
    if seconds < 3600:
        return f"{seconds / 60:.1f}min"
    if seconds < 86400:
        return f"{seconds / 3600:.1f}h"
    return f"{seconds / 86400:.1f}d"


def simulate(realms, monsters, tower_presets):
    rows = []  # per-stage, per-profile results
    for label, qi_mult, trib_bonus in PROFILES:
        age = 16.0
        age_med = 16.0  # age if the player only ever meditates
        max_life = 120.0
        t_best = t_med = 0.0
        died_at = None
        died_med_at = None
        cross_hunt = cross_sweep = None
        for r in realms:
            qi_s = (3.2 + r["tier"] * 2.8) * qi_mult
            # best winnable monster (12-round limit, min dmg 4 / enemy 2)
            hunt_s = 0.0
            best_mon = None
            for m in monsters:
                if can_win(r["atk"], r["def"], r["hp"], m["hp"], m["atk"],
                           m["def"], 12, 4, 2):
                    rate = m["cult"] / 4.0
                    if rate > hunt_s:
                        hunt_s, best_mon = rate, m["name"]
            # sweep: tower (unlock realmIndex>=10) + thunder (>=20) + illusion (>=24)
            sweep_cult = 0
            tower_c, thunder_c, illu_c = 0, 0, 0
            sc, tower_c = clearable_sweep(
                r["atk"], r["def"], r["hp"],
                lambda f: tower_floor(f, tower_presets), 40, 10, r["index"])
            sweep_cult += sc
            sc, thunder_c = clearable_sweep(
                r["atk"], r["def"], r["hp"], thunder_floor, 30, 20, r["index"])
            sweep_cult += sc
            sc, illu_c = clearable_sweep(
                r["atk"], r["def"], r["hp"], illusion_floor, 30, 24, r["index"])
            sweep_cult += sc
            sweep_s = sweep_cult / 30.0 if sweep_cult else 0.0

            best_s = max(qi_s, hunt_s, sweep_s)
            # breakthrough expectation (rate of THIS stage; success moves on)
            p = max(8.0, min(98.0, r["base_rate"] + trib_bonus)) / 100.0
            exp_failures = (1 - p) / p
            refill = exp_failures * 0.30 * r["req"]
            t_fill_best = r["req"] / best_s if best_s else float("inf")
            t_fill_med = r["req"] / qi_s
            t_refill_best = refill / best_s if best_s else float("inf")
            stage_best = t_fill_best + t_refill_best
            stage_med = t_fill_med + refill / qi_s
            t_best += stage_best
            t_med += stage_med
            # lifespan clock runs during the fill+refill time
            age += stage_best / 15.0
            age_med += stage_med / 15.0
            if died_at is None and r["index"] < 48 and age >= max_life:
                died_at = (r["index"], r["major"], r["minor"], age, max_life)
            if died_med_at is None and r["index"] < 48 and age_med >= max_life:
                died_med_at = (r["index"], r["major"], r["minor"],
                               age_med, max_life)
            if cross_hunt is None and hunt_s > qi_s:
                cross_hunt = (r["index"], r["major"], r["minor"])
            if cross_sweep is None and sweep_s > hunt_s and sweep_s > 0:
                cross_sweep = (r["index"], r["major"], r["minor"])
            # on success, next realm's lifespan gain (code adds nextRealm's)
            nxt = realms[r["index"] + 1] if r["index"] + 1 < len(realms) else None
            if nxt is not None:
                max_life += nxt["life"]
            rows.append({
                "profile": label, "idx": r["index"], "major": r["major"],
                "minor": r["minor"], "tier": r["tier"], "req": r["req"],
                "qi_s": round(qi_s, 1), "hunt_s": round(hunt_s, 1),
                "hunt_mon": best_mon, "sweep_s": round(sweep_s, 1),
                "tower_floors": tower_c, "thunder_floors": thunder_c,
                "illusion_floors": illu_c, "best_s": round(best_s, 1),
                "p_break": round(p * 100, 1),
                "t_best_s": round(stage_best, 1), "t_med_s": round(stage_med, 1),
                "cum_best_s": round(t_best, 1), "cum_med_s": round(t_med, 1),
                "age": round(age, 1), "age_med": round(age_med, 1),
                "max_life": round(max_life, 1),
            })
        print(f"\n### {label}")
        print(f"    total to 真仙圆满: best-rate {fmt_h(t_best)} | "
              f"meditation-only {fmt_h(t_med)} | final age {age:.0f}y")
        if died_at:
            print(f"    ⚠ DIES (best-rate path) at {died_at[1]}·{died_at[2]} "
                  f"(idx {died_at[0]}): age {died_at[3]:.0f} >= "
                  f"lifespan {died_at[4]:.0f} — before that breakthrough")
        else:
            print("    ✓ never dies of old age on the best-rate path")
        if died_med_at:
            print(f"    ⚠ DIES (meditation-only) at {died_med_at[1]}·"
                  f"{died_med_at[2]} (idx {died_med_at[0]}): "
                  f"age {died_med_at[3]:.0f} >= lifespan {died_med_at[4]:.0f}")
        else:
            print("    ✓ never dies of old age even meditating only")
        if cross_hunt:
            print(f"    hunt first beats meditation at idx {cross_hunt[0]} "
                  f"({cross_hunt[1]}·{cross_hunt[2]})")
        if cross_sweep:
            print(f"    sweep first beats hunt at idx {cross_sweep[0]} "
                  f"({cross_sweep[1]}·{cross_sweep[2]})")
        for idx, name in MAJOR_BOUNDARIES:
            row = next(x for x in rows
                       if x["profile"] == label and x["idx"] == idx)
            print(f"    to {name:8s}: best {fmt_h(row['cum_best_s']):>8s} | "
                  f"meditation {fmt_h(row['cum_med_s']):>8s} | "
                  f"age {row['age']:.0f}y / lifespan {row['max_life']:.0f}y | "
                  f"rate {row['best_s']}/s (med {row['qi_s']}, "
                  f"hunt {row['hunt_s']}, sweep {row['sweep_s']})")
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", default=None)
    ap.add_argument("--md", default=None)
    args = ap.parse_args()

    text = DATA.read_text()
    realms = parse_realms(text)
    monsters = parse_monsters(text)
    tower_presets = parse_tower_presets(text)
    assert len(realms) == 52, f"expected 52 realms, got {len(realms)}"
    assert len(monsters) == 7, f"expected 7 monsters, got {len(monsters)}"
    assert len(tower_presets) == 15, f"expected 15 tower presets, got {len(tower_presets)}"
    print(f"realms={len(realms)} total_req={sum(r['req'] for r in realms):,} "
          f"total_lifespan_gain={sum(r['life'] for r in realms):,}")
    print("monsters: " + ", ".join(
        f"{m['name']}({m['cult']}修为/4s)" for m in monsters))
    rows = simulate(realms, monsters, tower_presets)

    if args.csv:
        with open(args.csv, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)
        print(f"\nwrote {args.csv} ({len(rows)} rows)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
