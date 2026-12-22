import type { DatePrecision, EraId, EraTier, Lang } from "./types";

export const CHATGPT_BOUNDARY_ISO = "2022-11-30";

export interface DateBounds {
  startIso: string;
  endExclusiveIso: string;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  const days = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return days[month - 1] ?? 0;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

function inferPointPrecision(part: string): "year" | "month" | "day" {
  if (/^\d{4}-\d{2}-\d{2}$/.test(part)) return "day";
  if (/^\d{4}-\d{2}$/.test(part)) return "month";
  if (/^\d{4}$/.test(part)) return "year";
  throw new Error(`Invalid ISO calendar point: ${part}`);
}

/** Pure calendar-string bounds computation (ZERO timezone conversion / ZERO local midnight Date shift). */
export function computeDateBounds(dateValue: string, precision: DatePrecision): DateBounds {
  if (precision === "year") {
    if (!/^\d{4}$/.test(dateValue)) throw new Error(`Invalid year: ${dateValue}`);
    const y = Number(dateValue);
    return { startIso: `${pad4(y)}-01-01`, endExclusiveIso: `${pad4(y + 1)}-01-01` };
  }
  if (precision === "month") {
    if (!/^\d{4}-\d{2}$/.test(dateValue)) throw new Error(`Invalid month: ${dateValue}`);
    const y = Number(dateValue.slice(0, 4));
    const m = Number(dateValue.slice(5, 7));
    if (m < 1 || m > 12) throw new Error(`Invalid month number: ${dateValue}`);
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    return { startIso: `${pad4(y)}-${pad2(m)}-01`, endExclusiveIso: `${pad4(ny)}-${pad2(nm)}-01` };
  }
  if (precision === "day") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) throw new Error(`Invalid day: ${dateValue}`);
    const y = Number(dateValue.slice(0, 4));
    const m = Number(dateValue.slice(5, 7));
    const d = Number(dateValue.slice(8, 10));
    const maxD = daysInMonth(y, m);
    if (m < 1 || m > 12 || d < 1 || d > maxD) throw new Error(`Nonexistent calendar day: ${dateValue}`);
    let ny = y;
    let nm = m;
    let nd = d + 1;
    if (nd > maxD) {
      nd = 1;
      nm += 1;
      if (nm > 12) {
        nm = 1;
        ny += 1;
      }
    }
    return {
      startIso: `${pad4(y)}-${pad2(m)}-${pad2(d)}`,
      endExclusiveIso: `${pad4(ny)}-${pad2(nm)}-${pad2(nd)}`,
    };
  }
  if (precision === "range") {
    const idx = dateValue.indexOf("..");
    if (idx < 0) throw new Error(`Invalid range: ${dateValue}`);
    const lo = dateValue.slice(0, idx).trim();
    const hi = dateValue.slice(idx + 2).trim();
    const loB = computeDateBounds(lo, inferPointPrecision(lo));
    const hiB = computeDateBounds(hi, inferPointPrecision(hi));
    if (loB.startIso >= hiB.endExclusiveIso) {
      throw new Error(`Inverted range: ${dateValue}`);
    }
    return { startIso: loB.startIso, endExclusiveIso: hiB.endExclusiveIso };
  }
  return { startIso: dateValue, endExclusiveIso: dateValue };
}

export function classifyEra(
  dateValue: string,
  precision: DatePrecision
): { tier: EraTier; eraId: EraId; ambiguous: boolean } {
  const { startIso, endExclusiveIso } = computeDateBounds(dateValue, precision);
  const ambiguous =
    (precision === "month" && dateValue === "2022-11") ||
    (precision === "year" && dateValue === "2022") ||
    (precision === "range" && startIso < CHATGPT_BOUNDARY_ISO && CHATGPT_BOUNDARY_ISO < endExclusiveIso);

  if (startIso < "2017-06-01") return { tier: "before_chatgpt", eraId: "pre-g0", ambiguous };
  if (startIso < CHATGPT_BOUNDARY_ISO) return { tier: "before_chatgpt", eraId: "pre-g1", ambiguous };
  if (startIso < "2023-11-30") return { tier: "after_chatgpt", eraId: "main-y0", ambiguous };
  if (startIso < "2024-11-30") return { tier: "after_chatgpt", eraId: "main-y1", ambiguous };
  if (startIso < "2025-11-30") return { tier: "after_chatgpt", eraId: "main-y2", ambiguous };
  if (startIso < "2026-11-30") return { tier: "after_chatgpt", eraId: "main-y3", ambiguous };
  return { tier: "after_chatgpt", eraId: "main-y4", ambiguous };
}

/** Pure UTC epoch days from YYYY-MM-DD (never affected by client local TZ). */
export function isoDayToDecimalYear(isoDay: string): number {
  const y = Number(isoDay.slice(0, 4));
  const m = Number(isoDay.slice(5, 7)) || 1;
  const d = Number(isoDay.slice(8, 10)) || 1;
  const startUtc = Date.UTC(y, 0, 1);
  const nextUtc = Date.UTC(y + 1, 0, 1);
  const curUtc = Date.UTC(y, m - 1, d);
  return y + (curUtc - startUtc) / (nextUtc - startUtc);
}

/** Format calendar date string cleanly without ever constructing a TZ-shifting Date. */
export function formatCalendarDate(dateValue: string, precision: DatePrecision, lang: Lang): string {
  if (precision === "range" && dateValue.includes("..")) {
    const [lo, hi] = dateValue.split("..");
    return `${lo.trim()} – ${hi.trim()}`;
  }
  if (precision === "year") {
    return lang === "ko" ? `${dateValue}년` : dateValue;
  }
  if (precision === "month") {
    const [y, m] = dateValue.split("-");
    return lang === "ko" ? `${y}.${m}` : `${y}-${m}`;
  }
  return dateValue;
}

/**
 * Piecewise dual-tier timeline projection in [0, 1].
 * Allocates breathing room so 1943–2017, 2017–2022.11, and 2022.11–2026.12 never crush together.
 */
export function projectTimelineX(startIso: string, tierMode: "all" | EraTier): number {
  const dec = isoDayToDecimalYear(startIso);
  const g0Min = 1943.0;
  const g1Start = isoDayToDecimalYear("2017-06-01");
  const cgpt = isoDayToDecimalYear(CHATGPT_BOUNDARY_ISO);
  const maxYear = isoDayToDecimalYear("2026-12-31");

  const clamp = (v: number) => Math.max(0, Math.min(1, v));

  if (tierMode === "before_chatgpt") {
    // 42% for pre-g0 (1943..2017-06), 58% for pre-g1 (2017-06..2022-11-30)
    if (dec < g1Start) {
      return clamp(((dec - g0Min) / (g1Start - g0Min)) * 0.42);
    }
    return clamp(0.42 + ((dec - g1Start) / (cgpt - g1Start)) * 0.58);
  }

  if (tierMode === "after_chatgpt") {
    return clamp((dec - cgpt) / (maxYear - cgpt));
  }

  // Dual-tier 'all' mode: 16% pre-g0, 22% pre-g1, 62% after_chatgpt (2022-11-30..2026-12-31)
  if (dec < g1Start) {
    return clamp(((dec - g0Min) / (g1Start - g0Min)) * 0.16);
  }
  if (dec < cgpt) {
    return clamp(0.16 + ((dec - g1Start) / (cgpt - g1Start)) * 0.22);
  }
  return clamp(0.38 + ((dec - cgpt) / (maxYear - cgpt)) * 0.62);
}

export function getChatGptBoundaryX(tierMode: "all" | EraTier): number | null {
  if (tierMode === "all") return 0.38;
  if (tierMode === "before_chatgpt") return 1.0;
  return 0.0;
}
