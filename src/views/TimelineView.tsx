import { useMemo, useState } from "react";
import type {
  ChronicleBridge,
  ChronicleEvent,
  ChronicleIndex,
  EraMeta,
  FilterState,
  Lang,
} from "@core/types";
import { formatCalendarDate } from "@core/calendar";
import { getEntityDisplayName, getEventTitle } from "@core/data";
import { buildArkUrl } from "@core/router";
import { DEFAULT_FILTERS, filterEvents } from "@core/search";
import {
  DATE_ROLE_LABELS,
  EVENT_TYPE_LABELS,
  TOPIC_LABELS,
  tUi,
} from "@i18n/messages";
import { FilterBar } from "@components/FilterBar";
import { DualTierTimelineSvg } from "@components/DualTierTimelineSvg";

export type TimelineViewMode = "canvas" | "cards" | "table";
type SortDirection = "asc" | "desc";

export interface TimelineViewProps {
  index: ChronicleIndex;
  lang: Lang;
  filters: FilterState;
  selectedEventId: string | null;
  onFiltersChange: (f: FilterState) => void;
  onSelectEvent: (id: string) => void;
  onSelectEntity: (id: string) => void;
}

interface EventDerivedMeta {
  claimCount: number;
  sourceCount: number;
  bridges: ChronicleBridge[];
}

const ERA_SHORT_LABELS: Record<string, string> = {
  "pre-g0": "G0",
  "pre-g1": "G1",
  "main-y0": "Y0",
  "main-y1": "Y1",
  "main-y2": "Y2",
  "main-y3": "Y3",
  "main-y4": "Y4",
};

function compareChronological(a: ChronicleEvent, b: ChronicleEvent): number {
  const isoCmp = a.start_iso.localeCompare(b.start_iso);
  if (isoCmp !== 0) return isoCmp;
  return a.event_id.localeCompare(b.event_id);
}

function getEraSpanLabel(era: EraMeta): string {
  const start = era.start_iso.slice(0, 7);
  const endYear = era.end_exclusive_iso.slice(0, 7);
  return `${start} – ${endYear}`;
}

export function TimelineView({
  index,
  lang,
  filters,
  selectedEventId,
  onFiltersChange,
  onSelectEvent,
  onSelectEntity,
}: TimelineViewProps) {
  const ui = tUi(lang);
  const [viewMode, setViewMode] = useState<TimelineViewMode>("canvas");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");

  const eraMap = useMemo(() => {
    const map = new Map<string, EraMeta>();
    for (const era of index.bundle.eras) {
      map.set(era.id, era);
    }
    return map;
  }, [index]);

  const filteredEvents = useMemo(() => {
    const raw = filterEvents(index, filters);
    return [...raw].sort(compareChronological);
  }, [index, filters]);

  const eventMetaMap = useMemo(() => {
    const map = new Map<string, EventDerivedMeta>();
    for (const ev of filteredEvents) {
      const claims = index.claimsByEventId.get(ev.event_id) ?? [];
      const sourceIds = new Set<string>();
      for (const c of claims) {
        if (c.source_id) sourceIds.add(c.source_id);
      }
      const bridges = index.bridgesByChronicleId.get(ev.event_id) ?? [];
      map.set(ev.event_id, {
        claimCount: claims.length,
        sourceCount: sourceIds.size,
        bridges,
      });
    }
    return map;
  }, [index, filteredEvents]);

  const eraGroups = useMemo(() => {
    const byEra = new Map<string, ChronicleEvent[]>();
    for (const ev of filteredEvents) {
      const list = byEra.get(ev.era_id);
      if (list) {
        list.push(ev);
      } else {
        byEra.set(ev.era_id, [ev]);
      }
    }
    const groups: Array<{ era: EraMeta; events: ChronicleEvent[] }> = [];
    for (const era of index.bundle.eras) {
      const events = byEra.get(era.id);
      if (events && events.length > 0) {
        groups.push({ era, events });
      }
    }
    return groups;
  }, [index, filteredEvents]);

  const tableEvents = useMemo(() => {
    if (sortDir === "asc") return filteredEvents;
    return [...filteredEvents].reverse();
  }, [filteredEvents, sortDir]);

  const handleSelectEra = (eraId: string) => {
    if (!eraId || filters.eraId === eraId) {
      onFiltersChange({ ...filters, eraId: "" });
      return;
    }
    const era = eraMap.get(eraId);
    const nextTier =
      era && filters.tier !== "all" && filters.tier !== era.tier
        ? "all"
        : filters.tier;
    onFiltersChange({ ...filters, eraId, tier: nextTier });
  };

  const hasBeforeGroup = eraGroups.some((g) => g.era.tier === "before_chatgpt");
  const firstAfterGroupId =
    eraGroups.find((g) => g.era.tier === "after_chatgpt")?.era.id ?? null;

  const isYearEraFilter =
    Boolean(filters.eraId) && !eraMap.has(filters.eraId);

  return (
    <div className="space-y-4">
      <FilterBar
        index={index}
        lang={lang}
        filters={filters}
        filteredCount={filteredEvents.length}
        viewMode={viewMode}
        onFiltersChange={onFiltersChange}
        onViewModeChange={setViewMode}
      />

      {isYearEraFilter && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--accent-soft)",
            borderColor: "var(--accent)",
            color: "var(--text)",
          }}
        >
          <span>
            {lang === "ko"
              ? `연도/시대 필터 활성화: ${filters.eraId}`
              : `Active era/year filter: ${filters.eraId}`}
          </span>
          <button
            type="button"
            onClick={() => onFiltersChange({ ...filters, eraId: "" })}
            className="rounded px-2 py-0.5 font-semibold underline cursor-pointer"
            style={{ color: "var(--accent)" }}
          >
            {ui.resetFilters}
          </button>
        </div>
      )}

      {filteredEvents.length === 0 ? (
        <section className="chr-card p-8 text-center space-y-3">
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            {ui.noResults}
          </p>
          <button
            type="button"
            onClick={() => onFiltersChange({ ...DEFAULT_FILTERS })}
            className="inline-flex items-center rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--on-accent)",
            }}
          >
            {ui.resetFilters}
          </button>
        </section>
      ) : viewMode === "canvas" ? (
        <div className="space-y-5">
          <DualTierTimelineSvg
            index={index}
            events={filteredEvents}
            lang={lang}
            tierMode={filters.tier}
            selectedEventId={selectedEventId}
            onSelectEvent={onSelectEvent}
            onSelectEra={handleSelectEra}
          />

          <div className="space-y-5" aria-label={ui.tabTimeline}>
            {eraGroups.map(({ era, events }) => {
              const showBoundaryBanner =
                hasBeforeGroup && era.id === firstAfterGroupId;
              const isEraFocused = filters.eraId === era.id;
              return (
                <div key={era.id} className="space-y-3">
                  {showBoundaryBanner && (
                    <div
                      className="flex items-center gap-3 py-1"
                      role="separator"
                      aria-label={ui.chatgptShock}
                    >
                      <div
                        className="h-px flex-1"
                        style={{ backgroundColor: "var(--warn)" }}
                      />
                      <span
                        className="chr-pill shrink-0"
                        style={{
                          backgroundColor: "var(--b-warn-bg)",
                          color: "var(--b-warn-fg)",
                          border: "1px solid var(--warn)",
                        }}
                      >
                        {ui.chatgptShock}
                      </span>
                      <div
                        className="h-px flex-1"
                        style={{ backgroundColor: "var(--warn)" }}
                      />
                    </div>
                  )}

                  <section className="chr-card overflow-hidden">
                    <header
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b"
                      style={{
                        backgroundColor: "var(--surface2)",
                        borderColor: "var(--border)",
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className="chr-pill font-mono"
                          style={{
                            backgroundColor:
                              era.tier === "after_chatgpt"
                                ? "var(--b-nat-bg)"
                                : "var(--b-custom-bg)",
                            color:
                              era.tier === "after_chatgpt"
                                ? "var(--b-nat-fg)"
                                : "var(--b-custom-fg)",
                          }}
                        >
                          {ERA_SHORT_LABELS[era.id] ?? era.id}
                        </span>
                        <h2
                          className="text-sm sm:text-base font-bold truncate"
                          style={{ color: "var(--text)" }}
                        >
                          {lang === "ko" ? era.name_ko : era.name_en}
                        </h2>
                        <span
                          className="text-xs font-mono"
                          style={{ color: "var(--muted)" }}
                        >
                          {getEraSpanLabel(era)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className="chr-pill font-mono"
                          style={{
                            backgroundColor: "var(--surface)",
                            color: "var(--muted)",
                            border: "1px solid var(--border)",
                          }}
                        >
                          {events.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSelectEra(era.id)}
                          aria-pressed={isEraFocused}
                          className="rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors"
                          style={{
                            backgroundColor: isEraFocused
                              ? "var(--accent)"
                              : "var(--surface)",
                            color: isEraFocused
                              ? "var(--on-accent)"
                              : "var(--text)",
                            borderColor: isEraFocused
                              ? "var(--accent)"
                              : "var(--border)",
                          }}
                        >
                          {isEraFocused
                            ? lang === "ko"
                              ? "시대 해제"
                              : "Clear Era"
                            : lang === "ko"
                              ? "이 시대만"
                              : "Focus Era"}
                        </button>
                      </div>
                    </header>

                    <ul
                      className="divide-y"
                      style={{ borderColor: "var(--border)" }}
                    >
                      {events.map((ev) => {
                        const typeMeta = EVENT_TYPE_LABELS[ev.event_type];
                        const roleMeta = DATE_ROLE_LABELS[ev.date_role];
                        const meta = eventMetaMap.get(ev.event_id);
                        const primaryBridge = meta?.bridges[0] ?? null;
                        const isSelected = selectedEventId === ev.event_id;
                        const visibleActors = ev.actor_ids.slice(0, 3);
                        const extraActors = Math.max(
                          0,
                          ev.actor_ids.length - visibleActors.length
                        );

                        return (
                          <li
                            key={ev.event_id}
                            onClick={() => onSelectEvent(ev.event_id)}
                            className="group flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-4 py-2.5 cursor-pointer transition-colors"
                            style={{
                              backgroundColor: isSelected
                                ? "var(--accent-soft)"
                                : "transparent",
                              borderLeft: `4px solid ${typeMeta.colorVar}`,
                              borderColor: "var(--border)",
                              borderLeftColor: typeMeta.colorVar,
                            }}
                          >
                            <div className="flex items-center gap-2 sm:w-44 shrink-0">
                              <span
                                className="font-mono text-xs font-semibold tabular-nums"
                                style={{ color: "var(--text)" }}
                              >
                                {formatCalendarDate(
                                  ev.date_value,
                                  ev.date_precision,
                                  lang
                                )}
                              </span>
                              {roleMeta && (
                                <span
                                  className="text-[11px]"
                                  style={{ color: "var(--muted)" }}
                                >
                                  {roleMeta[lang]}
                                </span>
                              )}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className="chr-pill shrink-0"
                                  style={{
                                    backgroundColor: "var(--surface2)",
                                    color: typeMeta.colorVar,
                                    border: `1px solid ${typeMeta.colorVar}`,
                                  }}
                                >
                                  {typeMeta[lang]}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectEvent(ev.event_id);
                                  }}
                                  className="text-left text-sm font-semibold hover:underline cursor-pointer"
                                  style={{ color: "var(--text)" }}
                                >
                                  {getEventTitle(ev, lang)}
                                </button>
                              </div>

                              {visibleActors.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {visibleActors.map((actorId) => {
                                    const ent = index.entitiesById.get(actorId);
                                    const label = ent
                                      ? getEntityDisplayName(ent, lang)
                                      : actorId;
                                    return (
                                      <button
                                        key={actorId}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onSelectEntity(actorId);
                                        }}
                                        className="rounded px-1.5 py-0.5 text-[11px] font-medium border hover:underline cursor-pointer"
                                        style={{
                                          backgroundColor: "var(--surface2)",
                                          borderColor: "var(--border)",
                                          color: "var(--muted)",
                                        }}
                                      >
                                        {label}
                                      </button>
                                    );
                                  })}
                                  {extraActors > 0 && (
                                    <span
                                      className="text-[11px] font-mono"
                                      style={{ color: "var(--muted)" }}
                                    >
                                      +{extraActors}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                              <span
                                className="text-[11px] font-mono px-1.5 py-0.5 rounded"
                                style={{
                                  backgroundColor: "var(--surface2)",
                                  color: "var(--muted)",
                                }}
                                title={
                                  lang === "ko"
                                    ? `팩트 ${meta?.claimCount ?? 0}건 · 1차 출처 ${meta?.sourceCount ?? 0}건`
                                    : `${meta?.claimCount ?? 0} claims · ${meta?.sourceCount ?? 0} primary sources`
                                }
                              >
                                {ev.evidence_grade} · {meta?.sourceCount ?? 0}
                                {lang === "ko" ? "출처" : " src"}
                              </span>

                              {primaryBridge && (
                                <a
                                  href={buildArkUrl(
                                    primaryBridge.ark_deeplink,
                                    lang
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="chr-pill hover:opacity-90"
                                  style={{
                                    backgroundColor: "var(--b-ok-bg)",
                                    color: "var(--b-ok-fg)",
                                  }}
                                  title={ui.openInArk}
                                >
                                  ARK ↗
                                </a>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                </div>
              );
            })}
          </div>
        </div>
      ) : viewMode === "cards" ? (
        <section
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
          aria-label={ui.viewCards}
        >
          {filteredEvents.map((ev) => {
            const typeMeta = EVENT_TYPE_LABELS[ev.event_type];
            const roleMeta = DATE_ROLE_LABELS[ev.date_role];
            const era = eraMap.get(ev.era_id);
            const meta = eventMetaMap.get(ev.event_id);
            const primaryBridge = meta?.bridges[0] ?? null;
            const isSelected = selectedEventId === ev.event_id;
            const altTitle = lang === "ko" ? ev.title_en : ev.title_ko;
            const mainTitle = getEventTitle(ev, lang);
            const visibleActors = ev.actor_ids.slice(0, 4);
            const extraActors = Math.max(
              0,
              ev.actor_ids.length - visibleActors.length
            );

            return (
              <article
                key={ev.event_id}
                onClick={() => onSelectEvent(ev.event_id)}
                className="chr-card flex flex-col justify-between p-4 cursor-pointer transition-shadow hover:shadow-md"
                style={{
                  borderTopWidth: "4px",
                  borderTopColor: typeMeta.colorVar,
                  backgroundColor: isSelected
                    ? "var(--accent-soft)"
                    : "var(--surface)",
                  boxShadow: isSelected
                    ? "0 0 0 2px var(--accent)"
                    : undefined,
                }}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="font-mono text-xs font-bold tabular-nums"
                        style={{ color: "var(--text)" }}
                      >
                        {formatCalendarDate(
                          ev.date_value,
                          ev.date_precision,
                          lang
                        )}
                      </span>
                      {roleMeta && (
                        <span
                          className="text-[11px]"
                          style={{ color: "var(--muted)" }}
                        >
                          · {roleMeta[lang]}
                        </span>
                      )}
                    </div>

                    <span
                      className="chr-pill"
                      style={{
                        backgroundColor: "var(--surface2)",
                        color: typeMeta.colorVar,
                        border: `1px solid ${typeMeta.colorVar}`,
                      }}
                    >
                      {typeMeta[lang]}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-sm font-bold leading-snug">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectEvent(ev.event_id);
                        }}
                        className="text-left hover:underline cursor-pointer"
                        style={{ color: "var(--text)" }}
                      >
                        {mainTitle}
                      </button>
                    </h3>
                    {altTitle && altTitle !== mainTitle && (
                      <p
                        className="text-xs leading-snug line-clamp-1"
                        style={{ color: "var(--muted)" }}
                      >
                        {altTitle}
                      </p>
                    )}
                  </div>

                  {visibleActors.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {visibleActors.map((actorId) => {
                        const ent = index.entitiesById.get(actorId);
                        const label = ent
                          ? getEntityDisplayName(ent, lang)
                          : actorId;
                        return (
                          <button
                            key={actorId}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectEntity(actorId);
                            }}
                            className="rounded-md border px-2 py-0.5 text-[11px] font-medium hover:underline cursor-pointer"
                            style={{
                              backgroundColor: "var(--surface2)",
                              borderColor: "var(--border)",
                              color: "var(--text)",
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                      {extraActors > 0 && (
                        <span
                          className="text-[11px] font-mono self-center"
                          style={{ color: "var(--muted)" }}
                        >
                          +{extraActors}
                        </span>
                      )}
                    </div>
                  )}

                  {ev.topics.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {ev.topics.slice(0, 2).map((topic) => (
                        <span
                          key={topic}
                          className="text-[11px] rounded px-1.5 py-0.5"
                          style={{
                            backgroundColor: "var(--surface2)",
                            color: "var(--muted)",
                          }}
                        >
                          #{TOPIC_LABELS[topic]?.[lang] ?? topic}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <footer
                  className="mt-3 pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div
                    className="flex items-center gap-2 font-mono text-[11px]"
                    style={{ color: "var(--muted)" }}
                  >
                    <span title={era ? (lang === "ko" ? era.name_ko : era.name_en) : ev.era_id}>
                      {ERA_SHORT_LABELS[ev.era_id] ?? ev.era_id}
                    </span>
                    <span>·</span>
                    <span>
                      {lang === "ko"
                        ? `팩트 ${meta?.claimCount ?? 0} / 출처 ${meta?.sourceCount ?? 0}`
                        : `${meta?.claimCount ?? 0} claims / ${meta?.sourceCount ?? 0} src`}
                    </span>
                  </div>

                  {primaryBridge ? (
                    <a
                      href={buildArkUrl(primaryBridge.ark_deeplink, lang)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="chr-pill hover:opacity-90"
                      style={{
                        backgroundColor: "var(--b-ok-bg)",
                        color: "var(--b-ok-fg)",
                      }}
                    >
                      Model Ark ↗
                    </a>
                  ) : (
                    <span
                      className="font-mono text-[11px] font-semibold"
                      style={{ color: "var(--muted)" }}
                    >
                      {ev.evidence_grade}
                    </span>
                  )}
                </footer>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="chr-card overflow-hidden" aria-label={ui.viewTable}>
          <div className="overflow-x-auto chr-scroll">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr
                  className="border-b"
                  style={{
                    backgroundColor: "var(--surface2)",
                    borderColor: "var(--border)",
                  }}
                >
                  <th
                    scope="col"
                    aria-sort={sortDir === "asc" ? "ascending" : "descending"}
                    className="px-3 py-2.5 whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSortDir((prev) => (prev === "asc" ? "desc" : "asc"))
                      }
                      className="inline-flex items-center gap-1 font-bold cursor-pointer hover:underline"
                      style={{ color: "var(--text)" }}
                    >
                      <span>{lang === "ko" ? "날짜" : "Date"}</span>
                      <span aria-hidden="true">
                        {sortDir === "asc" ? "↑" : "↓"}
                      </span>
                    </button>
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 whitespace-nowrap font-bold"
                    style={{ color: "var(--text)" }}
                  >
                    {lang === "ko" ? "시대" : "Era"}
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 whitespace-nowrap font-bold"
                    style={{ color: "var(--text)" }}
                  >
                    {lang === "ko" ? "유형" : "Type"}
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 font-bold min-w-[240px]"
                    style={{ color: "var(--text)" }}
                  >
                    {lang === "ko" ? "사건" : "Event"}
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 font-bold min-w-[160px]"
                    style={{ color: "var(--text)" }}
                  >
                    {lang === "ko" ? "주체·랩" : "Actors"}
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 whitespace-nowrap font-bold text-right"
                    style={{ color: "var(--text)" }}
                  >
                    {lang === "ko" ? "출처 / ARK" : "Sources / ARK"}
                  </th>
                </tr>
              </thead>
              <tbody
                className="divide-y"
                style={{ borderColor: "var(--border)" }}
              >
                {tableEvents.map((ev) => {
                  const typeMeta = EVENT_TYPE_LABELS[ev.event_type];
                  const roleMeta = DATE_ROLE_LABELS[ev.date_role];
                  const era = eraMap.get(ev.era_id);
                  const meta = eventMetaMap.get(ev.event_id);
                  const primaryBridge = meta?.bridges[0] ?? null;
                  const isSelected = selectedEventId === ev.event_id;
                  const visibleActors = ev.actor_ids.slice(0, 2);
                  const extraActors = Math.max(
                    0,
                    ev.actor_ids.length - visibleActors.length
                  );

                  return (
                    <tr
                      key={ev.event_id}
                      onClick={() => onSelectEvent(ev.event_id)}
                      className="cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isSelected
                          ? "var(--accent-soft)"
                          : "transparent",
                        borderColor: "var(--border)",
                      }}
                    >
                      <td className="px-3 py-2.5 whitespace-nowrap align-top">
                        <div
                          className="font-mono text-xs font-semibold tabular-nums"
                          style={{ color: "var(--text)" }}
                        >
                          {formatCalendarDate(
                            ev.date_value,
                            ev.date_precision,
                            lang
                          )}
                        </div>
                        {roleMeta && (
                          <div
                            className="text-[11px]"
                            style={{ color: "var(--muted)" }}
                          >
                            {roleMeta[lang]}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap align-top">
                        <span
                          className="chr-pill font-mono"
                          title={
                            era
                              ? lang === "ko"
                                ? era.name_ko
                                : era.name_en
                              : ev.era_id
                          }
                          style={{
                            backgroundColor:
                              ev.era_tier === "after_chatgpt"
                                ? "var(--b-nat-bg)"
                                : "var(--b-custom-bg)",
                            color:
                              ev.era_tier === "after_chatgpt"
                                ? "var(--b-nat-fg)"
                                : "var(--b-custom-fg)",
                          }}
                        >
                          {ERA_SHORT_LABELS[ev.era_id] ?? ev.era_id}
                        </span>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap align-top">
                        <span
                          className="chr-pill"
                          style={{
                            backgroundColor: "var(--surface2)",
                            color: typeMeta.colorVar,
                            border: `1px solid ${typeMeta.colorVar}`,
                          }}
                        >
                          {typeMeta[lang]}
                        </span>
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEvent(ev.event_id);
                          }}
                          className="text-left font-semibold hover:underline cursor-pointer"
                          style={{ color: "var(--text)" }}
                        >
                          {getEventTitle(ev, lang)}
                        </button>
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <div className="flex flex-wrap gap-1">
                          {visibleActors.map((actorId) => {
                            const ent = index.entitiesById.get(actorId);
                            const label = ent
                              ? getEntityDisplayName(ent, lang)
                              : actorId;
                            return (
                              <button
                                key={actorId}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectEntity(actorId);
                                }}
                                className="rounded border px-1.5 py-0.5 text-[11px] hover:underline cursor-pointer"
                                style={{
                                  backgroundColor: "var(--surface2)",
                                  borderColor: "var(--border)",
                                  color: "var(--muted)",
                                }}
                              >
                                {label}
                              </button>
                            );
                          })}
                          {extraActors > 0 && (
                            <span
                              className="text-[11px] font-mono self-center"
                              style={{ color: "var(--muted)" }}
                            >
                              +{extraActors}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap text-right align-top">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span
                            className="font-mono text-xs"
                            style={{ color: "var(--muted)" }}
                            title={
                              lang === "ko"
                                ? `팩트 ${meta?.claimCount ?? 0} · 1차 출처 ${meta?.sourceCount ?? 0}`
                                : `${meta?.claimCount ?? 0} claims · ${meta?.sourceCount ?? 0} primary sources`
                            }
                          >
                            {meta?.sourceCount ?? 0}
                            {lang === "ko" ? "출처" : " src"}
                          </span>
                          {primaryBridge && (
                            <a
                              href={buildArkUrl(
                                primaryBridge.ark_deeplink,
                                lang
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="chr-pill hover:opacity-90"
                              style={{
                                backgroundColor: "var(--b-ok-bg)",
                                color: "var(--b-ok-fg)",
                              }}
                            >
                              ARK ↗
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
