import { describe, expect, it } from "vitest";
import {
  SITE_URLS,
  buildArkUrl,
  buildBlogUrl,
  buildFullChronicleUrl,
  parseUrlState,
  serializeHash,
} from "./router";
import type { RouteState } from "./types";

describe("router URL parsing and hash serialization", () => {
  it("parses #/lineage/attn deep-link", () => {
    const parsed = parseUrlState("", "#/lineage/attn");
    expect(parsed.langParam).toBeNull();
    expect(parsed.themeParam).toBeNull();
    expect(parsed.route).toEqual({
      tab: "lineage",
      eraFilter: null,
      lineageFilter: "attn",
      selectedEventId: null,
      selectedEntityId: null,
      embed: false,
      embedId: null,
    });
  });

  it("parses #/person/geoffrey-hinton and #/entity/ deep-links", () => {
    const person = parseUrlState("", "#/person/geoffrey-hinton");
    expect(person.route.tab).toBe("wiki");
    expect(person.route.selectedEntityId).toBe("geoffrey-hinton");

    const entity = parseUrlState("", "#/entity/ent-person-yoshua-bengio");
    expect(entity.route.tab).toBe("wiki");
    expect(entity.route.selectedEntityId).toBe("ent-person-yoshua-bengio");

    const wikiRoot = parseUrlState("", "#/wiki");
    expect(wikiRoot.route.tab).toBe("wiki");
    expect(wikiRoot.route.selectedEntityId).toBeNull();
  });

  it("parses #/era/2022 and #/event/ev-openai-chatgpt-preview-2022", () => {
    const era = parseUrlState("", "#/era/2022");
    expect(era.route.tab).toBe("timeline");
    expect(era.route.eraFilter).toBe("2022");
    expect(era.route.selectedEventId).toBeNull();

    const ev = parseUrlState("", "#/event/ev-openai-chatgpt-preview-2022");
    expect(ev.route.tab).toBe("timeline");
    expect(ev.route.selectedEventId).toBe("ev-openai-chatgpt-preview-2022");

    const model = parseUrlState("", "#/model/qwen4-35b-a3b");
    expect(model.route.tab).toBe("timeline");
    expect(model.route.selectedEventId).toBe("qwen4-35b-a3b");
  });

  it("parses embed widget query parameters (?embed=1&lineage=moe&era=2024&lang=en&theme=light)", () => {
    const parsed = parseUrlState("?embed=1&lineage=moe&era=2024&lang=en&theme=light", "");
    expect(parsed.langParam).toBe("en");
    expect(parsed.themeParam).toBe("light");
    expect(parsed.route).toEqual({
      tab: "timeline",
      eraFilter: "2024",
      lineageFilter: "moe",
      selectedEventId: null,
      selectedEntityId: null,
      embed: true,
      embedId: null,
    });

    const krDark = parseUrlState("lang=kr&theme=dark&embed=1&embedId=w-home", "#/lineage");
    expect(krDark.langParam).toBe("ko");
    expect(krDark.themeParam).toBe("dark");
    expect(krDark.route.tab).toBe("lineage");
    expect(krDark.route.embed).toBe(true);
    expect(krDark.route.embedId).toBe("w-home");
  });

  it("serializes RouteState to canonical hashes and preserves round-trips", () => {
    const baseRoute: RouteState = {
      tab: "timeline",
      eraFilter: null,
      lineageFilter: null,
      selectedEventId: null,
      selectedEntityId: null,
      embed: false,
      embedId: null,
    };

    expect(serializeHash(baseRoute)).toBe("#/timeline");
    expect(serializeHash({ ...baseRoute, eraFilter: "2022" })).toBe("#/era/2022");
    expect(
      serializeHash({ ...baseRoute, selectedEventId: "ev-openai-chatgpt-preview-2022" })
    ).toBe("#/event/ev-openai-chatgpt-preview-2022");
    expect(serializeHash({ ...baseRoute, tab: "lineage" })).toBe("#/lineage");
    expect(serializeHash({ ...baseRoute, tab: "lineage", lineageFilter: "attn" })).toBe(
      "#/lineage/attn"
    );
    expect(serializeHash({ ...baseRoute, tab: "wiki" })).toBe("#/wiki");
    expect(serializeHash({ ...baseRoute, tab: "wiki", selectedEntityId: "geoffrey-hinton" })).toBe(
      "#/entity/geoffrey-hinton"
    );

    // Round-trip verification
    const routes: RouteState[] = [
      { ...baseRoute, eraFilter: "pre-g0" },
      { ...baseRoute, selectedEventId: "ev-openai-chatgpt-preview-2022" },
      { ...baseRoute, tab: "lineage", lineageFilter: "frontier_domains" },
      { ...baseRoute, tab: "wiki", selectedEntityId: "ent-person-geoffrey-hinton" },
    ];
    for (const r of routes) {
      const hash = serializeHash(r);
      const reparsed = parseUrlState("", hash);
      expect(reparsed.route).toEqual(r);
    }
  });
});

describe("cross-site URL builders", () => {
  it("buildArkUrl rewrites or inserts explicit ?lang parameter", () => {
    expect(
      buildArkUrl("/open-weight-model-ark-202612/?lang=ko#/wb/qwen4-35b-a3b", "en")
    ).toBe("/open-weight-model-ark-202612/?lang=en#/wb/qwen4-35b-a3b");

    expect(
      buildArkUrl("/open-weight-model-ark-202612/?lang=EN#/catalog?arch=deepseek_v32_mla", "ko")
    ).toBe("/open-weight-model-ark-202612/?lang=ko#/catalog?arch=deepseek_v32_mla");

    expect(buildArkUrl("/open-weight-model-ark-202612/#/catalog?arch=amazon_ergo_moe", "en")).toBe(
      "/open-weight-model-ark-202612/?lang=en#/catalog?arch=amazon_ergo_moe"
    );

    expect(buildArkUrl(SITE_URLS.modelArk, "ko")).toBe("/open-weight-model-ark-202612/?lang=ko");
  });

  it("buildBlogUrl respects click-selected language and optional post slug", () => {
    expect(buildBlogUrl("ko")).toBe("/ko/");
    expect(buildBlogUrl("en")).toBe("/");
    expect(buildBlogUrl("ko", "llm-chronicle-launch")).toBe("/ko/blog/llm-chronicle-launch/");
    expect(buildBlogUrl("en", "llm-chronicle-launch")).toBe("/blog/llm-chronicle-launch/");
    expect(buildBlogUrl("ko", null)).toBe("/ko/");
  });

  it("buildFullChronicleUrl builds non-embed full chronicle deep-links with lang and theme", () => {
    const embedRoute: RouteState = {
      tab: "lineage",
      eraFilter: "2024",
      lineageFilter: "moe",
      selectedEventId: null,
      selectedEntityId: null,
      embed: true,
      embedId: "widget-1",
    };

    expect(buildFullChronicleUrl(embedRoute, "en", "light")).toBe(
      "/llm-chronicle/?lang=en&theme=light#/lineage/moe"
    );

    expect(
      buildFullChronicleUrl(
        {
          ...embedRoute,
          tab: "timeline",
          selectedEventId: "ev-openai-chatgpt-preview-2022",
        },
        "ko",
        "dark"
      )
    ).toBe("/llm-chronicle/?lang=ko&theme=dark#/event/ev-openai-chatgpt-preview-2022");
  });
});
