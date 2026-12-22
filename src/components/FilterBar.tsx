import { useMemo } from "react";
import type { ChronicleIndex, EraTier, EventType, FilterState, Lang } from "@core/types";
import { getEntityDisplayName } from "@core/data";
import { DEFAULT_FILTERS, getTopActors } from "@core/search";
import { EVENT_TYPE_LABELS, TOPIC_LABELS, tUi } from "@i18n/messages";

export type TimelineViewMode = "canvas" | "cards" | "table";

export interface FilterBarProps {
  index: ChronicleIndex;
  lang: Lang;
  filters: FilterState;
  filteredCount: number;
  viewMode: TimelineViewMode;
  onFiltersChange: (next: FilterState) => void;
  onViewModeChange: (m: TimelineViewMode) => void;
}

const EVENT_TYPE_KEYS = Object.keys(EVENT_TYPE_LABELS) as EventType[];

export function FilterBar({
  index,
  lang,
  filters,
  filteredCount,
  viewMode,
  onFiltersChange,
  onViewModeChange,
}: FilterBarProps) {
  const ui = tUi(lang);

  const topActors = useMemo(() => getTopActors(index, 30), [index]);

  const availableTopics = useMemo(() => {
    const topicSet = new Set<string>(Object.keys(TOPIC_LABELS));
    for (const ev of index.bundle.events) {
      for (const topic of ev.topics) {
        topicSet.add(topic);
      }
    }
    return Array.from(topicSet);
  }, [index]);

  const visibleEras = useMemo(() => {
    if (filters.tier === "all") return index.bundle.eras;
    return index.bundle.eras.filter((era) => era.tier === filters.tier);
  }, [index.bundle.eras, filters.tier]);

  const selectedExtraActor = useMemo(() => {
    if (!filters.actorId) return null;
    if (topActors.some((item) => item.entity.entity_id === filters.actorId)) return null;
    return index.entitiesById.get(filters.actorId) ?? null;
  }, [filters.actorId, topActors, index.entitiesById]);

  const isFiltered =
    filters.query.trim() !== "" ||
    filters.tier !== DEFAULT_FILTERS.tier ||
    filters.eraId !== DEFAULT_FILTERS.eraId ||
    filters.eventType !== DEFAULT_FILTERS.eventType ||
    filters.topic !== DEFAULT_FILTERS.topic ||
    filters.actorId !== DEFAULT_FILTERS.actorId ||
    filters.arkOnly !== DEFAULT_FILTERS.arkOnly;

  const handleTierChange = (nextTier: "all" | EraTier) => {
    let nextEraId = filters.eraId;
    if (nextTier !== "all" && nextEraId) {
      const match = index.bundle.eras.find((e) => e.id === nextEraId);
      if (match && match.tier !== nextTier) {
        nextEraId = "";
      }
    }
    onFiltersChange({ ...filters, tier: nextTier, eraId: nextEraId });
  };

  const handleReset = () => {
    onFiltersChange({ ...DEFAULT_FILTERS });
  };

  const tierOptions: ReadonlyArray<{ value: "all" | EraTier; label: string }> = [
    { value: "all", label: ui.tierAll },
    { value: "before_chatgpt", label: ui.tierBefore },
    { value: "after_chatgpt", label: ui.tierAfter },
  ];

  const viewOptions: ReadonlyArray<{ value: TimelineViewMode; label: string }> = [
    { value: "canvas", label: ui.viewCanvas },
    { value: "cards", label: ui.viewCards },
    { value: "table", label: ui.viewTable },
  ];

  return (
    <section
      aria-label={lang === "ko" ? "타임라인 필터 및 보기 제어" : "Timeline filters and view controls"}
      className="chr-card flex flex-col gap-3 p-3.5 sm:p-4"
    >
      {/* Row 1: Dual-tier segmented control + View mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label={lang === "ko" ? "시대 2층 필터" : "Dual-tier era filter"}
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border p-1"
          style={{
            backgroundColor: "var(--surface2)",
            borderColor: "var(--border)",
          }}
        >
          {tierOptions.map((opt) => {
            const active = filters.tier === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => handleTierChange(opt.value)}
                className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: active ? "var(--accent)" : "transparent",
                  color: active ? "var(--on-accent)" : "var(--text)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label={lang === "ko" ? "표시 형식" : "Display mode"}
          className="inline-flex items-center gap-1 rounded-lg border p-1"
          style={{
            backgroundColor: "var(--surface2)",
            borderColor: "var(--border)",
          }}
        >
          {viewOptions.map((opt) => {
            const active = viewMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onViewModeChange(opt.value)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: active ? "var(--surface)" : "transparent",
                  color: active ? "var(--accent)" : "var(--muted)",
                  boxShadow: active ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                }}
              >
                {opt.value === "canvas" && (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <line x1="2" y1="18" x2="22" y2="18" stroke="currentColor" strokeWidth="2" />
                    <circle cx="6" cy="11" r="2.2" fill="currentColor" />
                    <circle cx="13" cy="7" r="2.2" fill="currentColor" />
                    <circle cx="19" cy="12" r="2.2" fill="currentColor" />
                  </svg>
                )}
                {opt.value === "cards" && (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="3" y="4" width="8" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
                    <rect x="13" y="4" width="8" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
                    <rect x="3" y="13" width="8" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
                    <rect x="13" y="13" width="8" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
                  </svg>
                )}
                {opt.value === "table" && (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <line x1="3" y1="6" x2="21" y2="6" stroke="currentColor" strokeWidth="1.8" />
                    <line x1="3" y1="12" x2="21" y2="12" stroke="currentColor" strokeWidth="1.8" />
                    <line x1="3" y1="18" x2="21" y2="18" stroke="currentColor" strokeWidth="1.8" />
                  </svg>
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 2: Search input + Era / EventType / Topic / Top Actor dropdowns */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12">
        {/* Search input */}
        <div className="relative sm:col-span-2 lg:col-span-4">
          <label htmlFor="chr-filter-search" className="sr-only">
            {ui.searchPlaceholder}
          </label>
          <span
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
            style={{ color: "var(--muted)" }}
            aria-hidden="true"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
              <line x1="16.65" y1="16.65" x2="21" y2="21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </span>
          <input
            id="chr-filter-search"
            type="search"
            value={filters.query}
            onChange={(e) => onFiltersChange({ ...filters, query: e.target.value })}
            placeholder={ui.searchPlaceholder}
            className="w-full rounded-lg border py-1.5 pr-3 pl-8 text-sm outline-none focus-visible:ring-2"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          />
        </div>

        {/* Era select */}
        <div className="lg:col-span-2">
          <label htmlFor="chr-filter-era" className="sr-only">
            {ui.allEras}
          </label>
          <select
            id="chr-filter-era"
            value={filters.eraId}
            onChange={(e) => onFiltersChange({ ...filters, eraId: e.target.value })}
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium outline-none sm:text-sm"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          >
            <option value="">{ui.allEras}</option>
            {visibleEras.map((era) => (
              <option key={era.id} value={era.id}>
                {lang === "ko" ? era.name_ko : era.name_en}
              </option>
            ))}
          </select>
        </div>

        {/* EventType select */}
        <div className="lg:col-span-2">
          <label htmlFor="chr-filter-type" className="sr-only">
            {ui.allTypes}
          </label>
          <select
            id="chr-filter-type"
            value={filters.eventType}
            onChange={(e) => onFiltersChange({ ...filters, eventType: e.target.value })}
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium outline-none sm:text-sm"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          >
            <option value="">{ui.allTypes}</option>
            {EVENT_TYPE_KEYS.map((key) => (
              <option key={key} value={key}>
                {EVENT_TYPE_LABELS[key][lang]}
              </option>
            ))}
          </select>
        </div>

        {/* Topic select */}
        <div className="lg:col-span-2">
          <label htmlFor="chr-filter-topic" className="sr-only">
            {ui.allTopics}
          </label>
          <select
            id="chr-filter-topic"
            value={filters.topic}
            onChange={(e) => onFiltersChange({ ...filters, topic: e.target.value })}
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium outline-none sm:text-sm"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          >
            <option value="">{ui.allTopics}</option>
            {availableTopics.map((topicKey) => (
              <option key={topicKey} value={topicKey}>
                {TOPIC_LABELS[topicKey]?.[lang] ?? topicKey}
              </option>
            ))}
          </select>
        </div>

        {/* Top Actor select */}
        <div className="lg:col-span-2">
          <label htmlFor="chr-filter-actor" className="sr-only">
            {ui.allActors}
          </label>
          <select
            id="chr-filter-actor"
            value={filters.actorId}
            onChange={(e) => onFiltersChange({ ...filters, actorId: e.target.value })}
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium outline-none sm:text-sm"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          >
            <option value="">{ui.allActors}</option>
            {selectedExtraActor && (
              <option value={selectedExtraActor.entity_id}>
                {getEntityDisplayName(selectedExtraActor, lang)}
              </option>
            )}
            {topActors.map(({ entity, count }) => (
              <option key={entity.entity_id} value={entity.entity_id}>
                {getEntityDisplayName(entity, lang)} ({count})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 3: Model Ark toggle + Result counter + Reset button */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={filters.arkOnly}
            onClick={() => onFiltersChange({ ...filters, arkOnly: !filters.arkOnly })}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 font-semibold transition-colors"
            style={{
              backgroundColor: filters.arkOnly ? "var(--accent-soft)" : "var(--surface2)",
              borderColor: filters.arkOnly ? "var(--accent)" : "var(--border)",
              color: filters.arkOnly ? "var(--accent)" : "var(--text)",
            }}
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: filters.arkOnly ? "var(--accent)" : "var(--muted)",
              }}
              aria-hidden="true"
            />
            <span>{ui.arkOnly}</span>
          </button>

          <span
            aria-live="polite"
            className="font-mono font-semibold"
            style={{ color: "var(--muted)" }}
          >
            {ui.eventsShown}:{" "}
            <strong style={{ color: "var(--text)" }}>{filteredCount}</strong>
            <span className="opacity-70"> / {index.bundle.events.length}</span>
          </span>
        </div>

        <button
          type="button"
          disabled={!isFiltered}
          onClick={handleReset}
          className="cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-45"
          style={{
            backgroundColor: isFiltered ? "var(--surface2)" : "transparent",
            borderColor: "var(--border)",
            color: "var(--text)",
          }}
        >
          {ui.resetFilters}
        </button>
      </div>
    </section>
  );
}
