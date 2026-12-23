"""How far along is this run, and when might it end? A loose range from the run's own record. No model.

The range answers one question: let it run, or step in? So it is honest before it is narrow. It reads only times: when lanes
started and finished, how long finished lanes took and what the run is doing now. The multipliers come from 91 finished runs of
40 minutes to 4 days: how much time was really left, as a share of the run's age, in the same phase. Checked against those runs, the
real end fell inside the range about three times out of four. What times cannot show (another wave is planned, the last review
failed) is for whoever writes the outlook to add.
"""
from datetime import datetime, timezone


def at(value):
    return datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()


def spread(values, q):
    v = sorted(values)
    if not v:
        return 0
    x = (len(v) - 1) * q
    i = int(x)
    return v[i] + (v[min(i + 1, len(v) - 1)] - v[i]) * (x - i)


def dur(minutes):
    m = int(round(minutes))
    return f"{m} min" if m < 60 else f"{m // 60} h" + (f" {m % 60:02d} min" if m % 60 else "")


def waves(lanes, gap=45):
    """Worker lanes that started close together, as (first start, last end or None, how many)."""
    out = []
    for lane in sorted(lanes, key=lambda x: x["start"]):
        if out and lane["start"] - out[-1]["to"] <= gap * 60:
            out[-1]["to"], out[-1]["lanes"] = lane["start"], out[-1]["lanes"] + [lane]
        else:
            out.append({"from": lane["start"], "to": lane["start"], "lanes": [lane]})
    return out


def estimate(run, now=None):
    """run = {start, end?, state, lanes:[{id,lead,start,end,state}], last (time of the last activity), plan:{done,of}, asks:[...]}"""
    now = now or datetime.now(timezone.utc).timestamp()
    start = at(run["start"])
    age = max(1, (now - start) / 60)
    if run.get("state") == "done":
        return {"phase": "done", "basis": [f"ran {dur((at(run.get('end') or run['last']) - start) / 60)}"]}
    work = [{"id": x["id"], "start": at(x["start"]), "end": at(x["end"]) if x.get("end") else None} for x in run.get("lanes", [])
            if not x.get("lead") and x.get("start")]
    done = [(x["end"] - x["start"]) / 60 for x in work if x["end"]]
    long = [d for d in done if d >= 15]
    live = [x for x in work if not x["end"]]
    quiet = (now - at(run["last"])) / 60
    fresh = [x for x in work if now - x["start"] < 90 * 60]
    just = [x for x in work if x["end"] and now - x["end"] < 90 * 60]
    plan = run.get("plan") or {}
    part = plan["done"] / plan["of"] if plan.get("of") else None

    basis = []
    if live:
        oldest = min(live, key=lambda x: x["start"])
        basis.append(f"{len(live)} lane{'s' if len(live) > 1 else ''} working, the oldest for {dur((now - oldest['start']) / 60)}")
    if long:
        basis.append(f"finished lanes took {dur(min(long))}" + (f" to {dur(max(long))}" if len(long) > 1 else ""))
    if part is not None:
        basis.append(f"{plan['done']} of {plan['of']} planned steps done")

    if run.get("asks"):
        phase = "waiting"
        basis.insert(0, "a question is waiting on you")
    elif quiet > 30:
        phase = "quiet"
        basis.insert(0, f"nothing recorded for {dur(quiet)}")
    elif age < 20 or (not done and not live and (part or 0) < .3 and age < 45):
        phase = "starting"
    elif live and len(fresh) >= max(1, len(just)) and (part or 0) < .8:
        phase = "building"
        basis.append(f"{len(fresh)} lane{'s' if len(fresh) > 1 else ''} started in the last 90 min")
    elif (part or 0) >= .8 or (work and (not live or (not fresh and just))):
        phase = "finishing"
        if work and not fresh:
            basis.append(f"no new lane for {dur((now - max(x['start'] for x in work)) / 60)}")
    else:
        phase = "steady"
        if not work and part is None:
            basis.append("one agent works alone and keeps no plan, so this only says how long such runs went on")

    # Time left as a share of the run's age: the middle of what finished runs showed in this phase.
    alone = not live and bool(work)
    fresh_wave = bool(live) and (now - max(x["start"] for x in work)) / 60 < max(20, .15 * age)
    table = LEFT["alone" if alone else "none" if not work else "wave" if fresh_wave else "steady"]
    low_x, high_x = next((lo, hi) for limit, lo, hi in table if age < limit)
    if len(live) >= 4:
        low_x, high_x = low_x * 2.2, high_x * 1.25
    low, high = age * low_x, age * high_x
    if live and len(long) >= 2:  # finished lanes say how long the running ones may take
        ages = [(now - x["start"]) / 60 for x in live]
        low = max(low, max(spread(long, .25) - a for a in ages) * .5)
        high = max(high, spread(long, .9) * 1.2 - min(ages) + age * .15)
    if part and 0 < part < 1:
        rest = age * (1 - part) / part
        low, high = (low + rest * .4) / 2, max(low * 1.5, min(high, rest * 2.2))
    if phase == "finishing" and part is not None and part >= .8:
        high = min(high, age * .4)
    out = {"phase": phase, "low": nice(max(5, low)), "high": nice(max(20, high, low * 1.4)), "age": int(age), "basis": basis}
    groups = waves([x for x in work if not x["end"] or (x["end"] - x["start"]) / 60 >= 15])
    if len(groups) > 1:
        lengths = [(max((x["end"] or now) for x in g["lanes"]) - g["from"]) / 60 for g in groups]
        out["wave"] = int(spread(lengths, .5))
        out["basis"].append(f"this is wave {len(groups)}; one more like the last would add about {dur(out['wave'])}")
    return out


# (age below, low, high) as shares of the age so far
LEFT = {"none": [(45, .4, 8), (120, .1, 2.1), (9e9, .18, 1.9)],
        "wave": [(45, .6, 9.5), (120, .22, 3.4), (9e9, .12, 1.3)],
        "steady": [(120, .17, 2.6), (9e9, .17, 2.6)],
        "alone": [(45, .2, 4), (120, .07, 1.1), (360, .08, 1.35), (9e9, .05, .4)]}


def nice(minutes):
    step = 5 if minutes < 60 else 15 if minutes < 240 else 30
    return int(max(5, round(minutes / step) * step))
