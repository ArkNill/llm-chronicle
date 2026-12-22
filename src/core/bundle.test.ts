import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildChronicleIndex,
  getEntityDisplayName,
  getEventTitle,
  loadChronicleBundle,
  resolveEntityRef,
  resolveEventRef,
} from "./data";
import {
  DEFAULT_FILTERS,
  filterEvents,
  getEntitiesForTrack,
  getEventsForTrack,
  getTopActors,
} from "./search";
import type { ChronicleBridge, ChronicleBundle } from "./types";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, "../../public");
const DATA_DIR = path.join(PUBLIC_DIR, "data");

const bundleText = fs.readFileSync(path.join(DATA_DIR, "chronicle-bundle.json"), "utf-8");
const jsonlText = fs.readFileSync(path.join(DATA_DIR, "llms-chronicle.jsonl"), "utf-8");
const bridgeMapText = fs.readFileSync(path.join(DATA_DIR, "bridge-map.json"), "utf-8");
const llmsTxt = fs.readFileSync(path.join(PUBLIC_DIR, "llms.txt"), "utf-8");

const liveBundle = JSON.parse(bundleText) as ChronicleBundle;
const liveBridgeMap = JSON.parse(bridgeMapText) as {
  version: string;
  count: number;
  bridges: ChronicleBridge[];
};

const ZERO_LEAK_SUBSTRINGS = [
  "/Users/",
  "C:\\Users\\",
  "●",
  "⚠",
  "RAG #",
  "Phase 0",
];

const ZERO_LEAK_REGEXES: ReadonlyArray<readonly [string, RegExp]> = [
  ["Phase 0", /\bPhase\s*0\b/i],
  ["internal-audit-id", /\bS4-\d{3}\b/],
  ["local-home-path", /(?<!\/news)\/home\/[a-zA-Z0-9._-]+/],
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("public data bundle integrity and Zero-Leak verification", () => {
  it("matches exact frozen MVP-v1 counts and 100% E3 evidence grade", () => {
    expect(liveBundle.events).toHaveLength(301);
    expect(liveBundle.entities).toHaveLength(270);
    expect(liveBundle.claims).toHaveLength(438);
    expect(liveBundle.sources).toHaveLength(421);
    expect(liveBundle.bridges).toHaveLength(66);

    expect(liveBundle.events.every((ev) => ev.evidence_grade === "E3")).toBe(true);

    const beforeCount = liveBundle.events.filter((ev) => ev.era_tier === "before_chatgpt").length;
    const afterCount = liveBundle.events.filter((ev) => ev.era_tier === "after_chatgpt").length;
    expect(beforeCount).toBe(69);
    expect(afterCount).toBe(232);

    const jsonlRows = jsonlText
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as { id: string; grade: string });
    expect(jsonlRows).toHaveLength(301);
    expect(jsonlRows.every((r) => r.grade === "E3")).toBe(true);

    expect(liveBridgeMap.count).toBe(66);
    expect(liveBridgeMap.bridges).toHaveLength(66);

    expect(llmsTxt).toContain("301 E3 events");
    expect(llmsTxt).toContain("69 Before ChatGPT");
    expect(llmsTxt).toContain("232 After ChatGPT");
    expect(llmsTxt).toContain("MITNC-1.0");
    expect(llmsTxt).toContain("llms-chronicle.jsonl");
  });

  it("passes Zero-Leak scan across all 4 public data files", () => {
    const targets: ReadonlyArray<readonly [string, string]> = [
      ["chronicle-bundle.json", bundleText],
      ["llms-chronicle.jsonl", jsonlText],
      ["bridge-map.json", bridgeMapText],
      ["llms.txt", llmsTxt],
    ];

    for (const [label, content] of targets) {
      // Mask legitimate remote URLs like businesswire.com/news/home/ before checking local /home/ paths
      const maskedForLocalHome = content.replace(
        /https?:\/\/[^\s"']+\/home\//gi,
        "https://URL_HOME_MASKED/"
      );
      expect(maskedForLocalHome, `${label} leaked local /home/ path`).not.toContain("/home/");

      const lower = content.toLowerCase();
      for (const token of ZERO_LEAK_SUBSTRINGS) {
        expect(lower, `${label} leaked forbidden substring ${token}`).not.toContain(
          token.toLowerCase()
        );
      }
      for (const [rxName, rx] of ZERO_LEAK_REGEXES) {
        expect(rx.test(content), `${label} leaked forbidden regex ${rxName}`).toBe(false);
      }
    }
  });

  it("validates zero broken bridges, 1_* ark_model_id format, and 58 multi-track arch links", () => {
    const index = buildChronicleIndex(liveBundle);

    const eventBridges = liveBundle.bridges.filter((b) => b.chronicle_kind === "event");
    const archBridges = liveBundle.bridges.filter((b) => b.chronicle_kind === "architecture");

    expect(eventBridges.length + archBridges.length).toBe(66);
    expect(archBridges).toHaveLength(41);

    for (const bridge of eventBridges) {
      expect(index.eventsById.has(bridge.chronicle_id)).toBe(true);
      if (bridge.ark_model_id !== null) {
        expect(bridge.ark_model_id.startsWith("1_")).toBe(true);
      } else {
        // Family-level event bridges carry a non-null ark_family_id
        expect(bridge.ark_family_id).toBeTruthy();
      }
      expect(bridge.ark_deeplink.startsWith("/open-weight-model-ark-202612/")).toBe(true);
    }

    const nonNullEventModelIds = eventBridges
      .map((b) => b.ark_model_id)
      .filter((id): id is string => id !== null);
    expect(nonNullEventModelIds.length).toBeGreaterThan(0);
    expect(nonNullEventModelIds.every((id) => id.startsWith("1_"))).toBe(true);

    let totalArchTrackLinks = 0;
    let multiTrackArchCount = 0;
    for (const bridge of archBridges) {
      expect(index.entitiesById.has(bridge.chronicle_id)).toBe(true);
      totalArchTrackLinks += bridge.ark_roadmap_tracks.length;
      if (bridge.ark_roadmap_tracks.length > 1) {
        multiTrackArchCount += 1;
      }
    }
    expect(totalArchTrackLinks).toBe(58);
    expect(multiTrackArchCount).toBeGreaterThan(0);
  });

  it("verifies historical spot checks (ChatGPT, The Pile, 2026-12-21 frontier releases, Hinton & Bengio)", () => {
    const index = buildChronicleIndex(liveBundle);

    const chatgpt = resolveEventRef(index, "ev-openai-chatgpt-preview-2022");
    expect(chatgpt).toBeDefined();
    expect(chatgpt?.date_value).toBe("2022-11-30");
    expect(chatgpt?.era_tier).toBe("after_chatgpt");
    expect(chatgpt?.era_id).toBe("main-y0");
    expect(getEventTitle(chatgpt!, "en")).toContain("ChatGPT");

    const pile = resolveEventRef(index, "ev-the-pile-eleutherai-2020");
    expect(pile).toBeDefined();
    expect(pile?.date_value).toBe("2020-12-31");
    expect(pile?.era_tier).toBe("before_chatgpt");
    expect(getEventTitle(pile!, "en")).toContain("The Pile");

    const dec21Events = filterEvents(index, { ...DEFAULT_FILTERS, query: "2026-12-21" });
    const claude56 = dec21Events.find(
      (ev) => ev.title_en.includes("Claude Opus 5.6") && ev.title_en.includes("Sonnet 5.6")
    );
    expect(claude56).toBeDefined();
    expect(claude56?.date_value).toBe("2026-12-21");

    const gpt62Cyber = dec21Events.find((ev) => ev.title_en.includes("GPT-6.2 Cyber"));
    expect(gpt62Cyber).toBeDefined();
    expect(gpt62Cyber?.date_value).toBe("2026-12-21");

    const hinton = resolveEntityRef(index, "geoffrey-hinton");
    expect(hinton).toBeDefined();
    expect(hinton?.entity_id).toBe("ent-person-geoffrey-hinton");
    expect(resolveEntityRef(index, "ent-person-geoffrey-hinton")).toBe(hinton);
    expect(getEntityDisplayName(hinton!, "en")).toBe("Geoffrey Hinton");
    expect(getEntityDisplayName(hinton!, "ko")).toBe("제프리 힌튼");

    const bengio = resolveEntityRef(index, "yoshua-bengio");
    expect(bengio).toBeDefined();
    expect(bengio?.entity_id).toBe("ent-person-yoshua-bengio");
    expect(getEntityDisplayName(bengio!, "en")).toBe("Yoshua Bengio");
  });

  it("loads and Zod-validates the real chronicle bundle via loadChronicleBundle()", async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => JSON.parse(bundleText) as unknown,
    }));
    vi.stubGlobal("fetch", mockFetch);

    const loaded = await loadChronicleBundle();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(loaded.events).toHaveLength(301);
    expect(loaded.entities).toHaveLength(270);
    expect(loaded.bridges).toHaveLength(66);
    expect(loaded.roadmap_tracks).toHaveLength(5);
  });

  it("runs buildChronicleIndex, filterEvents, getTopActors, and track queries cleanly on live data", () => {
    const index = buildChronicleIndex(liveBundle);

    // Every entity's eventsByEntityId list is sorted chronologically by start_iso
    for (const evList of index.eventsByEntityId.values()) {
      for (let i = 1; i < evList.length; i += 1) {
        expect(evList[i].start_iso >= evList[i - 1].start_iso).toBe(true);
      }
    }

    // Default filters return full corpus
    expect(filterEvents(index, DEFAULT_FILTERS)).toHaveLength(301);

    // Tier filters
    expect(filterEvents(index, { ...DEFAULT_FILTERS, tier: "before_chatgpt" })).toHaveLength(69);
    expect(filterEvents(index, { ...DEFAULT_FILTERS, tier: "after_chatgpt" })).toHaveLength(232);

    // Era filter (both era_id and 4-digit year string)
    expect(filterEvents(index, { ...DEFAULT_FILTERS, eraId: "pre-g0" })).toHaveLength(27);
    const events2022 = filterEvents(index, { ...DEFAULT_FILTERS, eraId: "2022" });
    expect(events2022.length).toBeGreaterThan(0);
    expect(events2022.some((ev) => ev.event_id === "ev-openai-chatgpt-preview-2022")).toBe(true);
    expect(
      events2022.every((ev) => ev.start_iso.startsWith("2022") || ev.date_value.includes("2022"))
    ).toBe(true);

    // Multi-token search across title, Korean actor names, and arXiv source IDs
    const arxivMatches = filterEvents(index, { ...DEFAULT_FILTERS, query: "1706.03762" });
    expect(arxivMatches.some((ev) => ev.event_id === "ev-attention-is-all-you-need-2017")).toBe(true);

    const koActorMatches = filterEvents(index, { ...DEFAULT_FILTERS, query: "제프리 힌튼" });
    expect(koActorMatches.length).toBeGreaterThan(0);

    const multiToken = filterEvents(index, { ...DEFAULT_FILTERS, query: "openai chatgpt 2022" });
    expect(multiToken.some((ev) => ev.event_id === "ev-openai-chatgpt-preview-2022")).toBe(true);

    // arkOnly filter
    const arkEvents = filterEvents(index, { ...DEFAULT_FILTERS, arkOnly: true });
    expect(arkEvents.length).toBeGreaterThan(0);
    expect(
      arkEvents.every((ev) => (index.bridgesByChronicleId.get(ev.event_id)?.length ?? 0) > 0)
    ).toBe(true);

    // Actor filter
    const openaiEvents = filterEvents(index, { ...DEFAULT_FILTERS, actorId: "ent-org-openai" });
    expect(openaiEvents.length).toBeGreaterThan(0);
    expect(openaiEvents.every((ev) => ev.actor_ids.includes("ent-org-openai"))).toBe(true);

    // Top actors sorted descending
    const topActors = getTopActors(index, 15);
    expect(topActors).toHaveLength(15);
    for (let i = 1; i < topActors.length; i += 1) {
      expect(topActors[i].count).toBeLessThanOrEqual(topActors[i - 1].count);
    }

    // Track entity & event lookups across all 5 roadmap tracks
    const trackIds = ["attn", "moe", "spec", "engine", "frontier_domains"] as const;
    let totalTrackEntities = 0;
    for (const trackId of trackIds) {
      const ents = getEntitiesForTrack(index, trackId);
      expect(ents.length).toBeGreaterThan(0);
      totalTrackEntities += ents.length;

      const evs = getEventsForTrack(index, trackId);
      expect(evs.length).toBeGreaterThan(0);
      const uniqueIds = new Set(evs.map((e) => e.event_id));
      expect(uniqueIds.size).toBe(evs.length);
      for (let i = 1; i < evs.length; i += 1) {
        expect(evs[i].start_iso >= evs[i - 1].start_iso).toBe(true);
      }
    }
    expect(totalTrackEntities).toBe(58);
  });
});
