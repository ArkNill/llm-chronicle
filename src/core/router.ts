import type { Lang, RouteState, Theme } from "./types";

export const SITE_URLS = {
  blogKo: "/ko/",
  blogEn: "/",
  modelArk: "/open-weight-model-ark-202612/",
  chronicle: "/llm-chronicle/",
} as const;

export function buildArkUrl(deeplinkOrPath: string, lang: Lang): string {
  // Rewrite ?lang=ko|en in bridge deeplinks to reflect explicit user language choice
  if (deeplinkOrPath.includes("?lang=")) {
    return deeplinkOrPath.replace(/\?lang=(?:ko|en)/i, `?lang=${lang}`);
  }
  const hashIdx = deeplinkOrPath.indexOf("#");
  if (hashIdx >= 0) {
    return `${deeplinkOrPath.slice(0, hashIdx)}?lang=${lang}${deeplinkOrPath.slice(hashIdx)}`;
  }
  return `${deeplinkOrPath}?lang=${lang}`;
}

export function buildBlogUrl(lang: Lang, slug?: string | null): string {
  if (slug) {
    return lang === "ko" ? `/ko/blog/${slug}/` : `/blog/${slug}/`;
  }
  return lang === "ko" ? SITE_URLS.blogKo : SITE_URLS.blogEn;
}

export function parseUrlState(search: string, hash: string): {
  langParam: Lang | null;
  themeParam: Theme | null;
  route: RouteState;
} {
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const rawLang = (params.get("lang") || "").trim().toLowerCase();
  const langParam: Lang | null = rawLang === "en" ? "en" : rawLang === "ko" || rawLang === "kr" ? "ko" : null;

  const rawTheme = (params.get("theme") || "").trim().toLowerCase();
  const themeParam: Theme | null = rawTheme === "light" || rawTheme === "dark" ? rawTheme : null;

  const embed = params.get("embed") === "1";
  const embedId = params.get("embedId") || null;
  const queryLineage = params.get("lineage") || null;
  const queryEra = params.get("era") || null;

  const cleanHash = hash.replace(/^#\/?/, "").trim();
  const parts = cleanHash ? cleanHash.split("/").map((p) => decodeURIComponent(p)) : [];

  const route: RouteState = {
    tab: "timeline",
    eraFilter: queryEra,
    lineageFilter: queryLineage,
    selectedEventId: null,
    selectedEntityId: null,
    embed,
    embedId,
  };

  const head = (parts[0] || "").toLowerCase();
  const arg = parts[1] || null;

  if (head === "lineage") {
    route.tab = "lineage";
    if (arg) route.lineageFilter = arg;
  } else if (head === "wiki") {
    route.tab = "wiki";
    if (arg) route.selectedEntityId = arg;
  } else if (head === "person" || head === "entity") {
    route.tab = "wiki";
    if (arg) route.selectedEntityId = arg;
  } else if (head === "era") {
    route.tab = "timeline";
    if (arg) route.eraFilter = arg;
  } else if (head === "event" || head === "model") {
    route.tab = "timeline";
    if (arg) route.selectedEventId = arg;
  } else if (head === "timeline") {
    route.tab = "timeline";
  }

  return { langParam, themeParam, route };
}

export function serializeHash(route: RouteState): string {
  if (route.selectedEventId && route.tab === "timeline") {
    return `#/event/${encodeURIComponent(route.selectedEventId)}`;
  }
  if (route.tab === "lineage") {
    return route.lineageFilter ? `#/lineage/${encodeURIComponent(route.lineageFilter)}` : "#/lineage";
  }
  if (route.tab === "wiki") {
    return route.selectedEntityId ? `#/entity/${encodeURIComponent(route.selectedEntityId)}` : "#/wiki";
  }
  if (route.eraFilter) {
    return `#/era/${encodeURIComponent(route.eraFilter)}`;
  }
  return "#/timeline";
}

export function buildFullChronicleUrl(route: RouteState, lang: Lang, theme: Theme): string {
  const hash = serializeHash({ ...route, embed: false });
  return `${SITE_URLS.chronicle}?lang=${lang}&theme=${theme}${hash}`;
}
