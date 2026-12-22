import { useCallback, useEffect, useState } from "react";
import type {
  ActiveTab,
  ChronicleIndex,
  FilterState,
  Lang,
  RouteState,
  Theme,
} from "@core/types";
import { classifyEra } from "@core/calendar";
import {
  buildChronicleIndex,
  loadChronicleBundle,
  resolveEntityRef,
  resolveEventRef,
} from "@core/data";
import { parseUrlState, serializeHash } from "@core/router";
import { DEFAULT_FILTERS, filterEvents } from "@core/search";
import { tUi } from "@i18n/messages";
import { SiteHeader } from "@components/SiteHeader";
import { EventDrawer } from "@components/EventDrawer";
import { EmbedWidget } from "@components/EmbedWidget";
import { TimelineView } from "@views/TimelineView";
import { LineageView } from "@views/LineageView";
import { WikiView } from "@views/WikiView";

const LANG_STORAGE_KEY = "arknill_chronicle_lang_v1";
const ARK_LANG_FALLBACK_KEY = "open_weight_ark_lang_v1";
const THEME_STORAGE_KEY = "arknill_chronicle_theme_v1";
const ARK_THEME_FALLBACK_KEY = "open_weight_ark_theme_v1";

function normalizeStoredLang(value: string | null): Lang | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === "en") return "en";
  if (v === "ko" || v === "kr") return "ko";
  return null;
}

function normalizeStoredTheme(value: string | null): Theme | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === "light" || v === "dark") return v;
  return null;
}

function readSafeStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSafeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / sandbox restrictions silently
  }
}

/** 100% click-based language initialization (explicit URL/storage only, zero browser locale probing). */
function getInitialLang(): Lang {
  const { langParam } = parseUrlState(
    window.location.search,
    window.location.hash
  );
  if (langParam) return langParam;
  const primary = normalizeStoredLang(readSafeStorage(LANG_STORAGE_KEY));
  if (primary) return primary;
  const fallback = normalizeStoredLang(readSafeStorage(ARK_LANG_FALLBACK_KEY));
  if (fallback) return fallback;
  return "ko";
}

/** 100% click-based theme initialization (explicit URL/storage only, zero OS scheme probing). */
function getInitialTheme(): Theme {
  const { themeParam } = parseUrlState(
    window.location.search,
    window.location.hash
  );
  if (themeParam) return themeParam;
  const primary = normalizeStoredTheme(readSafeStorage(THEME_STORAGE_KEY));
  if (primary) return primary;
  const fallback = normalizeStoredTheme(
    readSafeStorage(ARK_THEME_FALLBACK_KEY)
  );
  if (fallback) return fallback;
  return "dark";
}

function getInitialRoute(): RouteState {
  return parseUrlState(window.location.search, window.location.hash).route;
}

function resolveEventIdWithFallback(
  index: ChronicleIndex,
  rawRef: string | null
): string | null {
  if (!rawRef) return null;
  const direct = index.eventsById.get(rawRef);
  if (direct) return direct.event_id;
  const resolved = resolveEventRef(index, rawRef);
  if (resolved) return resolved.event_id;
  const lower = rawRef.trim().toLowerCase();
  for (const br of index.bundle.bridges) {
    if (br.chronicle_kind !== "event") continue;
    if (
      br.ark_slug?.toLowerCase() === lower ||
      br.ark_model_id?.toLowerCase() === lower ||
      br.ark_family_id?.toLowerCase() === lower
    ) {
      if (index.eventsById.has(br.chronicle_id)) return br.chronicle_id;
    }
  }
  return rawRef;
}

function resolveEntityIdWithFallback(
  index: ChronicleIndex,
  rawRef: string | null
): string | null {
  if (!rawRef) return null;
  const direct = index.entitiesById.get(rawRef);
  if (direct) return direct.entity_id;
  const resolved = resolveEntityRef(index, rawRef);
  if (resolved) return resolved.entity_id;
  return rawRef;
}

function resolveEraFilterValue(
  index: ChronicleIndex,
  rawEra: string | null
): string {
  if (!rawEra) return "";
  const trimmed = rawEra.trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  const exactEra = index.bundle.eras.find((e) => e.id.toLowerCase() === lower);
  if (exactEra) return exactEra.id;

  if (/^\d{4}$/.test(trimmed)) {
    const directYearMatches = filterEvents(index, {
      ...DEFAULT_FILTERS,
      eraId: trimmed,
    });
    if (directYearMatches.length > 0) {
      return trimmed;
    }
    try {
      return classifyEra(trimmed, "year").eraId;
    } catch {
      return "";
    }
  }
  return "";
}

function resolveRouteAgainstIndex(
  index: ChronicleIndex,
  rawRoute: RouteState
): { route: RouteState; resolvedEraId: string } {
  const selectedEventId = resolveEventIdWithFallback(
    index,
    rawRoute.selectedEventId
  );
  const selectedEntityId = resolveEntityIdWithFallback(
    index,
    rawRoute.selectedEntityId
  );
  const resolvedEraId = resolveEraFilterValue(index, rawRoute.eraFilter);

  return {
    route: {
      ...rawRoute,
      eraFilter: resolvedEraId || rawRoute.eraFilter,
      selectedEventId,
      selectedEntityId,
    },
    resolvedEraId,
  };
}

export function App() {
  const [lang, setLang] = useState<Lang>(getInitialLang);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [route, setRoute] = useState<RouteState>(getInitialRoute);
  const [filters, setFilters] = useState<FilterState>(() => ({
    ...DEFAULT_FILTERS,
  }));
  const [index, setIndex] = useState<ChronicleIndex | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const ui = tUi(lang);

  // Sync <html lang> and document title on explicit lang changes
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === "en"
        ? "LLM Chronicle & Wiki · Before / After ChatGPT (1943–2026)"
        : "LLM 연대기 & 위키 · Before / After ChatGPT (1943–2026)";
  }, [lang]);

  // Sync <html data-theme> on explicit theme changes
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Load chronicle bundle and build lookup index
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    loadChronicleBundle()
      .then((bundle) => {
        if (cancelled) return;
        const built = buildChronicleIndex(bundle);
        setIndex(built);

        const parsed = parseUrlState(
          window.location.search,
          window.location.hash
        );
        const { route: resolvedRoute, resolvedEraId } =
          resolveRouteAgainstIndex(built, parsed.route);
        setRoute(resolvedRoute);
        if (resolvedEraId) {
          setFilters((prev) => ({ ...prev, eraId: resolvedEraId }));
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Unknown load error";
        setErrorMessage(message);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  // Sync URL hash (non-embed mode only)
  const updateUrlHash = useCallback(
    (nextRoute: RouteState, mode: "push" | "replace" = "push") => {
      if (nextRoute.embed) return;
      const nextHash = serializeHash(nextRoute);
      if (window.location.hash === nextHash) return;
      const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
      try {
        if (mode === "push") {
          window.history.pushState(null, "", nextUrl);
        } else {
          window.history.replaceState(null, "", nextUrl);
        }
      } catch {
        window.location.hash = nextHash;
      }
    },
    []
  );

  // Listen for browser hashchange / back-forward navigation
  useEffect(() => {
    const syncFromLocation = () => {
      const parsed = parseUrlState(
        window.location.search,
        window.location.hash
      );
      if (index) {
        const { route: resolvedRoute, resolvedEraId } =
          resolveRouteAgainstIndex(index, parsed.route);
        setRoute(resolvedRoute);
        setFilters((prev) =>
          prev.eraId === resolvedEraId ? prev : { ...prev, eraId: resolvedEraId }
        );
      } else {
        setRoute(parsed.route);
      }
    };

    window.addEventListener("hashchange", syncFromLocation);
    window.addEventListener("popstate", syncFromLocation);
    return () => {
      window.removeEventListener("hashchange", syncFromLocation);
      window.removeEventListener("popstate", syncFromLocation);
    };
  }, [index]);

  const handleLangChange = useCallback((nextLang: Lang) => {
    setLang(nextLang);
    writeSafeStorage(LANG_STORAGE_KEY, nextLang);
    try {
      const params = new URLSearchParams(window.location.search);
      params.set("lang", nextLang);
      const nextSearch = `?${params.toString()}`;
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${nextSearch}${window.location.hash}`
      );
    } catch {
      // Ignore history mutation errors in restricted contexts
    }
  }, []);

  const handleThemeChange = useCallback((nextTheme: Theme) => {
    setTheme(nextTheme);
    writeSafeStorage(THEME_STORAGE_KEY, nextTheme);
  }, []);

  const handleTabChange = useCallback(
    (nextTab: ActiveTab) => {
      setRoute((prev) => {
        const nextRoute: RouteState = {
          ...prev,
          tab: nextTab,
          selectedEventId: null,
        };
        updateUrlHash(nextRoute, "push");
        return nextRoute;
      });
    },
    [updateUrlHash]
  );

  const handleFiltersChange = useCallback(
    (nextFilters: FilterState) => {
      setFilters(nextFilters);
      setRoute((prev) => {
        const nextEra = nextFilters.eraId || null;
        if (prev.eraFilter === nextEra) return prev;
        const nextRoute: RouteState = { ...prev, eraFilter: nextEra };
        if (nextRoute.tab === "timeline" && !nextRoute.selectedEventId) {
          updateUrlHash(nextRoute, "replace");
        }
        return nextRoute;
      });
    },
    [updateUrlHash]
  );

  const handleSelectEvent = useCallback(
    (eventId: string) => {
      const resolvedId = index
        ? resolveEventIdWithFallback(index, eventId)
        : eventId;
      setRoute((prev) => {
        const nextRoute: RouteState = {
          ...prev,
          selectedEventId: resolvedId,
        };
        if (nextRoute.tab === "timeline") {
          updateUrlHash(nextRoute, "push");
        }
        return nextRoute;
      });
    },
    [index, updateUrlHash]
  );

  const handleCloseEvent = useCallback(() => {
    setRoute((prev) => {
      const nextRoute: RouteState = {
        ...prev,
        selectedEventId: null,
      };
      if (nextRoute.tab === "timeline") {
        updateUrlHash(nextRoute, "replace");
      }
      return nextRoute;
    });
  }, [updateUrlHash]);

  const handleSelectEntityInWiki = useCallback(
    (entityId: string | null) => {
      const resolvedId =
        entityId && index
          ? resolveEntityIdWithFallback(index, entityId)
          : entityId;
      setRoute((prev) => {
        const nextRoute: RouteState = {
          ...prev,
          tab: "wiki",
          selectedEventId: null,
          selectedEntityId: resolvedId,
        };
        updateUrlHash(nextRoute, "push");
        return nextRoute;
      });
    },
    [index, updateUrlHash]
  );

  const handleNavigateToEntity = useCallback(
    (entityId: string) => {
      handleSelectEntityInWiki(entityId);
    },
    [handleSelectEntityInWiki]
  );

  const handleSelectTrack = useCallback(
    (trackId: string | null) => {
      setRoute((prev) => {
        const nextRoute: RouteState = {
          ...prev,
          tab: "lineage",
          lineageFilter: trackId,
          selectedEventId: null,
        };
        updateUrlHash(nextRoute, "push");
        return nextRoute;
      });
    },
    [updateUrlHash]
  );

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}
      >
        <div
          className="chr-card px-6 py-5 max-w-md w-full text-center space-y-2"
          role="status"
          aria-live="polite"
        >
          <div
            className="mx-auto h-2 w-24 rounded-full animate-pulse"
            style={{ backgroundColor: "var(--accent)" }}
          />
          <p className="text-sm font-semibold">{ui.loading}</p>
        </div>
      </div>
    );
  }

  if (errorMessage || !index) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}
      >
        <div
          className="chr-card p-6 max-w-md w-full text-center space-y-3"
          role="alert"
        >
          <h1
            className="text-base font-bold"
            style={{ color: "var(--err)" }}
          >
            {ui.loadError}
          </h1>
          {errorMessage && (
            <p
              className="text-xs font-mono break-all"
              style={{ color: "var(--muted)" }}
            >
              {errorMessage}
            </p>
          )}
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--on-accent)",
            }}
          >
            {lang === "ko" ? "다시 불러오기" : "Retry"}
          </button>
        </div>
      </div>
    );
  }

  // Lightweight embed widget mode (?embed=1)
  if (route.embed) {
    return (
      <EmbedWidget index={index} route={route} lang={lang} theme={theme} />
    );
  }

  const frozenDate = index.bundle.frozen_at_utc.slice(0, 10);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}
    >
      <SiteHeader
        lang={lang}
        theme={theme}
        activeTab={route.tab}
        totalEvents={index.bundle.events.length}
        onLangChange={handleLangChange}
        onThemeChange={handleThemeChange}
        onTabChange={handleTabChange}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {route.tab === "timeline" && (
          <TimelineView
            index={index}
            lang={lang}
            filters={filters}
            selectedEventId={route.selectedEventId}
            onFiltersChange={handleFiltersChange}
            onSelectEvent={handleSelectEvent}
            onSelectEntity={handleNavigateToEntity}
          />
        )}

        {route.tab === "lineage" && (
          <LineageView
            index={index}
            lang={lang}
            selectedTrack={route.lineageFilter}
            onSelectTrack={handleSelectTrack}
            onSelectEvent={handleSelectEvent}
            onSelectEntity={handleNavigateToEntity}
          />
        )}

        {route.tab === "wiki" && (
          <WikiView
            index={index}
            lang={lang}
            selectedEntityId={route.selectedEntityId}
            onSelectEntity={handleSelectEntityInWiki}
            onSelectEvent={handleSelectEvent}
          />
        )}
      </main>

      <EventDrawer
        index={index}
        eventId={route.selectedEventId}
        lang={lang}
        onClose={handleCloseEvent}
        onSelectEntity={handleNavigateToEntity}
      />

      <footer
        className="mt-10 border-t py-6 px-4 sm:px-6 text-xs"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
          color: "var(--muted)",
        }}
      >
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-medium" style={{ color: "var(--text)" }}>
              {ui.footerPrivacy}
            </p>
            <p>{ui.footerLicense}</p>
            <p className="font-mono text-[11px]">
              {index.bundle.freeze_version} · {frozenDate} ·{" "}
              {index.bundle.events.length} events ·{" "}
              {index.bundle.entities.length} entities ·{" "}
              {index.bundle.sources.length} primary sources ·{" "}
              {index.bundle.bridges.length} ARK bridges
            </p>
          </div>

          <nav
            aria-label={
              lang === "ko" ? "라이선스 및 머신 리더블 엔드포인트" : "License and machine-readable endpoints"
            }
            className="flex flex-wrap items-center gap-3 font-mono text-[11px]"
          >
            <a
              href="./LICENSE.txt"
              className="hover:underline font-semibold"
              style={{ color: "var(--accent)" }}
            >
              MITNC-1.0
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="./llms.txt"
              className="hover:underline"
              style={{ color: "var(--accent)" }}
            >
              llms.txt
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="./data/llms-chronicle.jsonl"
              className="hover:underline"
              style={{ color: "var(--accent)" }}
            >
              data/llms-chronicle.jsonl
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="./robots.txt"
              className="hover:underline"
              style={{ color: "var(--accent)" }}
            >
              robots.txt
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export default App;
