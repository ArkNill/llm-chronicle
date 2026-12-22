import { useMemo, useState } from "react";
import type {
  ChronicleBridge,
  ChronicleEntity,
  ChronicleEvent,
  ChronicleIndex,
  Lang,
  RoadmapTrackMeta,
} from "@core/types";
import { formatCalendarDate } from "@core/calendar";
import { getEntityDisplayName, getEventTitle } from "@core/data";
import { buildArkUrl } from "@core/router";
import { getEntitiesForTrack, getEventsForTrack } from "@core/search";
import { DATE_ROLE_LABELS, EVENT_TYPE_LABELS, tUi } from "@i18n/messages";
import { DualTierTimelineSvg } from "@components/DualTierTimelineSvg";

export interface LineageViewProps {
  index: ChronicleIndex;
  lang: Lang;
  selectedTrack: string | null;
  onSelectTrack: (trackId: string | null) => void;
  onSelectEvent: (id: string) => void;
  onSelectEntity: (id: string) => void;
}

const CANONICAL_TRACK_FALLBACK: Array<{
  id: string;
  name_ko: string;
  name_en: string;
}> = [
  {
    id: "attn",
    name_ko: "어텐션 & 장문맥 메모리",
    name_en: "Attention & Long-Context Memory",
  },
  {
    id: "moe",
    name_ko: "희소 MoE & 라우팅",
    name_en: "Sparse MoE & Routing",
  },
  {
    id: "spec",
    name_ko: "투기적 디코딩 & MTP",
    name_en: "Speculative Decoding & MTP",
  },
  {
    id: "engine",
    name_ko: "추론 엔진 & 커널",
    name_en: "Inference Engines & Kernels",
  },
  {
    id: "frontier_domains",
    name_ko: "멀티모달·에이전트·월드모델",
    name_en: "Multimodal, Agents & World Models",
  },
];

const TRACK_ACCENT_VAR: Record<string, string> = {
  attn: "var(--c-paper)",
  moe: "var(--c-model)",
  spec: "var(--c-funding)",
  engine: "var(--c-hw)",
  frontier_domains: "var(--c-product)",
};

function getBridgeTrackList(bridge: ChronicleBridge): string[] {
  if (bridge.ark_roadmap_tracks && bridge.ark_roadmap_tracks.length > 0) {
    return bridge.ark_roadmap_tracks;
  }
  return bridge.ark_roadmap_track ? [bridge.ark_roadmap_track] : [];
}

function getEntityFamilyId(
  entity: ChronicleEntity,
  bridge: ChronicleBridge | null
): string | null {
  if (bridge?.ark_family_id) return bridge.ark_family_id;
  const raw = entity.external_ids?.ark_family_id;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function getEntityTracks(
  entity: ChronicleEntity,
  bridges: ChronicleBridge[]
): string[] {
  const set = new Set<string>();
  for (const br of bridges) {
    for (const t of getBridgeTrackList(br)) {
      set.add(t);
    }
  }
  const extTracks = entity.external_ids?.ark_roadmap_tracks;
  if (Array.isArray(extTracks)) {
    for (const item of extTracks) {
      if (typeof item === "string" && item.trim()) set.add(item.trim());
    }
  }
  return [...set];
}

function compareEventsChronological(
  a: ChronicleEvent,
  b: ChronicleEvent
): number {
  const cmp = a.start_iso.localeCompare(b.start_iso);
  if (cmp !== 0) return cmp;
  return a.event_id.localeCompare(b.event_id);
}

function resolveFallbackEntitiesForTrack(
  index: ChronicleIndex,
  trackId: string
): ChronicleEntity[] {
  const fromSearch = getEntitiesForTrack(index, trackId);
  if (fromSearch.length > 0) return fromSearch;

  const seen = new Set<string>();
  const out: ChronicleEntity[] = [];
  for (const br of index.bundle.bridges) {
    if (br.chronicle_kind !== "architecture") continue;
    const tracks = getBridgeTrackList(br);
    if (tracks.includes(trackId) || br.ark_family_id === trackId) {
      const ent = index.entitiesById.get(br.chronicle_id);
      if (ent && !seen.has(ent.entity_id)) {
        seen.add(ent.entity_id);
        out.push(ent);
      }
    }
  }
  return out;
}

function resolveFallbackEventsForTrack(
  index: ChronicleIndex,
  trackId: string,
  trackEntities: ChronicleEntity[]
): ChronicleEvent[] {
  const fromSearch = getEventsForTrack(index, trackId);
  if (fromSearch.length > 0) {
    return [...fromSearch].sort(compareEventsChronological);
  }

  const seen = new Set<string>();
  const out: ChronicleEvent[] = [];
  const familyIds = new Set<string>();

  for (const ent of trackEntities) {
    const evs = index.eventsByEntityId.get(ent.entity_id) ?? [];
    for (const ev of evs) {
      if (!seen.has(ev.event_id)) {
        seen.add(ev.event_id);
        out.push(ev);
      }
    }
    const brs = index.bridgesByChronicleId.get(ent.entity_id) ?? [];
    for (const br of brs) {
      if (br.ark_family_id) familyIds.add(br.ark_family_id);
    }
  }

  for (const br of index.bundle.bridges) {
    if (br.chronicle_kind !== "event") continue;
    const tracks = getBridgeTrackList(br);
    const matchesTrack = tracks.includes(trackId);
    const matchesFamily =
      (br.ark_family_id !== null && familyIds.has(br.ark_family_id)) ||
      br.ark_family_id === trackId;
    if (matchesTrack || matchesFamily) {
      const ev = index.eventsById.get(br.chronicle_id);
      if (ev && !seen.has(ev.event_id)) {
        seen.add(ev.event_id);
        out.push(ev);
      }
    }
  }

  return out.sort(compareEventsChronological);
}

export function LineageView({
  index,
  lang,
  selectedTrack,
  onSelectTrack,
  onSelectEvent,
  onSelectEntity,
}: LineageViewProps) {
  const ui = tUi(lang);
  const [showAllFamilies, setShowAllFamilies] = useState(false);

  const tracks = useMemo<RoadmapTrackMeta[]>(() => {
    if (index.bundle.roadmap_tracks.length > 0) {
      return index.bundle.roadmap_tracks;
    }
    const familiesByTrack = new Map<string, Set<string>>();
    for (const br of index.bundle.bridges) {
      if (br.chronicle_kind !== "architecture" || !br.ark_family_id) continue;
      for (const tid of getBridgeTrackList(br)) {
        const set = familiesByTrack.get(tid) ?? new Set<string>();
        set.add(br.ark_family_id);
        familiesByTrack.set(tid, set);
      }
    }
    return CANONICAL_TRACK_FALLBACK.map((t) => ({
      ...t,
      families: [...(familiesByTrack.get(t.id) ?? [])],
    }));
  }, [index]);

  const trackLabelMap = useMemo(() => {
    const map = new Map<string, RoadmapTrackMeta>();
    for (const tr of tracks) {
      map.set(tr.id, tr);
    }
    return map;
  }, [tracks]);

  const allArchitectureEntities = useMemo(() => {
    return index.bundle.entities
      .filter((e) => e.kind === "architecture")
      .sort((a, b) =>
        getEntityDisplayName(a, lang).localeCompare(
          getEntityDisplayName(b, lang)
        )
      );
  }, [index, lang]);

  const trackSummaries = useMemo(() => {
    return tracks.map((track) => {
      const entities = resolveFallbackEntitiesForTrack(index, track.id);
      const events = resolveFallbackEventsForTrack(index, track.id, entities);
      return {
        track,
        familyCount: entities.length || track.families.length,
        eventCount: events.length,
      };
    });
  }, [index, tracks]);

  const selectionResolution = useMemo(() => {
    const normalized = selectedTrack?.trim().toLowerCase() ?? "";
    if (!normalized) {
      return {
        mode: "default_track" as const,
        activeTrackId: tracks[0]?.id ?? "attn",
        highlightedEntity: null as ChronicleEntity | null,
        highlightedFamilyId: null as string | null,
      };
    }

    const directTrack = tracks.find((t) => t.id.toLowerCase() === normalized);
    if (directTrack) {
      return {
        mode: "track" as const,
        activeTrackId: directTrack.id,
        highlightedEntity: null as ChronicleEntity | null,
        highlightedFamilyId: null as string | null,
      };
    }

    // Match architecture family ID (e.g. deepseek_v4_mla_dsa) or entity_id
    for (const ent of allArchitectureEntities) {
      const bridges = index.bridgesByChronicleId.get(ent.entity_id) ?? [];
      const famId = getEntityFamilyId(ent, bridges[0] ?? null);
      const matchesFam = famId?.toLowerCase() === normalized;
      const matchesEntityId = ent.entity_id.toLowerCase() === normalized;
      const matchesSlug =
        ent.entity_id.replace(/^ent-arch-/, "").toLowerCase() ===
        normalized.replace(/_/g, "-");
      if (matchesFam || matchesEntityId || matchesSlug) {
        const entTracks = getEntityTracks(ent, bridges);
        return {
          mode: "family" as const,
          activeTrackId: entTracks[0] ?? null,
          highlightedEntity: ent,
          highlightedFamilyId: famId ?? ent.entity_id,
        };
      }
    }

    return {
      mode: "default_track" as const,
      activeTrackId: tracks[0]?.id ?? "attn",
      highlightedEntity: null as ChronicleEntity | null,
      highlightedFamilyId: null as string | null,
    };
  }, [selectedTrack, tracks, allArchitectureEntities, index]);

  const isAllMode =
    showAllFamilies &&
    selectionResolution.mode !== "family" &&
    selectedTrack === null;

  const displayedFamilies = useMemo(() => {
    let list: ChronicleEntity[];
    if (isAllMode || selectionResolution.activeTrackId === null) {
      list = allArchitectureEntities;
    } else {
      list = resolveFallbackEntitiesForTrack(
        index,
        selectionResolution.activeTrackId
      );
    }

    const highlighted = selectionResolution.highlightedEntity;
    if (!highlighted) return list;

    const rest = list.filter((e) => e.entity_id !== highlighted.entity_id);
    return [highlighted, ...rest];
  }, [
    isAllMode,
    selectionResolution,
    allArchitectureEntities,
    index,
  ]);

  const trackEvents = useMemo(() => {
    if (selectionResolution.mode === "family" && selectedTrack) {
      const byFamily = getEventsForTrack(index, selectedTrack);
      const byTrack = selectionResolution.activeTrackId
        ? resolveFallbackEventsForTrack(
            index,
            selectionResolution.activeTrackId,
            displayedFamilies
          )
        : [];
      const merged = new Map<string, ChronicleEvent>();
      for (const ev of byFamily) merged.set(ev.event_id, ev);
      if (selectionResolution.highlightedEntity) {
        const entEvents =
          index.eventsByEntityId.get(
            selectionResolution.highlightedEntity.entity_id
          ) ?? [];
        for (const ev of entEvents) merged.set(ev.event_id, ev);
      }
      for (const ev of byTrack) merged.set(ev.event_id, ev);
      return [...merged.values()].sort(compareEventsChronological);
    }

    if (isAllMode || !selectionResolution.activeTrackId) {
      const merged = new Map<string, ChronicleEvent>();
      for (const tr of tracks) {
        const ents = resolveFallbackEntitiesForTrack(index, tr.id);
        for (const ev of resolveFallbackEventsForTrack(index, tr.id, ents)) {
          merged.set(ev.event_id, ev);
        }
      }
      return [...merged.values()].sort(compareEventsChronological);
    }

    return resolveFallbackEventsForTrack(
      index,
      selectionResolution.activeTrackId,
      displayedFamilies
    );
  }, [
    selectionResolution,
    selectedTrack,
    index,
    displayedFamilies,
    isAllMode,
    tracks,
  ]);

  const activeTrackMeta = selectionResolution.activeTrackId
    ? trackLabelMap.get(selectionResolution.activeTrackId) ?? null
    : null;

  const handleTrackCardClick = (trackId: string) => {
    setShowAllFamilies(false);
    onSelectTrack(trackId);
  };

  const handleShowAllClick = () => {
    setShowAllFamilies(true);
    onSelectTrack(null);
  };

  return (
    <div className="space-y-6">
      <header className="chr-card p-5 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1
              className="text-lg sm:text-xl font-bold tracking-tight"
              style={{ color: "var(--text)" }}
            >
              {ui.lineageHeading}
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
              {ui.lineageSub}
            </p>
          </div>
          <button
            type="button"
            onClick={handleShowAllClick}
            aria-pressed={isAllMode}
            className="rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: isAllMode ? "var(--accent)" : "var(--surface2)",
              color: isAllMode ? "var(--on-accent)" : "var(--text)",
              borderColor: isAllMode ? "var(--accent)" : "var(--border)",
            }}
          >
            {lang === "ko"
              ? `전체 ${allArchitectureEntities.length}개 패밀리`
              : `All ${allArchitectureEntities.length} Families`}
          </button>
        </div>
      </header>

      {/* 5 Model Ark Roadmap Track Selector Cards */}
      <section
        aria-label={lang === "ko" ? "5대 아키텍처 로드맵 트랙" : "5 Roadmap Tracks"}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
      >
        {trackSummaries.map(({ track, familyCount, eventCount }) => {
          const isSelected =
            !isAllMode && selectionResolution.activeTrackId === track.id;
          const accentColor = TRACK_ACCENT_VAR[track.id] ?? "var(--accent)";
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => handleTrackCardClick(track.id)}
              aria-pressed={isSelected}
              className="chr-card p-3.5 text-left flex flex-col justify-between gap-2.5 cursor-pointer transition-all hover:shadow-md"
              style={{
                borderTopWidth: "4px",
                borderTopColor: accentColor,
                backgroundColor: isSelected
                  ? "var(--accent-soft)"
                  : "var(--surface)",
                boxShadow: isSelected
                  ? "0 0 0 2px var(--accent)"
                  : undefined,
              }}
            >
              <div className="space-y-1">
                <span
                  className="chr-pill font-mono text-[11px]"
                  style={{
                    backgroundColor: "var(--surface2)",
                    color: accentColor,
                    border: `1px solid ${accentColor}`,
                  }}
                >
                  {track.id}
                </span>
                <div
                  className="text-sm font-bold leading-snug"
                  style={{ color: "var(--text)" }}
                >
                  {lang === "ko" ? track.name_ko : track.name_en}
                </div>
              </div>

              <div
                className="flex items-center justify-between gap-2 pt-2 border-t text-[11px] font-mono"
                style={{ borderColor: "var(--border)", color: "var(--muted)" }}
              >
                <span>
                  {familyCount}
                  {lang === "ko" ? " 패밀리" : " families"}
                </span>
                <span>
                  {eventCount}
                  {lang === "ko" ? " 사건" : " events"}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Highlighted deep-link family banner */}
      {selectionResolution.highlightedEntity && (
        <div
          className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: "var(--accent-soft)",
            borderColor: "var(--accent)",
          }}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="chr-pill"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--on-accent)",
                }}
              >
                {lang === "ko" ? "선택된 아키텍처 패밀리" : "Focused Architecture Family"}
              </span>
              {selectionResolution.highlightedFamilyId && (
                <code
                  className="text-xs font-mono px-1.5 py-0.5 rounded"
                  style={{
                    backgroundColor: "var(--surface)",
                    color: "var(--text)",
                  }}
                >
                  {selectionResolution.highlightedFamilyId}
                </code>
              )}
            </div>
            <p
              className="text-sm font-bold"
              style={{ color: "var(--text)" }}
            >
              {getEntityDisplayName(selectionResolution.highlightedEntity, lang)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onSelectEntity(selectionResolution.highlightedEntity!.entity_id)
              }
              className="rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            >
              {lang === "ko" ? "위키 상세" : "Wiki Profile"}
            </button>
            {selectionResolution.activeTrackId && (
              <button
                type="button"
                onClick={() => onSelectTrack(selectionResolution.activeTrackId)}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--on-accent)",
                }}
              >
                {lang === "ko" ? "트랙 전체 보기" : "View Full Track"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Architecture Family Cards Grid */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            className="text-base font-bold"
            style={{ color: "var(--text)" }}
          >
            {isAllMode || !activeTrackMeta
              ? lang === "ko"
                ? `전체 아키텍처 패밀리 (${displayedFamilies.length})`
                : `All Architecture Families (${displayedFamilies.length})`
              : `${lang === "ko" ? activeTrackMeta.name_ko : activeTrackMeta.name_en} (${displayedFamilies.length})`}
          </h2>
          <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
            0-Copy Shared IDs ↔ Open-Weight Model Ark
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {displayedFamilies.map((entity) => {
            const bridges = index.bridgesByChronicleId.get(entity.entity_id) ?? [];
            const primaryBridge = bridges[0] ?? null;
            const familyId = getEntityFamilyId(entity, primaryBridge);
            const entityTracks = getEntityTracks(entity, bridges);
            const linkedEvents = index.eventsByEntityId.get(entity.entity_id) ?? [];
            const isHighlighted =
              selectionResolution.highlightedEntity?.entity_id ===
              entity.entity_id;

            return (
              <article
                key={entity.entity_id}
                className="chr-card p-4 flex flex-col justify-between gap-3 transition-shadow hover:shadow-md"
                style={{
                  backgroundColor: isHighlighted
                    ? "var(--accent-soft)"
                    : "var(--surface)",
                  borderColor: isHighlighted ? "var(--accent)" : "var(--border)",
                  boxShadow: isHighlighted
                    ? "0 0 0 2px var(--accent)"
                    : undefined,
                }}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3
                      className="text-sm font-bold leading-snug"
                      style={{ color: "var(--text)" }}
                    >
                      {getEntityDisplayName(entity, lang)}
                    </h3>
                    {isHighlighted && (
                      <span
                        className="chr-pill shrink-0"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--on-accent)",
                        }}
                      >
                        {lang === "ko" ? "포커스" : "Focused"}
                      </span>
                    )}
                  </div>

                  {familyId && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <code
                        className="text-[11px] font-mono px-1.5 py-0.5 rounded border"
                        style={{
                          backgroundColor: "var(--surface2)",
                          borderColor: "var(--border)",
                          color: "var(--muted)",
                        }}
                      >
                        {familyId}
                      </code>
                      {entity.valid_from && (
                        <span
                          className="text-[11px] font-mono"
                          style={{ color: "var(--muted)" }}
                        >
                          {entity.valid_from}
                          {entity.valid_to ? `–${entity.valid_to}` : "–"}
                        </span>
                      )}
                    </div>
                  )}

                  {entity.summary_ko && (
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--muted)" }}
                    >
                      {entity.summary_ko}
                    </p>
                  )}

                  {entityTracks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {entityTracks.map((tid) => {
                        const tMeta = trackLabelMap.get(tid);
                        const accentColor =
                          TRACK_ACCENT_VAR[tid] ?? "var(--accent)";
                        return (
                          <button
                            key={tid}
                            type="button"
                            onClick={() => handleTrackCardClick(tid)}
                            className="chr-pill cursor-pointer hover:opacity-85"
                            style={{
                              backgroundColor: "var(--surface2)",
                              color: accentColor,
                              border: `1px solid ${accentColor}`,
                            }}
                            title={
                              tMeta
                                ? lang === "ko"
                                  ? tMeta.name_ko
                                  : tMeta.name_en
                                : tid
                            }
                          >
                            {tMeta
                              ? lang === "ko"
                                ? tMeta.name_ko
                                : tMeta.name_en
                              : tid}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <footer
                  className="pt-2.5 border-t flex flex-wrap items-center justify-between gap-2"
                  style={{ borderColor: "var(--border)" }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectEntity(entity.entity_id)}
                    className="text-xs font-semibold hover:underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    {lang === "ko"
                      ? `위키 · 사건 ${linkedEvents.length}건`
                      : `Wiki · ${linkedEvents.length} events`}
                  </button>

                  {primaryBridge && (
                    <a
                      href={buildArkUrl(primaryBridge.ark_deeplink, lang)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="chr-pill hover:opacity-90"
                      style={{
                        backgroundColor: "var(--b-ok-bg)",
                        color: "var(--b-ok-fg)",
                      }}
                      title={ui.openInArk}
                    >
                      Model Ark ↗
                    </a>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      </section>

      {/* Compact Dual-Tier Timeline & Track-Related Chronological Events */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            className="text-base font-bold"
            style={{ color: "var(--text)" }}
          >
            {lang === "ko"
              ? `트랙 연관 연대기 타임라인 (${trackEvents.length}건)`
              : `Track-Related Chronicle Timeline (${trackEvents.length})`}
          </h2>
        </div>

        {trackEvents.length > 0 ? (
          <>
            <DualTierTimelineSvg
              index={index}
              events={trackEvents}
              lang={lang}
              tierMode="all"
              selectedEventId={null}
              compact={true}
              onSelectEvent={onSelectEvent}
            />

            <div className="chr-card overflow-hidden">
              <ul
                className="divide-y"
                style={{ borderColor: "var(--border)" }}
              >
                {trackEvents.map((ev) => {
                  const typeMeta = EVENT_TYPE_LABELS[ev.event_type];
                  const roleMeta = DATE_ROLE_LABELS[ev.date_role];
                  const evBridges =
                    index.bridgesByChronicleId.get(ev.event_id) ?? [];
                  const primaryArk = evBridges[0] ?? null;

                  return (
                    <li
                      key={ev.event_id}
                      onClick={() => onSelectEvent(ev.event_id)}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 cursor-pointer transition-colors hover:opacity-95"
                      style={{
                        borderColor: "var(--border)",
                        borderLeft: `4px solid ${typeMeta.colorVar}`,
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className="font-mono text-xs font-semibold tabular-nums shrink-0"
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
                            className="text-[11px] shrink-0"
                            style={{ color: "var(--muted)" }}
                          >
                            {roleMeta[lang]}
                          </span>
                        )}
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

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        {ev.actor_ids.slice(0, 2).map((actorId) => {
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
                        {primaryArk && (
                          <a
                            href={buildArkUrl(primaryArk.ark_deeplink, lang)}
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
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        ) : (
          <div
            className="chr-card p-6 text-center text-xs"
            style={{ color: "var(--muted)" }}
          >
            {ui.noResults}
          </div>
        )}
      </section>
    </div>
  );
}
