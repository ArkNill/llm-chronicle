export type Lang = "ko" | "en";
export type Theme = "dark" | "light";

export type EraTier = "before_chatgpt" | "after_chatgpt";
export type EraId =
  | "pre-g0"
  | "pre-g1"
  | "main-y0"
  | "main-y1"
  | "main-y2"
  | "main-y3"
  | "main-y4";

export type DatePrecision = "day" | "month" | "year" | "range" | "unknown";

export type DateRole =
  | "announced"
  | "published"
  | "released"
  | "submitted_v1"
  | "effective"
  | "closed"
  | "occurred"
  | "reported";

export type EventType =
  | "paper"
  | "model_release"
  | "product_preview"
  | "company_founding"
  | "funding_ipo"
  | "ma_deal"
  | "personnel_move"
  | "governance_incident"
  | "policy_regulation"
  | "benchmark_milestone"
  | "korea_program"
  | "hardware_release";

export type EntityKind =
  | "org"
  | "lab"
  | "person"
  | "model_family"
  | "model"
  | "architecture"
  | "dataset"
  | "chip"
  | "law"
  | "product"
  | "conference";

export interface EraMeta {
  id: EraId;
  tier: EraTier;
  name_ko: string;
  name_en: string;
  start_iso: string;
  end_exclusive_iso: string;
}

export interface RoadmapTrackMeta {
  id: string;
  name_ko: string;
  name_en: string;
  families: string[];
}

export interface ChronicleEvent {
  event_id: string;
  event_type: EventType;
  title_ko: string;
  title_en: string;
  date_value: string;
  date_precision: DatePrecision;
  date_role: DateRole;
  source_timezone?: string | null;
  start_iso: string;
  end_exclusive_iso: string;
  era_tier: EraTier;
  era_id: EraId;
  era_boundary_ambiguous: boolean;
  topics: string[];
  region: string[];
  actor_ids: string[];
  object_ids: string[];
  announced_status: string;
  legacy_track?: string | null;
  evidence_grade: "E3" | "E2";
  publish_state: "public_ready";
}

export interface ChronicleEntity {
  entity_id: string;
  kind: EntityKind;
  canonical_name: string;
  aliases: string[];
  names?: {
    ko?: string | null;
    en?: string | null;
    local?: string | null;
  };
  jurisdiction?: string | null;
  external_ids?: Record<string, unknown>;
  valid_from?: string | null;
  valid_to?: string | null;
  lineage_tags: string[];
  summary_ko?: string | null;
}

export interface ChronicleClaim {
  claim_id: string;
  event_id: string;
  subject_id: string;
  predicate: string;
  object_id: string;
  value: string;
  unit?: string | null;
  scope?: string | null;
  as_of?: string | null;
  source_id: string;
  locator?: string | null;
  support_or_dispute: "supports" | "disputes" | "contextual";
  evidence_grade: "E3" | "E2";
  conflict_group?: string | null;
  publish_state: "public_ready";
}

export interface ChronicleSource {
  source_id: string;
  kind: string;
  publisher?: string | null;
  title: string;
  canonical_url: string;
  doi?: string | null;
  arxiv_id?: string | null;
  version?: string | null;
  accession?: string | null;
  issued_at?: string | null;
  updated_at?: string | null;
  checked_at?: string | null;
  language?: string | null;
  rights_basis?: string | null;
  reuse_mode: string;
  supersedes?: string | null;
  withdrawn?: boolean;
}

export interface ChronicleBridge {
  bridge_id: string;
  chronicle_id: string;
  chronicle_kind: "event" | "architecture" | string;
  ark_model_id: string | null;
  ark_slug: string | null;
  ark_family_id: string | null;
  ark_roadmap_track: string | null;
  ark_roadmap_tracks: string[];
  ark_deeplink: string;
  blog_slug: string | null;
  verified_at?: string | null;
}

export interface ChronicleBundle {
  version: string;
  freeze_version: string;
  frozen_at_utc: string;
  schema_version: string;
  license: string;
  eras: EraMeta[];
  roadmap_tracks: RoadmapTrackMeta[];
  events: ChronicleEvent[];
  entities: ChronicleEntity[];
  claims: ChronicleClaim[];
  sources: ChronicleSource[];
  bridges: ChronicleBridge[];
}

export interface ChronicleIndex {
  bundle: ChronicleBundle;
  eventsById: Map<string, ChronicleEvent>;
  entitiesById: Map<string, ChronicleEntity>;
  sourcesById: Map<string, ChronicleSource>;
  claimsByEventId: Map<string, ChronicleClaim[]>;
  bridgesByChronicleId: Map<string, ChronicleBridge[]>;
  eventsByEntityId: Map<string, ChronicleEvent[]>;
  entitiesBySlug: Map<string, ChronicleEntity>;
}

export type ActiveTab = "timeline" | "lineage" | "wiki";

export interface RouteState {
  tab: ActiveTab;
  eraFilter: string | null;
  lineageFilter: string | null;
  selectedEventId: string | null;
  selectedEntityId: string | null;
  embed: boolean;
  embedId: string | null;
}

export interface FilterState {
  query: string;
  tier: "all" | EraTier;
  eraId: string;
  eventType: string;
  topic: string;
  actorId: string;
  arkOnly: boolean;
}
