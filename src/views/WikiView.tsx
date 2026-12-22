import { useMemo, useState } from "react";
import type {
  ChronicleEntity,
  ChronicleEvent,
  ChronicleIndex,
  EntityKind,
  Lang,
} from "@core/types";
import { formatCalendarDate } from "@core/calendar";
import {
  getEntityDisplayName,
  getEventTitle,
  resolveEntityRef,
} from "@core/data";
import { buildArkUrl, buildBlogUrl } from "@core/router";
import {
  DATE_ROLE_LABELS,
  ENTITY_KIND_LABELS,
  EVENT_TYPE_LABELS,
  tUi,
} from "@i18n/messages";

export interface WikiViewProps {
  index: ChronicleIndex;
  lang: Lang;
  selectedEntityId: string | null;
  onSelectEntity: (id: string | null) => void;
  onSelectEvent: (id: string) => void;
}

type WikiKindFilter = "all" | "person" | "lab" | "org" | "architecture" | "conference";

const WIKI_KIND_ORDER: WikiKindFilter[] = [
  "all",
  "person",
  "lab",
  "org",
  "architecture",
  "conference",
];

function getKindColorStyle(kind: EntityKind): { bg: string; fg: string } {
  switch (kind) {
    case "person":
      return { bg: "var(--b-custom-bg)", fg: "var(--b-custom-fg)" };
    case "lab":
      return { bg: "var(--b-nat-bg)", fg: "var(--b-nat-fg)" };
    case "org":
      return { bg: "var(--b-warn-bg)", fg: "var(--b-warn-fg)" };
    case "architecture":
      return { bg: "var(--b-ok-bg)", fg: "var(--b-ok-fg)" };
    default:
      return { bg: "var(--surface2)", fg: "var(--muted)" };
  }
}

function matchesEntityQuery(entity: ChronicleEntity, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const haystacks: string[] = [
    entity.canonical_name,
    entity.entity_id,
    entity.names?.ko ?? "",
    entity.names?.en ?? "",
    entity.names?.local ?? "",
    entity.summary_ko ?? "",
    entity.jurisdiction ?? "",
    ...entity.aliases,
    ...entity.lineage_tags,
  ];
  const extFam = entity.external_ids?.ark_family_id;
  if (typeof extFam === "string") haystacks.push(extFam);
  return haystacks.some((s) => s.toLowerCase().includes(normalizedQuery));
}

function compareEventsChronological(a: ChronicleEvent, b: ChronicleEvent): number {
  const cmp = a.start_iso.localeCompare(b.start_iso);
  if (cmp !== 0) return cmp;
  return a.event_id.localeCompare(b.event_id);
}

export function WikiView({
  index,
  lang,
  selectedEntityId,
  onSelectEntity,
  onSelectEvent,
}: WikiViewProps) {
  const ui = tUi(lang);
  const [kindFilter, setKindFilter] = useState<WikiKindFilter>("all");
  const [query, setQuery] = useState("");

  const normalizedQuery = query.trim().toLowerCase();

  const selectedEntity = useMemo<ChronicleEntity | null>(() => {
    if (!selectedEntityId) return null;
    return (
      index.entitiesById.get(selectedEntityId) ??
      resolveEntityRef(index, selectedEntityId) ??
      null
    );
  }, [index, selectedEntityId]);

  const queryMatchedEntities = useMemo(() => {
    return index.bundle.entities.filter((ent) =>
      matchesEntityQuery(ent, normalizedQuery)
    );
  }, [index, normalizedQuery]);

  const kindCounts = useMemo(() => {
    const counts: Record<WikiKindFilter, number> = {
      all: queryMatchedEntities.length,
      person: 0,
      lab: 0,
      org: 0,
      architecture: 0,
      conference: 0,
    };
    for (const ent of queryMatchedEntities) {
      if (
        ent.kind === "person" ||
        ent.kind === "lab" ||
        ent.kind === "org" ||
        ent.kind === "architecture" ||
        ent.kind === "conference"
      ) {
        counts[ent.kind] += 1;
      }
    }
    return counts;
  }, [queryMatchedEntities]);

  const filteredDirectory = useMemo(() => {
    const subset =
      kindFilter === "all"
        ? queryMatchedEntities
        : queryMatchedEntities.filter((e) => e.kind === kindFilter);

    return [...subset].sort((a, b) => {
      const countA = index.eventsByEntityId.get(a.entity_id)?.length ?? 0;
      const countB = index.eventsByEntityId.get(b.entity_id)?.length ?? 0;
      if (countB !== countA) return countB - countA;
      return getEntityDisplayName(a, lang).localeCompare(
        getEntityDisplayName(b, lang)
      );
    });
  }, [queryMatchedEntities, kindFilter, index, lang]);

  const topEntitiesOverview = useMemo(() => {
    return [...index.bundle.entities]
      .sort((a, b) => {
        const countA = index.eventsByEntityId.get(a.entity_id)?.length ?? 0;
        const countB = index.eventsByEntityId.get(b.entity_id)?.length ?? 0;
        if (countB !== countA) return countB - countA;
        return a.canonical_name.localeCompare(b.canonical_name);
      })
      .slice(0, 10);
  }, [index]);

  const selectedBridges = useMemo(() => {
    if (!selectedEntity) return [];
    return index.bridgesByChronicleId.get(selectedEntity.entity_id) ?? [];
  }, [index, selectedEntity]);

  const selectedLinkedEvents = useMemo(() => {
    if (!selectedEntity) return [];
    const list = index.eventsByEntityId.get(selectedEntity.entity_id) ?? [];
    return [...list].sort(compareEventsChronological);
  }, [index, selectedEntity]);

  return (
    <div className="space-y-5">
      {/* Header + Kind Filter Pills + Search */}
      <section className="chr-card p-4 sm:p-5 space-y-4">
        <div className="space-y-1">
          <h1
            className="text-lg sm:text-xl font-bold tracking-tight"
            style={{ color: "var(--text)" }}
          >
            {ui.wikiHeading}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            {ui.wikiSub}
          </p>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label={lang === "ko" ? "엔티티 유형 필터" : "Entity kind filter"}
          >
            {WIKI_KIND_ORDER.map((kind) => {
              const isActive = kindFilter === kind;
              const label =
                kind === "all"
                  ? lang === "ko"
                    ? "전체"
                    : "All"
                  : ENTITY_KIND_LABELS[kind][lang];
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setKindFilter(kind)}
                  aria-pressed={isActive}
                  className="chr-pill border cursor-pointer transition-colors"
                  style={{
                    backgroundColor: isActive
                      ? "var(--accent)"
                      : "var(--surface2)",
                    color: isActive ? "var(--on-accent)" : "var(--text)",
                    borderColor: isActive ? "var(--accent)" : "var(--border)",
                  }}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[11px] opacity-85">
                    {kindCounts[kind]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                lang === "ko"
                  ? "인물, 랩, 기업, 아키텍처, 별칭 검색..."
                  : "Search people, labs, orgs, architectures..."
              }
              aria-label={lang === "ko" ? "위키 검색" : "Search wiki"}
              className="w-full rounded-lg border px-3 py-1.5 text-xs sm:text-sm outline-none focus:ring-2"
              style={{
                backgroundColor: "var(--surface2)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
          </div>
        </div>
      </section>

      {/* 2-Column Desktop Layout (Directory Left + Profile Panel Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Directory */}
        <aside
          className="chr-card lg:col-span-5 xl:col-span-4 overflow-hidden"
          aria-label={lang === "ko" ? "엔티티 디렉토리" : "Entity directory"}
        >
          <div
            className="flex items-center justify-between px-4 py-2.5 border-b text-xs font-semibold"
            style={{
              backgroundColor: "var(--surface2)",
              borderColor: "var(--border)",
              color: "var(--muted)",
            }}
          >
            <span>
              {lang === "ko"
                ? `표시 항목 ${filteredDirectory.length}개`
                : `${filteredDirectory.length} entries`}
            </span>
            <span>
              {lang === "ko" ? "연결 사건순" : "By linked events"}
            </span>
          </div>

          {filteredDirectory.length === 0 ? (
            <div
              className="p-6 text-center text-xs space-y-2"
              style={{ color: "var(--muted)" }}
            >
              <p>
                {lang === "ko"
                  ? "조건에 맞는 위키 항목이 없습니다."
                  : "No matching wiki entries found."}
              </p>
              <button
                type="button"
                onClick={() => {
                  setKindFilter("all");
                  setQuery("");
                }}
                className="underline font-semibold cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                {ui.resetFilters}
              </button>
            </div>
          ) : (
            <ul
              className="divide-y max-h-[68vh] overflow-y-auto chr-scroll"
              style={{ borderColor: "var(--border)" }}
            >
              {filteredDirectory.map((ent) => {
                const isSelected = selectedEntity?.entity_id === ent.entity_id;
                const eventCount =
                  index.eventsByEntityId.get(ent.entity_id)?.length ?? 0;
                const hasBridge =
                  (index.bridgesByChronicleId.get(ent.entity_id)?.length ?? 0) >
                  0;
                const kindStyle = getKindColorStyle(ent.kind);

                return (
                  <li
                    key={ent.entity_id}
                    style={{ borderColor: "var(--border)" }}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectEntity(ent.entity_id)}
                      aria-current={isSelected ? "true" : undefined}
                      className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isSelected
                          ? "var(--accent-soft)"
                          : "transparent",
                        borderLeft: isSelected
                          ? "3px solid var(--accent)"
                          : "3px solid transparent",
                      }}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div
                          className="text-sm font-semibold truncate"
                          style={{ color: "var(--text)" }}
                        >
                          {getEntityDisplayName(ent, lang)}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="chr-pill text-[10px]"
                            style={{
                              backgroundColor: kindStyle.bg,
                              color: kindStyle.fg,
                            }}
                          >
                            {ENTITY_KIND_LABELS[ent.kind]?.[lang] ?? ent.kind}
                          </span>
                          {ent.jurisdiction && (
                            <span
                              className="text-[11px] font-mono"
                              style={{ color: "var(--muted)" }}
                            >
                              {ent.jurisdiction}
                            </span>
                          )}
                          {hasBridge && (
                            <span
                              className="text-[10px] font-mono font-bold px-1 rounded"
                              style={{
                                backgroundColor: "var(--b-ok-bg)",
                                color: "var(--b-ok-fg)",
                              }}
                            >
                              ARK
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className="chr-pill font-mono shrink-0"
                        style={{
                          backgroundColor: "var(--surface2)",
                          color: "var(--muted)",
                          border: "1px solid var(--border)",
                        }}
                        title={ui.linkedEvents}
                      >
                        {eventCount}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Right Detail Panel */}
        <section className="lg:col-span-7 xl:col-span-8">
          {selectedEntity ? (
            <article className="chr-card p-5 sm:p-6 space-y-5">
              {/* Top Meta & Title */}
              <header
                className="pb-4 border-b space-y-3"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="chr-pill"
                      style={{
                        backgroundColor: getKindColorStyle(selectedEntity.kind)
                          .bg,
                        color: getKindColorStyle(selectedEntity.kind).fg,
                      }}
                    >
                      {ENTITY_KIND_LABELS[selectedEntity.kind]?.[lang] ??
                        selectedEntity.kind}
                    </span>

                    {selectedEntity.jurisdiction && (
                      <span
                        className="chr-pill font-mono"
                        style={{
                          backgroundColor: "var(--surface2)",
                          color: "var(--muted)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        {selectedEntity.jurisdiction}
                      </span>
                    )}

                    {(selectedEntity.valid_from || selectedEntity.valid_to) && (
                      <span
                        className="chr-pill font-mono"
                        style={{
                          backgroundColor: "var(--surface2)",
                          color: "var(--text)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        {selectedEntity.valid_from ?? "?"} –{" "}
                        {selectedEntity.valid_to ??
                          (lang === "ko" ? "현재" : "Present")}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectEntity(null)}
                    className="rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: "var(--surface2)",
                      borderColor: "var(--border)",
                      color: "var(--muted)",
                    }}
                  >
                    {lang === "ko" ? "선택 해제" : "Clear"}
                  </button>
                </div>

                <div className="space-y-1">
                  <h2
                    className="text-xl sm:text-2xl font-bold leading-snug"
                    style={{ color: "var(--text)" }}
                  >
                    {selectedEntity.canonical_name}
                  </h2>
                  <div
                    className="text-xs font-mono"
                    style={{ color: "var(--muted)" }}
                  >
                    {selectedEntity.entity_id}
                  </div>
                </div>

                {/* Multilingual / Local names */}
                {(selectedEntity.names?.ko ||
                  selectedEntity.names?.en ||
                  selectedEntity.names?.local) && (
                  <dl className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                    {selectedEntity.names?.ko && (
                      <div className="flex items-center gap-1.5">
                        <dt
                          className="font-mono font-bold uppercase"
                          style={{ color: "var(--muted)" }}
                        >
                          KO
                        </dt>
                        <dd style={{ color: "var(--text)" }}>
                          {selectedEntity.names.ko}
                        </dd>
                      </div>
                    )}
                    {selectedEntity.names?.en && (
                      <div className="flex items-center gap-1.5">
                        <dt
                          className="font-mono font-bold uppercase"
                          style={{ color: "var(--muted)" }}
                        >
                          EN
                        </dt>
                        <dd style={{ color: "var(--text)" }}>
                          {selectedEntity.names.en}
                        </dd>
                      </div>
                    )}
                    {selectedEntity.names?.local && (
                      <div className="flex items-center gap-1.5">
                        <dt
                          className="font-mono font-bold uppercase"
                          style={{ color: "var(--muted)" }}
                        >
                          LOCAL
                        </dt>
                        <dd style={{ color: "var(--text)" }}>
                          {selectedEntity.names.local}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}

                {/* Aliases */}
                {selectedEntity.aliases.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: "var(--muted)" }}
                    >
                      {lang === "ko" ? "별칭:" : "Aliases:"}
                    </span>
                    {selectedEntity.aliases.map((alias) => (
                      <span
                        key={alias}
                        className="rounded border px-2 py-0.5 text-xs"
                        style={{
                          backgroundColor: "var(--surface2)",
                          borderColor: "var(--border)",
                          color: "var(--text)",
                        }}
                      >
                        {alias}
                      </span>
                    ))}
                  </div>
                )}

                {/* Lineage Tags */}
                {selectedEntity.lineage_tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEntity.lineage_tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[11px] font-mono rounded px-1.5 py-0.5"
                        style={{
                          backgroundColor: "var(--surface2)",
                          color: "var(--muted)",
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </header>

              {/* Curated Summary */}
              {selectedEntity.summary_ko && (
                <section className="space-y-1.5">
                  <h3
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: "var(--muted)" }}
                  >
                    {lang === "ko" ? "개요" : "Summary (KO)"}
                  </h3>
                  <p
                    className="text-sm leading-relaxed"
                    style={{ color: "var(--text)" }}
                  >
                    {selectedEntity.summary_ko}
                  </p>
                </section>
              )}

              {/* Open-Weight Model Ark Bridge Links */}
              {selectedBridges.length > 0 && (
                <section
                  className="rounded-xl border p-4 space-y-2.5"
                  style={{
                    backgroundColor: "var(--surface2)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="text-xs font-bold uppercase tracking-wider"
                      style={{ color: "var(--text)" }}
                    >
                      Open-Weight Model Ark Bridges ({selectedBridges.length})
                    </h3>
                  </div>

                  <div className="space-y-2">
                    {selectedBridges.map((br) => (
                      <div
                        key={br.bridge_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                        style={{
                          backgroundColor: "var(--surface)",
                          borderColor: "var(--border)",
                        }}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {br.ark_family_id && (
                            <code
                              className="font-mono px-1.5 py-0.5 rounded"
                              style={{
                                backgroundColor: "var(--surface2)",
                                color: "var(--text)",
                              }}
                            >
                              {br.ark_family_id}
                            </code>
                          )}
                          {br.ark_roadmap_tracks.map((trk) => (
                            <span
                              key={trk}
                              className="chr-pill font-mono text-[11px]"
                              style={{
                                backgroundColor: "var(--b-nat-bg)",
                                color: "var(--b-nat-fg)",
                              }}
                            >
                              {trk}
                            </span>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={buildArkUrl(br.ark_deeplink, lang)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="chr-pill hover:opacity-90"
                            style={{
                              backgroundColor: "var(--b-ok-bg)",
                              color: "var(--b-ok-fg)",
                            }}
                          >
                            {ui.openInArk}
                          </a>
                          {br.blog_slug && (
                            <a
                              href={buildBlogUrl(lang, br.blog_slug)}
                              className="chr-pill hover:opacity-90"
                              style={{
                                backgroundColor: "var(--b-nat-bg)",
                                color: "var(--b-nat-fg)",
                              }}
                            >
                              {ui.siteBlog} ↗
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Chronological List of Linked Events */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className="text-sm font-bold"
                    style={{ color: "var(--text)" }}
                  >
                    {ui.linkedEvents} ({selectedLinkedEvents.length})
                  </h3>
                </div>

                {selectedLinkedEvents.length === 0 ? (
                  <p
                    className="text-xs rounded-lg border p-4"
                    style={{
                      backgroundColor: "var(--surface2)",
                      borderColor: "var(--border)",
                      color: "var(--muted)",
                    }}
                  >
                    {lang === "ko"
                      ? "직접 연결된 연대기 사건이 없습니다."
                      : "No directly linked chronicle events."}
                  </p>
                ) : (
                  <ul
                    className="divide-y rounded-xl border overflow-hidden"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {selectedLinkedEvents.map((ev) => {
                      const typeMeta = EVENT_TYPE_LABELS[ev.event_type];
                      const roleMeta = DATE_ROLE_LABELS[ev.date_role];
                      const evClaims =
                        index.claimsByEventId.get(ev.event_id) ?? [];
                      const evSources = new Set(
                        evClaims.map((c) => c.source_id).filter(Boolean)
                      ).size;
                      const evBridge =
                        index.bridgesByChronicleId.get(ev.event_id)?.[0] ??
                        null;

                      return (
                        <li
                          key={ev.event_id}
                          onClick={() => onSelectEvent(ev.event_id)}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 cursor-pointer transition-colors"
                          style={{
                            borderColor: "var(--border)",
                            borderLeft: `4px solid ${typeMeta.colorVar}`,
                          }}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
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
                            <span
                              className="text-[11px] font-mono px-1.5 py-0.5 rounded"
                              style={{
                                backgroundColor: "var(--surface2)",
                                color: "var(--muted)",
                              }}
                            >
                              {ev.evidence_grade} · {evSources}
                              {lang === "ko" ? "출처" : " src"}
                            </span>
                            {evBridge && (
                              <a
                                href={buildArkUrl(evBridge.ark_deeplink, lang)}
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
                )}
              </section>
            </article>
          ) : (
            <div className="chr-card p-6 space-y-5">
              <div className="space-y-1.5">
                <h2
                  className="text-base font-bold"
                  style={{ color: "var(--text)" }}
                >
                  {lang === "ko"
                    ? "왼쪽 목록에서 인물·랩·기업·아키텍처를 선택하세요"
                    : "Select a person, lab, organization, or architecture"}
                </h2>
                <p className="text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
                  {lang === "ko"
                    ? "각 항목을 클릭하면 다국어 표기, 활동 기간, 아키텍처 브리지, 1차 출처로 검증된 연대기 사건 전체를 시간순으로 확인할 수 있습니다."
                    : "Inspect multilingual names, active timelines, Model Ark bridges, and all primary-source verified events in chronological order."}
                </p>
              </div>

              <div className="space-y-2.5">
                <h3
                  className="text-xs font-bold uppercase tracking-wider"
                  style={{ color: "var(--muted)" }}
                >
                  {lang === "ko"
                    ? "연대기 최다 등장 핵심 주체 TOP 10"
                    : "Top 10 Most Referenced Entities"}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {topEntitiesOverview.map((ent) => {
                    const count =
                      index.eventsByEntityId.get(ent.entity_id)?.length ?? 0;
                    const kindStyle = getKindColorStyle(ent.kind);
                    return (
                      <button
                        key={ent.entity_id}
                        type="button"
                        onClick={() => onSelectEntity(ent.entity_id)}
                        className="rounded-xl border p-3 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors hover:shadow-sm"
                        style={{
                          backgroundColor: "var(--surface2)",
                          borderColor: "var(--border)",
                        }}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div
                            className="text-sm font-semibold truncate"
                            style={{ color: "var(--text)" }}
                          >
                            {getEntityDisplayName(ent, lang)}
                          </div>
                          <span
                            className="chr-pill text-[10px]"
                            style={{
                              backgroundColor: kindStyle.bg,
                              color: kindStyle.fg,
                            }}
                          >
                            {ENTITY_KIND_LABELS[ent.kind]?.[lang] ?? ent.kind}
                          </span>
                        </div>
                        <span
                          className="chr-pill font-mono shrink-0"
                          style={{
                            backgroundColor: "var(--surface)",
                            color: "var(--text)",
                            border: "1px solid var(--border)",
                          }}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
