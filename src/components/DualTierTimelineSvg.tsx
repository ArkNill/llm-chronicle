import { useMemo, useState } from "react";
import type { ChronicleEvent, ChronicleIndex, EraTier, EventType, Lang } from "@core/types";
import {
  formatCalendarDate,
  getChatGptBoundaryX,
  projectTimelineX,
} from "@core/calendar";
import { getEntityDisplayName, getEventTitle } from "@core/data";
import { DATE_ROLE_LABELS, EVENT_TYPE_LABELS, tUi } from "@i18n/messages";

export interface DualTierTimelineSvgProps {
  index: ChronicleIndex;
  events: ChronicleEvent[];
  lang: Lang;
  tierMode: "all" | EraTier;
  selectedEventId: string | null;
  compact?: boolean;
  onSelectEvent: (eventId: string) => void;
  onSelectEra?: (eraId: string) => void;
}

interface SwimlaneSpec {
  id: number;
  labelKo: string;
  labelEn: string;
  types: ReadonlySet<EventType>;
  weight: number;
}

const SWIMLANES: ReadonlyArray<SwimlaneSpec> = [
  {
    id: 0,
    labelKo: "논문·벤치마크",
    labelEn: "Papers & Evals",
    types: new Set<EventType>(["paper", "benchmark_milestone"]),
    weight: 0.26,
  },
  {
    id: 1,
    labelKo: "모델 출시",
    labelEn: "Model Releases",
    types: new Set<EventType>(["model_release"]),
    weight: 0.42,
  },
  {
    id: 2,
    labelKo: "제품·HW·한국",
    labelEn: "Product, HW & KR",
    types: new Set<EventType>(["product_preview", "hardware_release", "korea_program"]),
    weight: 0.16,
  },
  {
    id: 3,
    labelKo: "랩·자본·정책",
    labelEn: "Labs, Capital & Policy",
    types: new Set<EventType>([
      "company_founding",
      "funding_ipo",
      "ma_deal",
      "personnel_move",
      "governance_incident",
      "policy_regulation",
    ]),
    weight: 0.16,
  },
];

interface TickSpec {
  iso: string;
  label: string;
  tier: "before_chatgpt" | "after_chatgpt" | "both";
  highlight?: boolean;
}

const AXIS_TICKS: ReadonlyArray<TickSpec> = [
  { iso: "1943-01-01", label: "1943", tier: "before_chatgpt" },
  { iso: "1986-01-01", label: "1986", tier: "before_chatgpt" },
  { iso: "2012-01-01", label: "2012", tier: "before_chatgpt" },
  { iso: "2017-06-01", label: "2017", tier: "before_chatgpt" },
  { iso: "2020-01-01", label: "2020", tier: "before_chatgpt" },
  { iso: "2022-11-30", label: "2022-11", tier: "both", highlight: true },
  { iso: "2023-01-01", label: "2023", tier: "after_chatgpt" },
  { iso: "2024-01-01", label: "2024", tier: "after_chatgpt" },
  { iso: "2025-01-01", label: "2025", tier: "after_chatgpt" },
  { iso: "2026-01-01", label: "2026", tier: "after_chatgpt" },
];

const ERA_SHORT_CODE: Record<string, { code: string; span: string }> = {
  "pre-g0": { code: "G0", span: "1943–2017" },
  "pre-g1": { code: "G1", span: "2017–22.11" },
  "main-y0": { code: "Y0", span: "22.11–23" },
  "main-y1": { code: "Y1", span: "23.11–24" },
  "main-y2": { code: "Y2", span: "24.11–25" },
  "main-y3": { code: "Y3", span: "25.11–26" },
  "main-y4": { code: "Y4", span: "26.12" },
};

const EVENT_TYPE_ORDER = Object.keys(EVENT_TYPE_LABELS) as EventType[];

function getLaneIndex(eventType: EventType): number {
  for (const lane of SWIMLANES) {
    if (lane.types.has(eventType)) return lane.id;
  }
  return 3;
}

interface PlacedNode {
  event: ChronicleEvent;
  x: number;
  y: number;
  r: number;
  lane: number;
  colorVar: string;
  hasArk: boolean;
}

interface BandBounds {
  id: number;
  top: number;
  bottom: number;
  center: number;
  labelKo: string;
  labelEn: string;
}

export function DualTierTimelineSvg({
  index,
  events,
  lang,
  tierMode,
  selectedEventId,
  compact = false,
  onSelectEvent,
  onSelectEra,
}: DualTierTimelineSvgProps) {
  const ui = tUi(lang);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const svgWidth = 1120;
  const svgHeight = compact ? 240 : 370;
  const plotLeft = compact ? 22 : 112;
  const plotRight = svgWidth - 20;
  const plotWidth = plotRight - plotLeft;
  const ribbonTop = compact ? 6 : 8;
  const ribbonHeight = compact ? 22 : 28;
  const plotTop = compact ? 36 : 54;
  const plotBottom = compact ? 204 : 330;
  const plotHeight = plotBottom - plotTop;
  const axisY = plotBottom + 4;

  const bands = useMemo<BandBounds[]>(() => {
    let cursor = plotTop;
    return SWIMLANES.map((lane) => {
      const h = plotHeight * lane.weight;
      const top = cursor;
      const bottom = cursor + h;
      cursor = bottom;
      return {
        id: lane.id,
        top,
        bottom,
        center: (top + bottom) / 2,
        labelKo: lane.labelKo,
        labelEn: lane.labelEn,
      };
    });
  }, [plotTop, plotHeight]);

  const boundaryNorm = getChatGptBoundaryX(tierMode);
  const boundaryX =
    boundaryNorm !== null ? plotLeft + boundaryNorm * plotWidth : null;

  const eraSegments = useMemo(() => {
    return index.bundle.eras
      .filter((era) => tierMode === "all" || era.tier === tierMode)
      .map((era, idx) => {
        const x1 = plotLeft + projectTimelineX(era.start_iso, tierMode) * plotWidth;
        const x2 =
          plotLeft + projectTimelineX(era.end_exclusive_iso, tierMode) * plotWidth;
        const width = Math.max(0, x2 - x1);
        return { era, idx, x1, x2, width };
      })
      .filter((seg) => seg.width > 1);
  }, [index.bundle.eras, tierMode, plotLeft, plotWidth]);

  const placedNodes = useMemo<PlacedNode[]>(() => {
    const visibleEvents =
      tierMode === "all"
        ? events
        : events.filter((ev) => ev.era_tier === tierMode);

    const sorted = [...visibleEvents].sort((a, b) => {
      if (a.start_iso !== b.start_iso) return a.start_iso.localeCompare(b.start_iso);
      return a.event_id.localeCompare(b.event_id);
    });

    const baseR = compact ? 3.5 : 4.1;
    const minDist = compact ? 7.6 : 9.2;
    const minDistSq = minDist * minDist;
    const xOffsets = compact
      ? [0, -3, 3, -6, 6, -9, 9]
      : [0, -3.5, 3.5, -7, 7, -10.5, 10.5, -14, 14];
    const byLane: PlacedNode[][] = [[], [], [], []];

    for (const ev of sorted) {
      const laneIdx = getLaneIndex(ev.event_type);
      const band = bands[laneIdx];
      const rawX = plotLeft + projectTimelineX(ev.start_iso, tierMode) * plotWidth;
      const yPad = baseR + 2.5;
      const minY = band.top + yPad;
      const maxY = band.bottom - yPad;
      const laneNodes = byLane[laneIdx];

      // Build deterministic symmetric vertical candidates around band center
      const step = compact ? 2.8 : 3.2;
      const candidates: number[] = [band.center];
      for (let k = 1; k <= 24; k += 1) {
        const up = band.center - k * step;
        const down = band.center + k * step;
        if (up >= minY) candidates.push(up);
        if (down <= maxY) candidates.push(down);
      }

      const isValidX = (cx: number) => {
        if (tierMode === "all" && boundaryX !== null) {
          if (ev.era_tier === "before_chatgpt" && cx > boundaryX - baseR - 1) {
            return false;
          }
          if (ev.era_tier === "after_chatgpt" && cx < boundaryX + baseR + 1) {
            return false;
          }
        }
        return true;
      };

      let chosenX = rawX;
      let chosenY = band.center;
      let foundClear = false;

      for (const dxOff of xOffsets) {
        const cx = Math.max(plotLeft + baseR, Math.min(plotRight - baseR, rawX + dxOff));
        if (!isValidX(cx)) continue;
        const nearby = laneNodes.filter((n) => Math.abs(n.x - cx) < minDist + 1);
        for (const cy of candidates) {
          let collides = false;
          for (const n of nearby) {
            const dx = cx - n.x;
            const dy = cy - n.y;
            if (dx * dx + dy * dy < minDistSq) {
              collides = true;
              break;
            }
          }
          if (!collides) {
            chosenX = cx;
            chosenY = cy;
            foundClear = true;
            break;
          }
        }
        if (foundClear) break;
      }

      if (!foundClear) {
        // Fallback: pick (x, y) maximizing minimum clearance to neighbors
        const nearby = laneNodes.filter((n) => Math.abs(n.x - rawX) < minDist + 16);
        let bestScore = -1;
        let bestX = rawX;
        let bestY = band.center;
        for (const dxOff of xOffsets.slice(0, 5)) {
          const cx = Math.max(plotLeft + baseR, Math.min(plotRight - baseR, rawX + dxOff));
          if (!isValidX(cx)) continue;
          for (const cy of candidates) {
            let nearestSq = Number.POSITIVE_INFINITY;
            for (const n of nearby) {
              const dx = cx - n.x;
              const dy = cy - n.y;
              const dSq = dx * dx + dy * dy;
              if (dSq < nearestSq) nearestSq = dSq;
            }
            if (nearestSq > bestScore) {
              bestScore = nearestSq;
              bestX = cx;
              bestY = cy;
            }
          }
        }
        chosenX = bestX;
        chosenY = bestY;
      }

      const bridges = index.bridgesByChronicleId.get(ev.event_id);
      const hasArk = Boolean(bridges && bridges.length > 0);
      laneNodes.push({
        event: ev,
        x: chosenX,
        y: chosenY,
        r: baseR,
        lane: laneIdx,
        colorVar: EVENT_TYPE_LABELS[ev.event_type].colorVar,
        hasArk,
      });
    }

    return byLane.flat();
  }, [events, tierMode, compact, bands, plotLeft, plotRight, plotWidth, boundaryX, index.bridgesByChronicleId]);

  // Paint hovered and selected nodes last so focus/selection halos sit cleanly on top
  const orderedNodes = useMemo(() => {
    const normal: PlacedNode[] = [];
    const elevated: PlacedNode[] = [];
    for (const node of placedNodes) {
      if (node.event.event_id === selectedEventId || node.event.event_id === hoveredId) {
        elevated.push(node);
      } else {
        normal.push(node);
      }
    }
    elevated.sort((a, b) => {
      const aSel = a.event.event_id === selectedEventId ? 1 : 0;
      const bSel = b.event.event_id === selectedEventId ? 1 : 0;
      return aSel - bSel;
    });
    return [...normal, ...elevated];
  }, [placedNodes, selectedEventId, hoveredId]);

  const activeTicks = useMemo(() => {
    const filtered = AXIS_TICKS.filter(
      (tick) => tierMode === "all" || tick.tier === "both" || tick.tier === tierMode
    );
    return filtered.map((tick) => {
      const x = plotLeft + projectTimelineX(tick.iso, tierMode) * plotWidth;
      let anchor: "start" | "middle" | "end" = "middle";
      let dx = 0;

      if (tick.label === "1943") {
        anchor = "start";
      } else if (tick.label === "2012" && tierMode !== "after_chatgpt") {
        anchor = "end";
        dx = -2;
      } else if (tick.label === "2017" && tierMode !== "after_chatgpt") {
        anchor = "start";
        dx = 2;
      } else if (tick.label === "2022-11") {
        if (tierMode === "after_chatgpt") {
          anchor = compact ? "start" : "end";
          dx = compact ? 0 : -4;
        } else {
          anchor = "end";
          dx = -3;
        }
      } else if (tick.label === "2023") {
        anchor = "start";
        dx = tierMode === "after_chatgpt" && compact ? 28 : 3;
      }

      const hideLabel =
        compact && tierMode === "after_chatgpt" && tick.label === "2023";

      return { ...tick, x, anchor, dx, hideLabel };
    });
  }, [tierMode, plotLeft, plotWidth, compact]);

  const legendCounts = useMemo(() => {
    const counts = new Map<EventType, number>();
    let arkCount = 0;
    for (const node of placedNodes) {
      counts.set(node.event.event_type, (counts.get(node.event.event_type) ?? 0) + 1);
      if (node.hasArk) arkCount += 1;
    }
    return { counts, arkCount };
  }, [placedNodes]);

  const previewEvent = useMemo(() => {
    if (hoveredId) {
      const found = index.eventsById.get(hoveredId);
      if (found) return found;
    }
    if (selectedEventId) {
      const found = index.eventsById.get(selectedEventId);
      if (found) return found;
    }
    return null;
  }, [hoveredId, selectedEventId, index.eventsById]);

  const previewActors = useMemo(() => {
    if (!previewEvent) return [];
    return previewEvent.actor_ids
      .slice(0, 3)
      .map((id) => index.entitiesById.get(id))
      .filter((ent): ent is NonNullable<typeof ent> => Boolean(ent));
  }, [previewEvent, index.entitiesById]);

  const previewHasArk = previewEvent
    ? Boolean(index.bridgesByChronicleId.get(previewEvent.event_id)?.length)
    : false;

  return (
    <div className="chr-card overflow-hidden">
      <div className="w-full overflow-x-auto chr-scroll">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="block h-auto w-full min-w-[680px] select-none"
          role="img"
          aria-label={
            lang === "ko"
              ? `LLM 연대기 2층 인터랙티브 타임라인 (${placedNodes.length}개 사건)`
              : `LLM Chronicle Dual-Tier Interactive Timeline (${placedNodes.length} events)`
          }
        >
          {/* Background frame */}
          <rect x="0" y="0" width={svgWidth} height={svgHeight} fill="var(--surface)" />

          {/* Subtle tier background tint when in "all" mode */}
          {tierMode === "all" && boundaryX !== null && (
            <>
              <rect
                x={plotLeft}
                y={plotTop}
                width={Math.max(0, boundaryX - plotLeft)}
                height={plotHeight}
                fill="var(--surface2)"
                fillOpacity="0.42"
              />
              <rect
                x={boundaryX}
                y={plotTop}
                width={Math.max(0, plotRight - boundaryX)}
                height={plotHeight}
                fill="var(--accent-soft)"
                fillOpacity="0.24"
              />
            </>
          )}

          {/* Swimlane alternating stripes & horizontal guides */}
          {bands.map((band, idx) => (
            <g key={band.id}>
              {idx % 2 === 1 && (
                <rect
                  x={plotLeft}
                  y={band.top}
                  width={plotWidth}
                  height={band.bottom - band.top}
                  fill="var(--surface2)"
                  fillOpacity="0.32"
                />
              )}
              <line
                x1={plotLeft}
                y1={band.bottom}
                x2={plotRight}
                y2={band.bottom}
                stroke="var(--border)"
                strokeWidth="0.75"
                strokeOpacity="0.55"
              />
              {!compact && (
                <text
                  x={plotLeft - 10}
                  y={band.center + 3.5}
                  textAnchor="end"
                  fontSize="10.5"
                  fontWeight="600"
                  fill="var(--muted)"
                >
                  {lang === "ko" ? band.labelKo : band.labelEn}
                </text>
              )}
            </g>
          ))}

          {/* Top Era Ribbon Bands */}
          <g aria-label={lang === "ko" ? "시대 구간 리본" : "Era ribbon bands"}>
            {eraSegments.map(({ era, idx, x1, width }) => {
              const meta = ERA_SHORT_CODE[era.id] ?? { code: era.id, span: "" };
              const fullName = lang === "ko" ? era.name_ko : era.name_en;
              const isBefore = era.tier === "before_chatgpt";
              const fillColor = isBefore
                ? idx % 2 === 0
                  ? "var(--surface2)"
                  : "var(--bg)"
                : idx % 2 === 0
                  ? "var(--accent-soft)"
                  : "var(--surface2)";
              const clickable = Boolean(onSelectEra);

              return (
                <g
                  key={era.id}
                  role={clickable ? "button" : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  aria-label={fullName}
                  style={{ cursor: clickable ? "pointer" : "default" }}
                  onClick={() => onSelectEra?.(era.id)}
                  onKeyDown={(e) => {
                    if (clickable && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      onSelectEra?.(era.id);
                    }
                  }}
                >
                  <title>{fullName}</title>
                  <rect
                    x={x1 + 0.5}
                    y={ribbonTop}
                    width={Math.max(2, width - 1)}
                    height={ribbonHeight}
                    rx={4}
                    fill={fillColor}
                    stroke="var(--border)"
                    strokeWidth="0.9"
                  />
                  {width >= 96 ? (
                    <text
                      x={x1 + width / 2}
                      y={ribbonTop + ribbonHeight / 2 + 3.5}
                      textAnchor="middle"
                      fontSize={compact ? "9.5" : "10.5"}
                      fontWeight="700"
                      fill={isBefore ? "var(--muted)" : "var(--accent)"}
                    >
                      {meta.code} · {meta.span}
                    </text>
                  ) : width >= 26 ? (
                    <text
                      x={x1 + width / 2}
                      y={ribbonTop + ribbonHeight / 2 + 3.5}
                      textAnchor="middle"
                      fontSize={compact ? "9" : "10"}
                      fontWeight="700"
                      fill={isBefore ? "var(--muted)" : "var(--accent)"}
                    >
                      {meta.code}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>

          {/* Vertical Year Gridlines */}
          {activeTicks.map((tick) => (
            <line
              key={`grid-${tick.iso}`}
              x1={tick.x}
              y1={plotTop}
              x2={tick.x}
              y2={plotBottom}
              stroke="var(--border)"
              strokeWidth={tick.highlight ? "0" : "0.75"}
              strokeDasharray="2 3"
              strokeOpacity="0.45"
            />
          ))}

          {/* Prominent ChatGPT Shock Divider (2022-11-30) */}
          {boundaryX !== null && (
            <g aria-label={ui.chatgptShock}>
              <line
                x1={boundaryX}
                y1={ribbonTop}
                x2={boundaryX}
                y2={axisY + 4}
                stroke="var(--warn)"
                strokeWidth={tierMode === "all" ? "2" : "1.5"}
                strokeDasharray="5 4"
              />
              {tierMode === "all" && !compact && (
                <g transform={`translate(${boundaryX}, ${plotTop - 10})`}>
                  <rect
                    x="-76"
                    y="-9"
                    width="152"
                    height="17"
                    rx="8.5"
                    fill="var(--surface)"
                    stroke="var(--warn)"
                    strokeWidth="1.2"
                  />
                  <text
                    x="0"
                    y="3"
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fill="var(--warn)"
                  >
                    {ui.chatgptShock}
                  </text>
                </g>
              )}
              {tierMode === "all" && compact && (
                <text
                  x={boundaryX + 4}
                  y={plotTop + 10}
                  textAnchor="start"
                  fontSize="8.5"
                  fontWeight="700"
                  fill="var(--warn)"
                >
                  ChatGPT 2022-11-30
                </text>
              )}
            </g>
          )}

          {/* Event Nodes */}
          <g aria-label={lang === "ko" ? "연대기 사건 노드" : "Chronicle event nodes"}>
            {orderedNodes.map((node) => {
              const ev = node.event;
              const isSelected = ev.event_id === selectedEventId;
              const isHovered = ev.event_id === hoveredId;
              const dateLabel = formatCalendarDate(ev.date_value, ev.date_precision, lang);
              const title = getEventTitle(ev, lang);

              return (
                <g
                  key={ev.event_id}
                  transform={`translate(${node.x.toFixed(2)}, ${node.y.toFixed(2)})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${dateLabel} — ${title}`}
                  aria-pressed={isSelected}
                  style={{ cursor: "pointer", outline: "none" }}
                  onClick={() => onSelectEvent(ev.event_id)}
                  onMouseEnter={() => setHoveredId(ev.event_id)}
                  onMouseLeave={() =>
                    setHoveredId((prev) => (prev === ev.event_id ? null : prev))
                  }
                  onFocus={() => setHoveredId(ev.event_id)}
                  onBlur={() =>
                    setHoveredId((prev) => (prev === ev.event_id ? null : prev))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectEvent(ev.event_id);
                    }
                  }}
                >
                  <title>{`${dateLabel} · ${title}`}</title>
                  {/* Generous invisible hit zone */}
                  <circle r={compact ? 7 : 8.5} fill="transparent" />

                  {/* Selected bold halo */}
                  {isSelected && (
                    <>
                      <circle
                        r={node.r + 6}
                        fill={node.colorVar}
                        fillOpacity="0.22"
                      />
                      <circle
                        r={node.r + 3.4}
                        fill="none"
                        stroke="var(--text)"
                        strokeWidth="1.8"
                      />
                    </>
                  )}

                  {/* Hover / Focus highlight ring */}
                  {!isSelected && isHovered && (
                    <circle
                      r={node.r + 3.2}
                      fill="none"
                      stroke={node.colorVar}
                      strokeWidth="1.6"
                    />
                  )}

                  {/* Subtle ARK-linked ring */}
                  {node.hasArk && (
                    <circle
                      r={node.r + 2.1}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="1.35"
                    />
                  )}

                  {/* Event node dot */}
                  <circle
                    r={isSelected ? node.r + 1.1 : isHovered ? node.r + 0.7 : node.r}
                    fill={node.colorVar}
                    stroke="var(--surface)"
                    strokeWidth="1.15"
                  />
                </g>
              );
            })}
          </g>

          {/* Bottom Axis & Year Ticks */}
          <g aria-label={lang === "ko" ? "연도 축" : "Year axis"}>
            <line
              x1={plotLeft}
              y1={axisY}
              x2={plotRight}
              y2={axisY}
              stroke="var(--border)"
              strokeWidth="1.2"
            />
            {activeTicks.map((tick) => (
              <g key={tick.iso} transform={`translate(${tick.x.toFixed(2)}, ${axisY})`}>
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2={tick.highlight ? 7 : 5}
                  stroke={tick.highlight ? "var(--warn)" : "var(--muted)"}
                  strokeWidth={tick.highlight ? "1.6" : "1"}
                />
                {!tick.hideLabel && (
                  <text
                    x={tick.dx}
                    y={compact ? 18 : 19}
                    textAnchor={tick.anchor}
                    fontSize={compact ? "9.5" : "10.5"}
                    fontWeight={tick.highlight ? "700" : "600"}
                    fontFamily="var(--chr-font-mono)"
                    fill={tick.highlight ? "var(--warn)" : "var(--muted)"}
                  >
                    {tick.label}
                  </text>
                )}
              </g>
            ))}
          </g>
        </svg>
      </div>

      {/* Hover / Focus / Selection Preview Bar */}
      <div
        className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 border-t px-3.5 py-2 text-xs"
        style={{
          backgroundColor: "var(--surface2)",
          borderColor: "var(--border)",
        }}
      >
        {previewEvent ? (
          <>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: EVENT_TYPE_LABELS[previewEvent.event_type].colorVar,
                }}
                aria-hidden="true"
              />
              <span
                className="shrink-0 font-mono font-semibold"
                style={{ color: "var(--text)" }}
              >
                {formatCalendarDate(
                  previewEvent.date_value,
                  previewEvent.date_precision,
                  lang
                )}
              </span>
              <span
                className="chr-pill shrink-0 text-[10px]"
                style={{
                  backgroundColor: "var(--surface)",
                  color: "var(--muted)",
                  border: "1px solid var(--border)",
                }}
              >
                {DATE_ROLE_LABELS[previewEvent.date_role]?.[lang] ?? previewEvent.date_role}
              </span>
              <span
                className="truncate font-semibold"
                style={{ color: "var(--text)" }}
                title={getEventTitle(previewEvent, lang)}
              >
                {getEventTitle(previewEvent, lang)}
              </span>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {previewActors.map((actor) => (
                <span
                  key={actor.entity_id}
                  className="chr-pill text-[10px]"
                  style={{
                    backgroundColor: "var(--surface)",
                    color: "var(--muted)",
                    border: "1px solid var(--border)",
                  }}
                >
                  {getEntityDisplayName(actor, lang)}
                </span>
              ))}
              {previewHasArk && (
                <span
                  className="chr-pill text-[10px]"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  Model Ark ↗
                </span>
              )}
            </div>
          </>
        ) : (
          <div
            className="flex w-full flex-wrap items-center justify-between gap-2"
            style={{ color: "var(--muted)" }}
          >
            <span>
              {lang === "ko"
                ? "노드에 마우스를 올리거나 클릭/키보드(Enter)로 사건 상세와 1차 출처를 확인하세요."
                : "Hover, focus, or click any node (Enter/Space) to inspect verified details and primary sources."}
            </span>
            <span className="font-mono text-[11px]">
              {placedNodes.length} {ui.eventsShown}
            </span>
          </div>
        )}
      </div>

      {/* Compact Color Legend (full mode) */}
      {!compact && (
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t px-3.5 py-2 text-[11px]"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
            color: "var(--muted)",
          }}
        >
          {EVENT_TYPE_ORDER.map((typeKey) => {
            const count = legendCounts.counts.get(typeKey) ?? 0;
            if (count === 0) return null;
            const meta = EVENT_TYPE_LABELS[typeKey];
            return (
              <span key={typeKey} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: meta.colorVar }}
                  aria-hidden="true"
                />
                <span>{meta[lang]}</span>
                <span className="font-mono opacity-70">{count}</span>
              </span>
            );
          })}
          {legendCounts.arkCount > 0 && (
            <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: "var(--accent)" }}>
              <span
                className="inline-block h-3 w-3 rounded-full border-2"
                style={{ borderColor: "var(--accent)" }}
                aria-hidden="true"
              />
              <span>
                {ui.siteArk} ({legendCounts.arkCount})
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
