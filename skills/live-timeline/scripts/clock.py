import re
from datetime import datetime, timedelta, timezone

_OFFSET = re.compile(r"(?:UTC|GMT)?([+-])(\d\d):?(\d\d)\Z")


def bad_offset(tz):
    match = _OFFSET.fullmatch(str(tz or ""))
    if match and not (int(match[2]) < 24 and int(match[3]) < 60):
        return f"{tz}: a UTC offset must be under 24:00 with minutes under 60"
    return ""


def now_iso(tz):
    match = _OFFSET.fullmatch(str(tz or ""))
    if match:
        sign = -1 if match[1] == "-" else 1
        off = sign * timedelta(hours=int(match[2]), minutes=int(match[3]))
        return datetime.now(timezone(off)).isoformat(timespec="seconds")
    if tz:
        try:
            from zoneinfo import ZoneInfo
            return datetime.now(ZoneInfo(str(tz))).isoformat(timespec="seconds")
        except Exception:
            pass
    return datetime.now().astimezone().isoformat(timespec="seconds")
