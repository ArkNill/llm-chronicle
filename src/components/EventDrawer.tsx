import { useEffect, useMemo, useRef } from "react";
import type { ChronicleEntity, ChronicleIndex, ChronicleSource, Lang } from "@core/types";
import { formatCalendarDate } from "@core/calendar";
import { getEntityDisplayName, getEventTitle } from "@core/data";
import { buildArkUrl, buildBlogUrl } from "@core/router";
import {
  DATE_ROLE_LABELS,
  ENTITY_KIND_LABELS,
  EVENT_TYPE_LABELS,
  TOPIC_LABELS,
  tUi,
} from "@i18n/messages";

export interface EventDrawerProps {
  index: ChronicleIndex;
  eventId: string | null;
  lang: Lang;
  onClose: () => void;
  onSelectEntity: (entityId: string) => void;
}

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function formatPredicate(predicate: string): string {
  return predicate.replace(/_/g, " ");
}

export function EventDrawer({
  index,
  eventId,
  lang,
  onClose,
  onSelectEntity,
}: EventDrawerProps) {
  const ui = tUi(lang);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const event = eventId ? (index.eventsById.get(eventId) ?? null) : null;

  useEffect(() => {
    if (!event) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [event, onClose]);

  const eraMeta = useMemo(() => {
    if (!event) return null;
    return index.bundle.eras.find((e) => e.id === event.era_id) ?? null;
  }, [event, index.bundle.eras]);

  const actors = useMemo<ChronicleEntity[]>(() => {
    if (!event) return [];
    const seen = new Set<string>();
    const list: ChronicleEntity[] = [];
    for (const id of [...event.actor_ids, ...event.object_ids]) {
      if (seen.has(id)) continue;
      seen.add(id);
      const ent = index.entitiesById.get(id);
      if (ent) list.push(ent);
    }
    return list;
  }, [event, index.entitiesById]);

  const bridges = useMemo(() => {
    if (!event) return [];
    return index.bridgesByChronicleId.get(event.event_id) ?? [];
  }, [event, index.bridgesByChronicleId]);

  const claims = useMemo(() => {
    if (!event) return [];
    return index.claimsByEventId.get(event.event_id) ?? [];
  }, [event, index.claimsByEventId]);

  const sources = useMemo<ChronicleSource[]>(() => {
    const seen = new Set<string>();
    const list: ChronicleSource[] = [];
    for (const claim of claims) {
      if (seen.has(claim.source_id)) continue;
      seen.add(claim.source_id);
      const src = index.sourcesById.get(claim.source_id);
      if (src) list.push(src);
    }
    return list;
  }, [claims, index.sourcesById]);

  if (!event) return null;

  const primaryTitle = getEventTitle(event, lang);
  const secondaryTitle = lang === "ko" ? event.title_en : event.title_ko;
  const showSecondary =
    Boolean(secondaryTitle) && secondaryTitle.trim() !== primaryTitle.trim();
  const typeMeta = EVENT_TYPE_LABELS[event.event_type];
  const dateDisplay = formatCalendarDate(event.date_value, event.date_precision, lang);
  const dateRoleDisplay = DATE_ROLE_LABELS[event.date_role]?.[lang] ?? event.date_role;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px] transition-opacity"
      />

      {/* Slide-over panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="chr-event-drawer-title"
        className="chr-scroll relative z-10 flex h-full w-full max-w-xl flex-col overflow-y-auto border-l shadow-2xl"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
          color: "var(--text)",
        }}
      >
        {/* Sticky Drawer Header */}
        <div
          className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <div className="min-w-0 flex-1">
            {/* Metadata Badges Row */}
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <span
                className="chr-pill text-[11px]"
                style={{
                  backgroundColor: "var(--surface2)",
                  color: "var(--text)",
                  border: "1px solid var(--border)",
                }}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: typeMeta.colorVar }}
                  aria-hidden="true"
                />
                {typeMeta[lang]}
              </span>

              <span
                className="chr-pill font-mono text-[11px]"
                style={{
                  backgroundColor: "var(--b-ok-bg)",
                  color: "var(--b-ok-fg)",
                }}
              >
                {event.evidence_grade}
              </span>

              <span
                className="chr-pill font-mono text-[11px]"
                style={{
                  backgroundColor: "var(--b-nat-bg)",
                  color: "var(--b-nat-fg)",
                }}
                title={eraMeta ? (lang === "ko" ? eraMeta.name_ko : eraMeta.name_en) : event.era_id}
              >
                {event.era_id}
              </span>

              {event.era_boundary_ambiguous && (
                <span
                  className="chr-pill text-[11px]"
                  style={{
                    backgroundColor: "var(--b-warn-bg)",
                    color: "var(--b-warn-fg)",
                  }}
                >
                  {lang === "ko" ? "경계 월/연도" : "Boundary span"}
                </span>
              )}
            </div>

            {/* Titles */}
            <h2
              id="chr-event-drawer-title"
              className="text-lg leading-snug font-bold tracking-tight"
            >
              {primaryTitle}
            </h2>
            {showSecondary && (
              <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                {secondaryTitle}
              </p>
            )}

            {/* Calendar Date + Role + Era Full Name */}
            <div
              className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
              style={{ color: "var(--muted)" }}
            >
              <span className="font-mono font-semibold" style={{ color: "var(--text)" }}>
                {dateDisplay}
              </span>
              <span>{dateRoleDisplay}</span>
              {eraMeta && (
                <span>{lang === "ko" ? eraMeta.name_ko : eraMeta.name_en}</span>
              )}
              {event.region.length > 0 && (
                <span className="font-mono uppercase">{event.region.join(" · ")}</span>
              )}
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={ui.close}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border text-base font-semibold transition-colors"
            style={{
              backgroundColor: "var(--surface2)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          >
            ×
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex flex-1 flex-col gap-5 px-5 py-4">
          {/* Topic Pills */}
          {event.topics.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {event.topics.map((topicKey) => (
                <span
                  key={topicKey}
                  className="chr-pill text-[11px]"
                  style={{
                    backgroundColor: "var(--surface2)",
                    color: "var(--muted)",
                    border: "1px solid var(--border)",
                  }}
                >
                  #{TOPIC_LABELS[topicKey]?.[lang] ?? topicKey}
                </span>
              ))}
            </div>
          )}

          {/* Conditional Model Ark Bridge Block (ONLY when non-empty) */}
          {bridges.length > 0 && (
            <section
              aria-label={ui.siteArk}
              className="rounded-xl border p-3.5"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--accent)",
              }}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span
                  className="text-xs font-bold tracking-wide uppercase"
                  style={{ color: "var(--accent)" }}
                >
                  {lang === "ko"
                    ? "Open-Weight Model Ark 연동"
                    : "Open-Weight Model Ark Bridge"}
                </span>
                <span
                  className="font-mono text-[11px]"
                  style={{ color: "var(--muted)" }}
                >
                  {bridges.length} {ui.arkBridgeCount}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {bridges.map((bridge) => {
                  const href = buildArkUrl(bridge.ark_deeplink, lang);
                  const modelTag = bridge.ark_slug ?? bridge.ark_family_id;
                  return (
                    <div
                      key={bridge.bridge_id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <a
                        href={href}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold no-underline transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--on-accent)",
                        }}
                      >
                        <span>{ui.openInArk}</span>
                      </a>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {modelTag && (
                          <span
                            className="chr-pill font-mono text-[11px]"
                            style={{
                              backgroundColor: "var(--surface)",
                              color: "var(--text)",
                              border: "1px solid var(--border)",
                            }}
                          >
                            {modelTag}
                          </span>
                        )}
                        {bridge.blog_slug && (
                          <a
                            href={buildBlogUrl(lang, bridge.blog_slug)}
                            className="chr-pill text-[11px] no-underline hover:underline"
                            style={{
                              backgroundColor: "var(--surface)",
                              color: "var(--accent)",
                              border: "1px solid var(--border)",
                            }}
                          >
                            {ui.siteBlog} ↗
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Related Actors & Organizations */}
          {actors.length > 0 && (
            <section aria-labelledby="chr-drawer-actors">
              <h3
                id="chr-drawer-actors"
                className="mb-2 text-xs font-bold tracking-wide uppercase"
                style={{ color: "var(--muted)" }}
              >
                {ui.relatedActors}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {actors.map((entity) => (
                  <button
                    key={entity.entity_id}
                    type="button"
                    onClick={() => onSelectEntity(entity.entity_id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors hover:underline"
                    style={{
                      backgroundColor: "var(--surface2)",
                      borderColor: "var(--border)",
                      color: "var(--text)",
                    }}
                  >
                    <span>{getEntityDisplayName(entity, lang)}</span>
                    <span
                      className="text-[10px] font-normal"
                      style={{ color: "var(--muted)" }}
                    >
                      {ENTITY_KIND_LABELS[entity.kind]?.[lang] ?? entity.kind}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Verified Claims Ledger */}
          <section aria-labelledby="chr-drawer-claims">
            <div className="mb-2 flex items-center justify-between">
              <h3
                id="chr-drawer-claims"
                className="text-xs font-bold tracking-wide uppercase"
                style={{ color: "var(--muted)" }}
              >
                {ui.claimsLedger}
              </h3>
              <span className="font-mono text-[11px]" style={{ color: "var(--muted)" }}>
                {claims.length}
              </span>
            </div>

            {claims.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                {lang === "ko" ? "등록된 검증 팩트가 없습니다." : "No verified claims linked."}
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {claims.map((claim) => {
                  const claimSource = index.sourcesById.get(claim.source_id);
                  const stanceColors =
                    claim.support_or_dispute === "disputes"
                      ? { bg: "var(--b-warn-bg)", fg: "var(--b-warn-fg)" }
                      : claim.support_or_dispute === "contextual"
                        ? { bg: "var(--b-custom-bg)", fg: "var(--b-custom-fg)" }
                        : { bg: "var(--b-ok-bg)", fg: "var(--b-ok-fg)" };

                  return (
                    <li
                      key={claim.claim_id}
                      className="rounded-lg border p-3 text-xs"
                      style={{
                        backgroundColor: "var(--bg)",
                        borderColor: "var(--border)",
                      }}
                    >
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                        <span
                          className="font-mono text-[11px] font-semibold"
                          style={{ color: "var(--accent)" }}
                        >
                          {formatPredicate(claim.predicate)}
                        </span>
                        <div className="flex items-center gap-1">
                          <span
                            className="chr-pill text-[10px]"
                            style={{
                              backgroundColor: stanceColors.bg,
                              color: stanceColors.fg,
                            }}
                          >
                            {claim.support_or_dispute}
                          </span>
                          <span
                            className="chr-pill font-mono text-[10px]"
                            style={{
                              backgroundColor: "var(--surface2)",
                              color: "var(--muted)",
                            }}
                          >
                            {claim.evidence_grade}
                          </span>
                        </div>
                      </div>

                      <div className="font-semibold" style={{ color: "var(--text)" }}>
                        {claim.value}
                        {claim.unit && claim.unit !== "UTC_date" && (
                          <span className="ml-1 font-normal" style={{ color: "var(--muted)" }}>
                            {claim.unit}
                          </span>
                        )}
                      </div>

                      {(claim.scope || claim.locator || claimSource) && (
                        <div
                          className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]"
                          style={{ color: "var(--muted)" }}
                        >
                          {claim.scope && <span>{claim.scope}</span>}
                          {claim.locator && (
                            <span className="font-mono">{claim.locator}</span>
                          )}
                          {claimSource?.publisher && (
                            <span>· {claimSource.publisher}</span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Primary Sources List */}
          <section aria-labelledby="chr-drawer-sources">
            <div className="mb-2 flex items-center justify-between">
              <h3
                id="chr-drawer-sources"
                className="text-xs font-bold tracking-wide uppercase"
                style={{ color: "var(--muted)" }}
              >
                {ui.primarySources}
              </h3>
              <span className="font-mono text-[11px]" style={{ color: "var(--muted)" }}>
                {sources.length}
              </span>
            </div>

            {sources.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                {lang === "ko" ? "연결된 1차 출처가 없습니다." : "No primary sources linked."}
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {sources.map((src) => {
                  const hasLink = isSafeHttpUrl(src.canonical_url);
                  return (
                    <li
                      key={src.source_id}
                      className="rounded-lg border p-3 text-xs"
                      style={{
                        backgroundColor: "var(--bg)",
                        borderColor: "var(--border)",
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        {hasLink ? (
                          <a
                            href={src.canonical_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold leading-snug hover:underline"
                            style={{ color: "var(--accent)" }}
                          >
                            {src.title} ↗
                          </a>
                        ) : (
                          <span className="font-semibold leading-snug">
                            {src.title}
                          </span>
                        )}
                      </div>

                      <div
                        className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                        style={{ color: "var(--muted)" }}
                      >
                        {src.publisher && (
                          <span className="font-semibold" style={{ color: "var(--text)" }}>
                            {src.publisher}
                          </span>
                        )}
                        {src.issued_at && (
                          <span className="font-mono">{src.issued_at}</span>
                        )}
                        {src.kind && (
                          <span
                            className="chr-pill text-[10px]"
                            style={{
                              backgroundColor: "var(--surface2)",
                              color: "var(--muted)",
                            }}
                          >
                            {formatPredicate(src.kind)}
                          </span>
                        )}
                        {src.arxiv_id && (
                          <span
                            className="chr-pill font-mono text-[10px]"
                            style={{
                              backgroundColor: "var(--b-nat-bg)",
                              color: "var(--b-nat-fg)",
                            }}
                          >
                            arXiv:{src.arxiv_id}
                            {src.version ? ` (${src.version})` : ""}
                          </span>
                        )}
                        {src.doi && (
                          <span
                            className="chr-pill font-mono text-[10px]"
                            style={{
                              backgroundColor: "var(--b-custom-bg)",
                              color: "var(--b-custom-fg)",
                            }}
                          >
                            DOI:{src.doi}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Compact Event ID Footer */}
          <div
            className="mt-auto border-t pt-3 font-mono text-[11px]"
            style={{
              borderColor: "var(--border)",
              color: "var(--muted)",
            }}
          >
            ID: {event.event_id}
          </div>
        </div>
      </aside>
    </div>
  );
}
