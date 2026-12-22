import { describe, expect, it } from "vitest";
import {
  CHATGPT_BOUNDARY_ISO,
  classifyEra,
  computeDateBounds,
  formatCalendarDate,
  getChatGptBoundaryX,
  isoDayToDecimalYear,
  projectTimelineX,
} from "./calendar";

describe("calendar pure UTC bounds and era classification", () => {
  it("preserves ChatGPT 2022-11-30 with strict TZ-invariant UTC calendar bounds", () => {
    expect(CHATGPT_BOUNDARY_ISO).toBe("2022-11-30");
    expect(computeDateBounds("2022-11-30", "day")).toEqual({
      startIso: "2022-11-30",
      endExclusiveIso: "2022-12-01",
    });
    expect(classifyEra("2022-11-30", "day")).toEqual({
      tier: "after_chatgpt",
      eraId: "main-y0",
      ambiguous: false,
    });
    expect(classifyEra("2022-11-29", "day")).toEqual({
      tier: "before_chatgpt",
      eraId: "pre-g1",
      ambiguous: false,
    });

    // Decimal year uses pure Date.UTC math (immune to client local timezone offset)
    const expectedDec =
      2022 +
      (Date.UTC(2022, 10, 30) - Date.UTC(2022, 0, 1)) /
        (Date.UTC(2023, 0, 1) - Date.UTC(2022, 0, 1));
    expect(isoDayToDecimalYear("2022-11-30")).toBeCloseTo(expectedDec, 12);
    expect(formatCalendarDate("2022-11-30", "day", "ko")).toBe("2022-11-30");
    expect(formatCalendarDate("2022-11-30", "day", "en")).toBe("2022-11-30");
  });

  it("handles month/year rollovers and leap years accurately", () => {
    expect(computeDateBounds("2020-12-31", "day")).toEqual({
      startIso: "2020-12-31",
      endExclusiveIso: "2021-01-01",
    });
    expect(computeDateBounds("2024-02-28", "day")).toEqual({
      startIso: "2024-02-28",
      endExclusiveIso: "2024-02-29",
    });
    expect(computeDateBounds("2024-02-29", "day")).toEqual({
      startIso: "2024-02-29",
      endExclusiveIso: "2024-03-01",
    });
    expect(computeDateBounds("2023-02-28", "day")).toEqual({
      startIso: "2023-02-28",
      endExclusiveIso: "2023-03-01",
    });
    expect(computeDateBounds("1943-12", "month")).toEqual({
      startIso: "1943-12-01",
      endExclusiveIso: "1944-01-01",
    });
    expect(computeDateBounds("2022", "year")).toEqual({
      startIso: "2022-01-01",
      endExclusiveIso: "2023-01-01",
    });
  });

  it("flags month 2022-11, year 2022, and cross-boundary ranges as ambiguous", () => {
    expect(classifyEra("2022-11", "month")).toEqual({
      tier: "before_chatgpt",
      eraId: "pre-g1",
      ambiguous: true,
    });
    expect(classifyEra("2022", "year")).toEqual({
      tier: "before_chatgpt",
      eraId: "pre-g1",
      ambiguous: true,
    });
    expect(classifyEra("2022-11-01..2022-12-05", "range")).toEqual({
      tier: "before_chatgpt",
      eraId: "pre-g1",
      ambiguous: true,
    });
    expect(classifyEra("2022-10", "month")).toEqual({
      tier: "before_chatgpt",
      eraId: "pre-g1",
      ambiguous: false,
    });
    expect(classifyEra("2022-12", "month")).toEqual({
      tier: "after_chatgpt",
      eraId: "main-y0",
      ambiguous: false,
    });
  });

  it("computes exact range bounds for historical multi-day and multi-month ranges", () => {
    expect(computeDateBounds("1956-06..1956-08", "range")).toEqual({
      startIso: "1956-06-01",
      endExclusiveIso: "1956-09-01",
    });
    expect(computeDateBounds("1993-07-26..1993-07-28", "range")).toEqual({
      startIso: "1993-07-26",
      endExclusiveIso: "1993-07-29",
    });
    expect(computeDateBounds("2016-03-09..2016-03-15", "range")).toEqual({
      startIso: "2016-03-09",
      endExclusiveIso: "2016-03-16",
    });

    expect(formatCalendarDate("1956-06..1956-08", "range", "en")).toBe("1956-06 – 1956-08");
    expect(formatCalendarDate("1943-12", "month", "ko")).toBe("1943.12");
    expect(formatCalendarDate("1943-12", "month", "en")).toBe("1943-12");
    expect(formatCalendarDate("1950", "year", "ko")).toBe("1950년");
    expect(formatCalendarDate("1950", "year", "en")).toBe("1950");
  });

  it("rejects invalid calendar dates and inverted ranges", () => {
    expect(() => computeDateBounds("2022-02-30", "day")).toThrow();
    expect(() => computeDateBounds("2023-02-29", "day")).toThrow();
    expect(() => computeDateBounds("2022-13-01", "day")).toThrow();
    expect(() => computeDateBounds("2022-00-10", "day")).toThrow();
    expect(() => computeDateBounds("2022-13", "month")).toThrow();
    expect(() => computeDateBounds("2022-00", "month")).toThrow();
    expect(() => computeDateBounds("2022-11", "day")).toThrow();
    expect(() => computeDateBounds("2022-12-01..2022-11-01", "range")).toThrow();
    expect(() => computeDateBounds("2022-11-30", "range")).toThrow();
    expect(() => computeDateBounds("abcd", "year")).toThrow();
  });

  it("classifies all 7 eras across pre-g0..main-y4 boundaries", () => {
    expect(classifyEra("1943-12", "month").eraId).toBe("pre-g0");
    expect(classifyEra("2017-05-31", "day").eraId).toBe("pre-g0");
    expect(classifyEra("2017-06-01", "day").eraId).toBe("pre-g1");
    expect(classifyEra("2022-11-29", "day").eraId).toBe("pre-g1");
    expect(classifyEra("2022-11-30", "day").eraId).toBe("main-y0");
    expect(classifyEra("2023-11-30", "day").eraId).toBe("main-y1");
    expect(classifyEra("2024-11-30", "day").eraId).toBe("main-y2");
    expect(classifyEra("2025-11-30", "day").eraId).toBe("main-y3");
    expect(classifyEra("2026-11-30", "day").eraId).toBe("main-y4");
    expect(classifyEra("2026-12-21", "day").eraId).toBe("main-y4");
  });
});

describe("timeline projection monotonicity and ChatGPT shock boundary", () => {
  it("projects monotonically across 'all' tier mode", () => {
    const dates = [
      "1943-01-01",
      "1956-06-01",
      "1986-10-09",
      "2012-09-30",
      "2017-06-01",
      "2017-06-12",
      "2020-05-28",
      "2022-11-29",
      "2022-11-30",
      "2023-03-14",
      "2024-12-26",
      "2025-11-30",
      "2026-12-21",
      "2026-12-31",
    ];
    const xs = dates.map((d) => projectTimelineX(d, "all"));
    expect(xs[0]).toBe(0);
    expect(xs[xs.length - 1]).toBe(1);
    for (let i = 1; i < xs.length; i += 1) {
      expect(xs[i]).toBeGreaterThan(xs[i - 1]);
      expect(xs[i]).toBeGreaterThanOrEqual(0);
      expect(xs[i]).toBeLessThanOrEqual(1);
    }
    expect(projectTimelineX("2017-06-01", "all")).toBeCloseTo(0.16, 10);
    expect(projectTimelineX("2022-11-30", "all")).toBeCloseTo(0.38, 10);
  });

  it("projects monotonically across 'before_chatgpt' tier mode", () => {
    const dates = [
      "1943-01-01",
      "1950-10-01",
      "1997-11-15",
      "2017-05-31",
      "2017-06-01",
      "2018-06-11",
      "2020-12-31",
      "2022-11-29",
      "2022-11-30",
    ];
    const xs = dates.map((d) => projectTimelineX(d, "before_chatgpt"));
    expect(xs[0]).toBe(0);
    expect(xs[xs.length - 1]).toBe(1);
    for (let i = 1; i < xs.length; i += 1) {
      expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    }
    expect(projectTimelineX("2017-06-01", "before_chatgpt")).toBeCloseTo(0.42, 10);
  });

  it("projects monotonically across 'after_chatgpt' tier mode", () => {
    const dates = [
      "2022-11-30",
      "2023-02-24",
      "2023-11-30",
      "2024-09-12",
      "2025-01-20",
      "2026-06-01",
      "2026-12-21",
      "2026-12-31",
    ];
    const xs = dates.map((d) => projectTimelineX(d, "after_chatgpt"));
    expect(xs[0]).toBe(0);
    expect(xs[xs.length - 1]).toBe(1);
    for (let i = 1; i < xs.length; i += 1) {
      expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    }
  });

  it("clamps out-of-range dates and returns exact ChatGPT boundary X", () => {
    expect(projectTimelineX("1900-01-01", "all")).toBe(0);
    expect(projectTimelineX("2030-01-01", "all")).toBe(1);
    expect(projectTimelineX("2020-01-01", "after_chatgpt")).toBe(0);
    expect(projectTimelineX("2025-01-01", "before_chatgpt")).toBe(1);

    expect(getChatGptBoundaryX("all")).toBe(0.38);
    expect(getChatGptBoundaryX("before_chatgpt")).toBe(1.0);
    expect(getChatGptBoundaryX("after_chatgpt")).toBe(0.0);
    expect(projectTimelineX(CHATGPT_BOUNDARY_ISO, "all")).toBeCloseTo(
      getChatGptBoundaryX("all") ?? -1,
      10
    );
  });
});
