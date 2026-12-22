from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List

from backend.config import PERIOD_MAP, PERIOD_ORDER, TERM_START_DATE, TIMEZONE


def _escape_ics(text: str) -> str:
    return (
        str(text or "")
        .replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\n", "\\n")
    )


def _merge_consecutive_periods(period_ids: List[str]) -> List[List[str]]:
    ordered = sorted(
        [pid for pid in period_ids if pid in PERIOD_ORDER],
        key=lambda pid: PERIOD_ORDER[pid],
    )
    if not ordered:
        return []
    groups: List[List[str]] = [[ordered[0]]]
    for pid in ordered[1:]:
        if PERIOD_ORDER[pid] == PERIOD_ORDER[groups[-1][-1]] + 1:
            groups[-1].append(pid)
        else:
            groups.append([pid])
    return groups


def _fmt_local_dt(d: date, hhmm: str) -> str:
    hh, mm = hhmm.split(":")
    return f"{d.strftime('%Y%m%d')}T{hh}{mm}00"


def generate_ics_calendar(
    student_label: str,
    enrolled_courses: List[Dict[str, Any]],
    *,
    include_classes: bool = True,
    include_exams: bool = True,
    term_start_str: str = TERM_START_DATE,
) -> str:
    week1_monday = date.fromisoformat(term_start_str)
    dtstamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//CMU Smart Course Selection Demo//1152//ZH-TW",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_escape_ics(f'CMU 1152 課表與考試｜{student_label}')}",
        f"X-WR-TIMEZONE:{TIMEZONE}",
        "BEGIN:VTIMEZONE",
        f"TZID:{TIMEZONE}",
        "BEGIN:STANDARD",
        "DTSTART:19700101T000000",
        "TZOFFSETFROM:+0800",
        "TZOFFSETTO:+0800",
        "TZNAME:CST",
        "END:STANDARD",
        "END:VTIMEZONE",
    ]

    for c in enrolled_courses:
        safe_code = c["id"].replace("/", "_")
        if include_classes:
            for slot in c.get("slots", []):
                day_offset = int(slot["d"]) - 1
                class_date = week1_monday + timedelta(days=day_offset)
                for grp_idx, grp in enumerate(_merge_consecutive_periods(slot["p"])):
                    start_t = PERIOD_MAP[grp[0]]["start"]
                    end_t = PERIOD_MAP[grp[-1]]["end"]
                    uid = f"cmu-1152-cls-{safe_code}-d{slot['d']}-g{grp_idx}@demo.cmu.edu.tw"
                    desc = (
                        f"課號：{c['id']}\\n修別：{c['type']}（{c['credits']} 學分）"
                        f"\\n教師：{c.get('teacher', '')}\\n校區：{c.get('campus', '')}"
                        f"\\n{c.get('summary', '')}"
                    )
                    lines.extend(
                        [
                            "BEGIN:VEVENT",
                            f"UID:{uid}",
                            f"DTSTAMP:{dtstamp}",
                            f"DTSTART;TZID={TIMEZONE}:{_fmt_local_dt(class_date, start_t)}",
                            f"DTEND;TZID={TIMEZONE}:{_fmt_local_dt(class_date, end_t)}",
                            "RRULE:FREQ=WEEKLY;COUNT=18",
                            f"SUMMARY:{_escape_ics(c['name'])}",
                            f"LOCATION:{_escape_ics(c.get('room', ''))}",
                            f"DESCRIPTION:{desc}",
                            "END:VEVENT",
                        ]
                    )

        if include_exams:
            first_slot = c["slots"][0] if c.get("slots") else {"d": 1, "p": ["1"]}
            day_offset = int(first_slot["d"]) - 1
            for ex in c.get("exams", []):
                week_num = int(ex["w"])
                exam_date = week1_monday + timedelta(days=(week_num - 1) * 7 + day_offset)
                uid = f"cmu-1152-exam-{safe_code}-w{week_num}@demo.cmu.edu.tw"
                summary = f"[考試 W{week_num}] {c['name']} - {ex['label']}"
                desc = (
                    f"第 {week_num} 週預計考試／評量：{ex['label']}\\n"
                    f"課號：{c['id']}\\n教師：{c.get('teacher', '')}\\n教室：{c.get('room', '')}"
                )
                lines.extend(
                    [
                        "BEGIN:VEVENT",
                        f"UID:{uid}",
                        f"DTSTAMP:{dtstamp}",
                        f"DTSTART;VALUE=DATE:{exam_date.strftime('%Y%m%d')}",
                        f"DTEND;VALUE=DATE:{(exam_date + timedelta(days=1)).strftime('%Y%m%d')}",
                        f"SUMMARY:{_escape_ics(summary)}",
                        f"LOCATION:{_escape_ics(c.get('room', ''))}",
                        f"DESCRIPTION:{desc}",
                        "CATEGORIES:考試評量",
                        "END:VEVENT",
                    ]
                )

    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"
