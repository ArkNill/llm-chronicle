import { resolveEntityRef } from "./data";
import type {
  ChronicleEntity,
  ChronicleEvent,
  ChronicleIndex,
  FilterState,
} from "./types";

export const DEFAULT_FILTERS: FilterState = {
  query: "",
  tier: "all",
  eraId: "",
  eventType: "",
  topic: "",
  actorId: "",
  arkOnly: false,
};

const YEAR_RE = /^\d{4}$/;

const TRACK_TOPIC_ALIGNMENT: Readonly<Record<string, readonly string[]>> = {
  attn: ["architecture_efficiency"],
  moe: ["architecture_efficiency"],
  spec: ["architecture_efficiency"],
  engine: ["serving_infra"],
  frontier_domains: ["multimodal_world", "coding_agent"],
};

const haystackCache = new WeakMap<ChronicleIndex, Map<string, string>>();

function compareEventsChronologically(a: ChronicleEvent, b: ChronicleEvent): number {
  if (a.start_iso !== b.start_iso) {
    return a.start_iso < b.start_iso ? -1 : 1;
  }
  if (a.end_exclusive_iso !== b.end_exclusive_iso) {
    return a.end_exclusive_iso < b.end_exclusive_iso ? -1 : 1;
  }
  return a.event_id < b.event_id ? -1 : a.event_id > b.event_id ? 1 : 0;
}

function getSearchHaystacks(index: ChronicleIndex): Map<string, string> {
  const cached = haystackCache.get(index);
  if (cached) return cached;

  const map = new Map<string, string>();
  for (const ev of index.bundle.events) {
    const parts: string[] = [ev.title_ko, ev.title_en, ev.event_id, ev.date_value];

    const entityIds = new Set<string>([...ev.actor_ids, ...ev.object_ids]);
    for (const entityId of entityIds) {
      const entity = index.entitiesById.get(entityId);
      if (!entity) continue;
      parts.push(entity.canonical_name);
      if (entity.aliases.length > 0) {
        parts.push(...entity.aliases);
      }
      if (entity.names?.ko) parts.push(entity.names.ko);
      if (entity.names?.en) parts.push(entity.names.en);
      if (entity.names?.local) parts.push(entity.names.local);
    }

    const claims = index.claimsByEventId.get(ev.event_id);
    if (claims) {
      const seenSources = new Set<string>();
      for (const claim of claims) {
        if (seenSources.has(claim.source_id)) continue;
        seenSources.add(claim.source_id);
        const source = index.sourcesById.get(claim.source_id);
        if (!source) continue;
        if (source.arxiv_id) parts.push(source.arxiv_id);
        if (source.accession) parts.push(source.accession);
        if (source.title) parts.push(source.title);
        if (source.publisher) parts.push(source.publisher);
      }
    }

    map.set(ev.event_id, parts.join(" ").toLowerCase());
  }

  haystackCache.set(index, map);
  return map;
}

export function filterEvents(index: ChronicleIndex, filters: FilterState): ChronicleEvent[] {
  const eraFilter = filters.eraId.trim();
  const isYearFilter = YEAR_RE.test(eraFilter);
  const eventTypeFilter = filters.eventType.trim();
  const topicFilter = filters.topic.trim();
  const rawActorFilter = filters.actorId.trim();
  const resolvedActorId = rawActorFilter
    ? (resolveEntityRef(index, rawActorFilter)?.entity_id ?? rawActorFilter)
    : "";

  const tokens = filters.query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  const haystacks = tokens.length > 0 ? getSearchHaystacks(index) : null;

  const matched: ChronicleEvent[] = [];

  for (const ev of index.bundle.events) {
    if (filters.tier !== "all" && ev.era_tier !== filters.tier) {
      continue;
    }

    if (eraFilter) {
      if (isYearFilter) {
        if (!ev.start_iso.startsWith(eraFilter) && !ev.date_value.includes(eraFilter)) {
          continue;
        }
      } else if (ev.era_id !== eraFilter) {
        continue;
      }
    }

    if (eventTypeFilter && ev.event_type !== eventTypeFilter) {
      continue;
    }

    if (topicFilter && !ev.topics.includes(topicFilter)) {
      continue;
    }

    if (
      resolvedActorId &&
      !ev.actor_ids.includes(resolvedActorId) &&
      !ev.object_ids.includes(resolvedActorId)
    ) {
      continue;
    }

    if (filters.arkOnly && (index.bridgesByChronicleId.get(ev.event_id)?.length ?? 0) === 0) {
      continue;
    }

    if (haystacks) {
      const hay = haystacks.get(ev.event_id) ?? "";
      let allMatched = true;
      for (const token of tokens) {
        if (!hay.includes(token)) {
          allMatched = false;
          break;
        }
      }
      if (!allMatched) {
        continue;
      }
    }

    matched.push(ev);
  }

  return matched;
}

export function getTopActors(
  index: ChronicleIndex,
  limit = 30
): Array<{ entity: ChronicleEntity; count: number }> {
  const rows: Array<{ entity: ChronicleEntity; count: number }> = [];

  for (const [entityId, events] of index.eventsByEntityId.entries()) {
    if (events.length === 0) continue;
    const entity = index.entitiesById.get(entityId);
    if (!entity) continue;
    rows.push({ entity, count: events.length });
  }

  rows.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.entity.canonical_name.localeCompare(b.entity.canonical_name);
  });

  return rows.slice(0, Math.max(0, limit));
}

export function getEventsForTrack(index: ChronicleIndex, trackId: string): ChronicleEvent[] {
  const normalizedTrack = trackId.trim();
  if (!normalizedTrack) return [];

  const alignedTopics = TRACK_TOPIC_ALIGNMENT[normalizedTrack] ?? [];
  const normalizedFamily = normalizedTrack.replace(/^ent-arch-/, "").replace(/-/g, "_");
  const seenIds = new Set<string>();
  const matched: ChronicleEvent[] = [];

  for (const ev of index.bundle.events) {
    const bridges = index.bridgesByChronicleId.get(ev.event_id) ?? [];
    const matchedByBridge = bridges.some(
      (b) =>
        b.chronicle_kind === "event" &&
        (b.ark_roadmap_tracks.includes(normalizedTrack) ||
          b.ark_roadmap_track === normalizedTrack ||
          (b.ark_family_id !== null &&
            (b.ark_family_id === normalizedTrack || b.ark_family_id === normalizedFamily)))
    );

    const matchedByTopic =
      alignedTopics.length > 0 && alignedTopics.some((topic) => ev.topics.includes(topic));

    if ((matchedByBridge || matchedByTopic) && !seenIds.has(ev.event_id)) {
      seenIds.add(ev.event_id);
      matched.push(ev);
    }
  }

  matched.sort(compareEventsChronologically);
  return matched;
}

export function getEntitiesForTrack(index: ChronicleIndex, trackId: string): ChronicleEntity[] {
  const normalizedTrack = trackId.trim();
  if (!normalizedTrack) return [];

  const results: ChronicleEntity[] = [];
  const seen = new Set<string>();

  const track = index.bundle.roadmap_tracks.find((t) => t.id === normalizedTrack);
  if (track && track.families.length > 0) {
    for (const fid of track.families) {
      const entityId = `ent-arch-${fid.replace(/_/g, "-")}`;
      const entity = index.entitiesById.get(entityId);
      if (entity && !seen.has(entity.entity_id)) {
        seen.add(entity.entity_id);
        results.push(entity);
      }
    }
    return results;
  }

  for (const bridge of index.bundle.bridges) {
    if (bridge.chronicle_kind !== "architecture") continue;
    const belongs =
      bridge.ark_roadmap_tracks.includes(normalizedTrack) ||
      bridge.ark_roadmap_track === normalizedTrack;
    if (!belongs) continue;

    const entityId = bridge.ark_family_id
      ? `ent-arch-${bridge.ark_family_id.replace(/_/g, "-")}`
      : bridge.chronicle_id;
    const entity = index.entitiesById.get(entityId);
    if (entity && !seen.has(entity.entity_id)) {
      seen.add(entity.entity_id);
      results.push(entity);
    }
  }

  return results;
}
