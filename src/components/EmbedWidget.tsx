import { useEffect, useMemo, useRef, useState } from "react";
import type { ChronicleEvent, ChronicleIndex, EraTier, Lang, RouteState, Theme } from "@core/types";
import { formatCalendarDate } from "@core/calendar";
import { getEntityDisplayName, getEventTitle } from "@core/data";
import { buildArkUrl, buildFullChronicleUrl } from "@core/router";
import { getEventsForTrack } from "@core/search";
import { DualTierTimelineSvg } from "@components/DualTierTimelineSvg";
import { EVENT_TYPE_LABELS, tUi } from "@i18n/messages";

export interface EmbedWidgetProps {
  index: ChronicleIndex;
  route: RouteState;
  lang: Lang;
  theme: Theme;
}

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export function EmbedWidget({ index, route, lang, theme }: EmbedWidgetProps) {
  const ui = tUi(lang);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const filteredEvents = useMemo<ChronicleEvent[]>(() => {
    let list: ChronicleEvent[];

    if (route.lineageFilter) {
      const trackEvents = getEventsForTrack(index, route.lineageFilter);
      if (trackEvents.length > 0) {
        list = trackEvents;
      } else {
        // Fallback: match family ID via bridges or entity lineage_tags
        const target = route.lineageFilter.toLowerCase();
        const bridgedIds = new Set<string>();
        for (const br of index.bundle.bridges) {
          if (
            br.chronicle_kind === "event" &&
            (br.ark_family_id?.toLowerCase() === target ||
              br.ark_roadmap_track?.toLowerCase() === target ||
              br.ark_roadmap_tracks.some((t) => t.toLowerCase() === target))
          ) {
            bridgedIds.add(br.chronicle_id);
          }
        }
        list = index.bundle.events.filter((ev) => {
          if (bridgedIds.has(ev.event_id)) return true;
          return [...ev.actor_ids, ...ev.object_ids].some((eid) => {
            const ent = index.entitiesById.get(eid);
            return ent?.lineage_tags.some((tag) => tag.toLowerCase() === target);
          });
        });
      }
    } else {
      list = index.bundle.events;
    }

    if (route.eraFilter) {
      const eraKey = route.eraFilter.trim();
      list = list.filter(
        (ev) => ev.era_id === eraKey || ev.start_iso.startsWith(eraKey)
      );
    }

    return list;
  }, [index, route.lineageFilter, route.eraFilter]);

  const tierMode = useMemo<"all" | EraTier>(() => {
    if (route.eraFilter) {
      if (route.eraFilter.startsWith("pre-")) return "before_chatgpt";
      if (route.eraFilter.startsWith("main-")) return "after_chatgpt";
    }
    if (filteredEvents.length > 0) {
      const hasBefore = filteredEvents.some((ev) => ev.era_tier === "before_chatgpt");
      const hasAfter = filteredEvents.some((ev) => ev.era_tier === "after_chatgpt");
      if (hasBefore && !hasAfter) return "before_chatgpt";
      if (hasAfter && !hasBefore) return "after_chatgpt";
    }
    return "all";
  }, [filteredEvents, route.eraFilter]);

  const [selectedEventId, setSelectedEventId] = useState<string | null>(() => {
    if (
      route.selectedEventId &&
      filteredEvents.some((ev) => ev.event_id === route.selectedEventId)
    ) {
      return route.selectedEventId;
    }
    return filteredEvents[filteredEvents.length - 1]?.event_id ?? null;
  });

  useEffect(() => {
    if (selectedEventId && filteredEvents.some((ev) => ev.event_id === selectedEventId)) {
      return;
    }
    setSelectedEventId(filteredEvents[filteredEvents.length - 1]?.event_id ?? null);
  }, [filteredEvents, selectedEventId]);

  // Same-origin iframe height sync (public-web-bridge-spec.md §4)
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const postHeight = () => {
      try {
        if (window.parent !== window) {
          const h = el.getBoundingClientRect().height;
          window.parent.postMessage(
            {
              type: "arknill:chronicle:resize",
              embedId: route.embedId ?? "default",
              height: Math.min(640, Math.ceil(h)),
            },
            window.location.origin
          );
        }
      } catch {
        // Ignore parent messaging restriction cleanly
      }
    };

    postHeight();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => postHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, [route.embedId, filteredEvents.length, selectedEventId]);

  const selectedEvent = selectedEventId
    ? (index.eventsById.get(selectedEventId) ?? null)
    : null;

  const selectedBridges = selectedEvent
    ? (index.bridgesByChronicleId.get(selectedEvent.event_id) ?? [])
    : [];

  const selectedPrimarySource = useMemo(() => {
    if (!selectedEvent) return null;
    const claims = index.claimsByEventId.get(selectedEvent.event_id) ?? [];
    for (const c of claims) {
      const src = index.sourcesById.get(c.source_id);
      if (src && isSafeHttpUrl(src.canonical_url)) return src;
    }
    return null;
  }, [selectedEvent, index.claimsByEventId, index.sourcesById]);

  const selectedActors = useMemo(() => {
    if (!selectedEvent) return [];
    return selectedEvent.actor_ids
      .slice(0, 2)
      .map((id) => index.entitiesById.get(id))
      .filter((ent): ent is NonNullable<typeof ent> => Boolean(ent));
  }, [selectedEvent, index.entitiesById]);

  const scopeLabel = useMemo(() => {
    const parts: string[] = [];
    if (route.lineageFilter) {
      const track = index.bundle.roadmap_tracks.find(
        (t) => t.id === route.lineageFilter
      );
      parts.push(
        track ? (lang === "ko" ? track.name_ko : track.name_en) : route.lineageFilter
      );
    }
    if (route.eraFilter) {
      const era = index.bundle.eras.find((e) => e.id === route.eraFilter);
      parts.push(era ? (lang === "ko" ? era.name_ko : era.name_en) : route.eraFilter);
    }
    return parts.join(" · ");
  }, [index.bundle.roadmap_tracks, index.bundle.eras, route.lineageFilter, route.eraFilter, lang]);

  const fullChronicleUrl = buildFullChronicleUrl(route, lang, theme);
  const selectedEventFullUrl = selectedEvent
    ? buildFullChronicleUrl(
        { ...route, tab: "timeline", selectedEventId: selectedEvent.event_id },
        lang,
        theme
      )
    : fullChronicleUrl;

  return (
    <div
      ref={rootRef}
      className="flex flex-col gap-2.5 p-3"
      style={{
        backgroundColor: "var(--bg)",
        color: "var(--text)",
      }}
    >
      {/* Minimal Embed Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-sm font-bold tracking-tight">{ui.siteChronicle}</span>
          {scopeLabel && (
            <span
              className="chr-pill text-[11px]"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {scopeLabel}
            </span>
          )}
          <span className="font-mono text-[11px]" style={{ color: "var(--muted)" }}>
            {filteredEvents.length} {ui.eventsShown}
          </span>
        </div>

        <a
          href={fullChronicleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center rounded-lg px-2.5 py-1 text-xs font-semibold no-underline transition-opacity hover:opacity-90"
          style={{
            backgroundColor: "var(--accent)",
            color: "var(--on-accent)",
          }}
        >
          {ui.openFullChronicle}
        </a>
      </div>

      {/* Compact Dual-Tier SVG Canvas */}
      {filteredEvents.length === 0 ? (
        <div
          className="chr-card p-6 text-center text-xs"
          style={{ color: "var(--muted)" }}
        >
          {ui.noResults}
        </div>
      ) : (
        <DualTierTimelineSvg
          index={index}
          events={filteredEvents}
          lang={lang}
          tierMode={tierMode}
          selectedEventId={selectedEventId}
          compact={true}
          onSelectEvent={setSelectedEventId}
        />
      )}

      {/* Compact Selected-Event Summary Bar */}
      {selectedEvent && (
        <div
          className="chr-card flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
          style={{ backgroundColor: "var(--surface)" }}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span
              className="chr-pill shrink-0 text-[10px]"
              style={{
                backgroundColor: "var(--surface2)",
                color: "var(--text)",
                border: "1px solid var(--border)",
              }}
            >
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{
                  backgroundColor: EVENT_TYPE_LABELS[selectedEvent.event_type].colorVar,
                }}
                aria-hidden="true"
              />
              {EVENT_TYPE_LABELS[selectedEvent.event_type][lang]}
            </span>

            <span className="shrink-0 font-mono font-semibold">
              {formatCalendarDate(
                selectedEvent.date_value,
                selectedEvent.date_precision,
                lang
              )}
            </span>

            <a
              href={selectedEventFullUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate font-semibold no-underline hover:underline"
              style={{ color: "var(--text)" }}
              title={getEventTitle(selectedEvent, lang)}
            >
              {getEventTitle(selectedEvent, lang)}
            </a>

            {selectedActors.map((actor) => (
              <span
                key={actor.entity_id}
                className="hidden text-[11px] sm:inline"
                style={{ color: "var(--muted)" }}
              >
                · {getEntityDisplayName(actor, lang)}
              </span>
            ))}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {selectedPrimarySource && (
              <a
                href={selectedPrimarySource.canonical_url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border px-2 py-1 text-[11px] font-semibold no-underline hover:underline"
                style={{
                  backgroundColor: "var(--surface2)",
                  borderColor: "var(--border)",
                  color: "var(--accent)",
                }}
              >
                {selectedPrimarySource.publisher ?? ui.primarySources} ↗
              </a>
            )}
            {selectedBridges[0] && (
              <a
                href={buildArkUrl(selectedBridges[0].ark_deeplink, lang)}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md px-2 py-1 text-[11px] font-semibold no-underline transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                {ui.siteArk} ↗
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
