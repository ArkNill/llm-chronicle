import { z } from "zod";
import type {
  ChronicleBridge,
  ChronicleBundle,
  ChronicleClaim,
  ChronicleEntity,
  ChronicleEvent,
  ChronicleIndex,
  ChronicleSource,
  Lang,
  RoadmapTrackMeta,
} from "./types";

const ENTITY_ID_PREFIX_RE = /^ent-(?:person|org|lab|arch|conf)-/i;

const CANONICAL_ROADMAP_TRACKS: ReadonlyArray<{
  id: string;
  name_ko: string;
  name_en: string;
}> = [
  { id: "attn", name_ko: "어텐션 & 장문맥 메모리", name_en: "Attention & Long-Context Memory" },
  { id: "moe", name_ko: "희소 MoE & 라우팅", name_en: "Sparse MoE & Routing" },
  { id: "spec", name_ko: "투기적 디코딩 & MTP", name_en: "Speculative Decoding & MTP" },
  { id: "engine", name_ko: "추론 엔진 & 커널", name_en: "Inference Engines & Kernels" },
  { id: "frontier_domains", name_ko: "멀티모달·에이전트·월드모델", name_en: "Multimodal, Agents & World Models" },
];

const EraTierSchema = z.enum(["before_chatgpt", "after_chatgpt"]);
const EraIdSchema = z.enum([
  "pre-g0",
  "pre-g1",
  "main-y0",
  "main-y1",
  "main-y2",
  "main-y3",
  "main-y4",
]);
const DatePrecisionSchema = z.enum(["day", "month", "year", "range", "unknown"]);
const DateRoleSchema = z.enum([
  "announced",
  "published",
  "released",
  "submitted_v1",
  "effective",
  "closed",
  "occurred",
  "reported",
]);
const EventTypeSchema = z.enum([
  "paper",
  "model_release",
  "product_preview",
  "company_founding",
  "funding_ipo",
  "ma_deal",
  "personnel_move",
  "governance_incident",
  "policy_regulation",
  "benchmark_milestone",
  "korea_program",
  "hardware_release",
]);
const EntityKindSchema = z.enum([
  "org",
  "lab",
  "person",
  "model_family",
  "model",
  "architecture",
  "dataset",
  "chip",
  "law",
  "product",
  "conference",
]);

const EraMetaSchema = z.object({
  id: EraIdSchema,
  tier: EraTierSchema,
  name_ko: z.string(),
  name_en: z.string(),
  start_iso: z.string(),
  end_exclusive_iso: z.string(),
});

const RoadmapTrackMetaSchema = z.object({
  id: z.string(),
  name_ko: z.string(),
  name_en: z.string(),
  families: z.array(z.string()),
});

const ChronicleEventSchema = z.object({
  event_id: z.string(),
  event_type: EventTypeSchema,
  title_ko: z.string(),
  title_en: z.string(),
  date_value: z.string(),
  date_precision: DatePrecisionSchema,
  date_role: DateRoleSchema,
  source_timezone: z.string().nullable().optional(),
  start_iso: z.string(),
  end_exclusive_iso: z.string(),
  era_tier: EraTierSchema,
  era_id: EraIdSchema,
  era_boundary_ambiguous: z.boolean(),
  topics: z.array(z.string()),
  region: z.array(z.string()),
  actor_ids: z.array(z.string()),
  object_ids: z.array(z.string()),
  announced_status: z.string(),
  legacy_track: z.string().nullable().optional(),
  evidence_grade: z.enum(["E3", "E2"]),
  publish_state: z.literal("public_ready"),
});

const ChronicleEntitySchema = z.object({
  entity_id: z.string(),
  kind: EntityKindSchema,
  canonical_name: z.string(),
  aliases: z.array(z.string()),
  names: z
    .object({
      ko: z.string().nullable().optional(),
      en: z.string().nullable().optional(),
      local: z.string().nullable().optional(),
    })
    .optional(),
  jurisdiction: z.string().nullable().optional(),
  external_ids: z.record(z.string(), z.unknown()).optional(),
  valid_from: z.string().nullable().optional(),
  valid_to: z.string().nullable().optional(),
  lineage_tags: z.array(z.string()),
  summary_ko: z.string().nullable().optional(),
});

const ChronicleClaimSchema = z.object({
  claim_id: z.string(),
  event_id: z.string(),
  subject_id: z.string(),
  predicate: z.string(),
  object_id: z.string(),
  value: z.string(),
  unit: z.string().nullable().optional(),
  scope: z.string().nullable().optional(),
  as_of: z.string().nullable().optional(),
  source_id: z.string(),
  locator: z.string().nullable().optional(),
  support_or_dispute: z.enum(["supports", "disputes", "contextual"]),
  evidence_grade: z.enum(["E3", "E2"]),
  conflict_group: z.string().nullable().optional(),
  publish_state: z.literal("public_ready"),
});

const ChronicleSourceSchema = z.object({
  source_id: z.string(),
  kind: z.string(),
  publisher: z.string().nullable().optional(),
  title: z.string(),
  canonical_url: z.string(),
  doi: z.string().nullable().optional(),
  arxiv_id: z.string().nullable().optional(),
  version: z.string().nullable().optional(),
  accession: z.string().nullable().optional(),
  issued_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  checked_at: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  rights_basis: z.string().nullable().optional(),
  reuse_mode: z.string(),
  supersedes: z.string().nullable().optional(),
  withdrawn: z.boolean().optional(),
});

const ChronicleBridgeSchema = z.object({
  bridge_id: z.string(),
  chronicle_id: z.string(),
  chronicle_kind: z.string(),
  ark_model_id: z.string().nullable(),
  ark_slug: z.string().nullable(),
  ark_family_id: z.string().nullable(),
  ark_roadmap_track: z.string().nullable(),
  ark_roadmap_tracks: z.array(z.string()),
  ark_deeplink: z.string(),
  blog_slug: z.string().nullable(),
  verified_at: z.string().nullable().optional(),
});

const ChronicleBundleSchema = z.object({
  version: z.string(),
  freeze_version: z.string(),
  frozen_at_utc: z.string(),
  schema_version: z.string(),
  license: z.string(),
  eras: z.array(EraMetaSchema),
  roadmap_tracks: z.array(RoadmapTrackMetaSchema),
  events: z.array(ChronicleEventSchema),
  entities: z.array(ChronicleEntitySchema),
  claims: z.array(ChronicleClaimSchema),
  sources: z.array(ChronicleSourceSchema),
  bridges: z.array(ChronicleBridgeSchema),
});

function compareEventsChronologically(a: ChronicleEvent, b: ChronicleEvent): number {
  if (a.start_iso !== b.start_iso) {
    return a.start_iso < b.start_iso ? -1 : 1;
  }
  if (a.end_exclusive_iso !== b.end_exclusive_iso) {
    return a.end_exclusive_iso < b.end_exclusive_iso ? -1 : 1;
  }
  return a.event_id < b.event_id ? -1 : a.event_id > b.event_id ? 1 : 0;
}

function hydrateRoadmapTracks(bundle: ChronicleBundle): ChronicleBundle {
  if (bundle.roadmap_tracks.length > 0) {
    return bundle;
  }

  const familiesByTrack = new Map<string, string[]>();
  for (const br of bundle.bridges) {
    if (br.chronicle_kind !== "architecture" || !br.ark_family_id) {
      continue;
    }
    const tracks =
      br.ark_roadmap_tracks.length > 0
        ? br.ark_roadmap_tracks
        : br.ark_roadmap_track
          ? [br.ark_roadmap_track]
          : [];
    for (const trackId of tracks) {
      const list = familiesByTrack.get(trackId) ?? [];
      if (!list.includes(br.ark_family_id)) {
        list.push(br.ark_family_id);
      }
      familiesByTrack.set(trackId, list);
    }
  }

  if (familiesByTrack.size === 0) {
    return bundle;
  }

  const roadmap_tracks: RoadmapTrackMeta[] = [];
  const seen = new Set<string>();
  for (const meta of CANONICAL_ROADMAP_TRACKS) {
    const families = familiesByTrack.get(meta.id) ?? [];
    if (families.length > 0) {
      roadmap_tracks.push({
        id: meta.id,
        name_ko: meta.name_ko,
        name_en: meta.name_en,
        families,
      });
      seen.add(meta.id);
    }
  }
  for (const [trackId, families] of familiesByTrack.entries()) {
    if (!seen.has(trackId)) {
      roadmap_tracks.push({
        id: trackId,
        name_ko: trackId,
        name_en: trackId,
        families,
      });
    }
  }

  return { ...bundle, roadmap_tracks };
}

export function buildChronicleIndex(bundle: ChronicleBundle): ChronicleIndex {
  const normalizedBundle = hydrateRoadmapTracks(bundle);

  const eventsById = new Map<string, ChronicleEvent>();
  const entitiesById = new Map<string, ChronicleEntity>();
  const sourcesById = new Map<string, ChronicleSource>();
  const claimsByEventId = new Map<string, ChronicleClaim[]>();
  const bridgesByChronicleId = new Map<string, ChronicleBridge[]>();
  const eventsByEntityId = new Map<string, ChronicleEvent[]>();
  const entitiesBySlug = new Map<string, ChronicleEntity>();

  for (const ev of normalizedBundle.events) {
    eventsById.set(ev.event_id, ev);
  }

  for (const entity of normalizedBundle.entities) {
    entitiesById.set(entity.entity_id, entity);
    const fullLower = entity.entity_id.toLowerCase();
    entitiesBySlug.set(fullLower, entity);

    const stripped = fullLower.replace(ENTITY_ID_PREFIX_RE, "");
    if (stripped && stripped !== fullLower && !entitiesBySlug.has(stripped)) {
      entitiesBySlug.set(stripped, entity);
    }
  }

  for (const source of normalizedBundle.sources) {
    sourcesById.set(source.source_id, source);
  }

  for (const claim of normalizedBundle.claims) {
    const list = claimsByEventId.get(claim.event_id);
    if (list) {
      list.push(claim);
    } else {
      claimsByEventId.set(claim.event_id, [claim]);
    }
  }

  for (const bridge of normalizedBundle.bridges) {
    const list = bridgesByChronicleId.get(bridge.chronicle_id);
    if (list) {
      list.push(bridge);
    } else {
      bridgesByChronicleId.set(bridge.chronicle_id, [bridge]);
    }
  }

  for (const ev of normalizedBundle.events) {
    const linkedIds = new Set<string>([...ev.actor_ids, ...ev.object_ids]);
    for (const entityId of linkedIds) {
      const list = eventsByEntityId.get(entityId);
      if (list) {
        list.push(ev);
      } else {
        eventsByEntityId.set(entityId, [ev]);
      }
    }
  }

  for (const list of eventsByEntityId.values()) {
    list.sort(compareEventsChronologically);
  }

  return {
    bundle: normalizedBundle,
    eventsById,
    entitiesById,
    sourcesById,
    claimsByEventId,
    bridgesByChronicleId,
    eventsByEntityId,
    entitiesBySlug,
  };
}

export async function loadChronicleBundle(): Promise<ChronicleBundle> {
  const rawBase = import.meta.env?.BASE_URL ?? "/";
  const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  const url = `${base}data/chronicle-bundle.json`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch chronicle bundle (${response.status} ${response.statusText})`);
  }

  const rawJson: unknown = await response.json();
  const parsed: ChronicleBundle = ChronicleBundleSchema.parse(rawJson);
  return hydrateRoadmapTracks(parsed);
}

export function resolveEntityRef(
  index: ChronicleIndex,
  idOrSlug: string
): ChronicleEntity | undefined {
  const trimmed = idOrSlug.trim();
  if (!trimmed) return undefined;

  const exact = index.entitiesById.get(trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  const bySlug = index.entitiesBySlug.get(lower);
  if (bySlug) return bySlug;

  if (lower.includes("_")) {
    const hyphenated = lower.replace(/_/g, "-");
    const byHyphen = index.entitiesBySlug.get(hyphenated);
    if (byHyphen) return byHyphen;
  }

  return undefined;
}

export function resolveEventRef(
  index: ChronicleIndex,
  idOrSlug: string
): ChronicleEvent | undefined {
  const trimmed = idOrSlug.trim();
  if (!trimmed) return undefined;

  const exact = index.eventsById.get(trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  const directLower = index.eventsById.get(lower);
  if (directLower) return directLower;

  if (!lower.startsWith("ev-")) {
    const withPrefix = index.eventsById.get(`ev-${lower}`);
    if (withPrefix) return withPrefix;
  }

  for (const ev of index.bundle.events) {
    const evLower = ev.event_id.toLowerCase();
    if (evLower === lower || evLower.replace(/^ev-/, "") === lower) {
      return ev;
    }
  }

  for (const bridge of index.bundle.bridges) {
    if (bridge.chronicle_kind !== "event") continue;
    if (
      bridge.ark_slug?.toLowerCase() === lower ||
      bridge.ark_model_id?.toLowerCase() === lower
    ) {
      const target = index.eventsById.get(bridge.chronicle_id);
      if (target) return target;
    }
  }

  return undefined;
}

export function getEntityDisplayName(entity: ChronicleEntity, lang: Lang): string {
  if (lang === "ko") {
    const ko = entity.names?.ko?.trim();
    if (ko) return ko;
    return entity.canonical_name;
  }
  const en = entity.names?.en?.trim();
  if (en) return en;
  return entity.canonical_name;
}

export function getEventTitle(ev: ChronicleEvent, lang: Lang): string {
  if (lang === "ko") {
    return ev.title_ko.trim() || ev.title_en;
  }
  return ev.title_en.trim() || ev.title_ko;
}
