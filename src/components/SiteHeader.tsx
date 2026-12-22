import type { ActiveTab, Lang, Theme } from "@core/types";
import { buildArkUrl, buildBlogUrl, SITE_URLS } from "@core/router";
import { tUi } from "@i18n/messages";

export interface SiteHeaderProps {
  lang: Lang;
  theme: Theme;
  activeTab: ActiveTab;
  totalEvents: number;
  onLangChange: (l: Lang) => void;
  onThemeChange: (t: Theme) => void;
  onTabChange: (t: ActiveTab) => void;
}

const TABS: ReadonlyArray<{ id: ActiveTab; labelKey: "tabTimeline" | "tabLineage" | "tabWiki" }> = [
  { id: "timeline", labelKey: "tabTimeline" },
  { id: "lineage", labelKey: "tabLineage" },
  { id: "wiki", labelKey: "tabWiki" },
];

export function SiteHeader({
  lang,
  theme,
  activeTab,
  totalEvents,
  onLangChange,
  onThemeChange,
  onTabChange,
}: SiteHeaderProps) {
  const ui = tUi(lang);
  const blogUrl = buildBlogUrl(lang);
  const arkUrl = buildArkUrl(SITE_URLS.modelArk, lang);
  const chronicleUrl = `${SITE_URLS.chronicle}?lang=${lang}`;
  const llmsUrl = `${import.meta.env.BASE_URL}llms.txt`;

  return (
    <header
      className="sticky top-0 z-30 border-b"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      {/* Top 3-site hub switcher bar (public-web-bridge-spec.md §2) */}
      <div
        className="border-b text-xs"
        style={{
          backgroundColor: "var(--surface2)",
          borderColor: "var(--border)",
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5">
          <nav
            aria-label={lang === "ko" ? "ArkNill 사이트 전환" : "ArkNill site switcher"}
            className="flex flex-wrap items-center gap-1.5"
          >
            <a
              href={blogUrl}
              className="rounded-md px-2 py-0.5 font-medium no-underline transition-colors hover:underline"
              style={{ color: "var(--muted)" }}
            >
              {ui.siteBlog}
            </a>
            <span aria-hidden="true" style={{ color: "var(--border)" }}>
              /
            </span>
            <a
              href={arkUrl}
              className="rounded-md px-2 py-0.5 font-medium no-underline transition-colors hover:underline"
              style={{ color: "var(--muted)" }}
            >
              {ui.siteArk}
            </a>
            <span aria-hidden="true" style={{ color: "var(--border)" }}>
              /
            </span>
            <a
              href={chronicleUrl}
              aria-current="page"
              className="rounded-md px-2 py-0.5 font-semibold no-underline"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {ui.siteChronicle}
            </a>
          </nav>

          <span
            className="hidden text-[11px] sm:inline"
            style={{ color: "var(--muted)" }}
          >
            {ui.brandSub}
          </span>
        </div>
      </div>

      {/* Main navigation bar */}
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Brand + E3 count badge */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => onTabChange("timeline")}
            className="flex items-center gap-2.5 rounded-lg text-left focus:outline-none focus-visible:ring-2"
            style={{ color: "var(--text)" }}
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--border)",
                color: "var(--accent)",
              }}
              aria-hidden="true"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <line
                  x1="3"
                  y1="12"
                  x2="21"
                  y2="12"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
                <line
                  x1="10"
                  y1="4"
                  x2="10"
                  y2="20"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeDasharray="2.5 2.5"
                />
                <circle cx="6" cy="12" r="2.2" fill="currentColor" />
                <circle cx="14.5" cy="8.5" r="2.3" fill="currentColor" />
                <circle cx="18.5" cy="15" r="2.3" fill="currentColor" />
              </svg>
            </span>
            <span className="flex flex-col leading-tight">
              <span className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight sm:text-lg">
                  {ui.siteChronicle}
                </span>
                <span
                  className="chr-pill font-mono text-[11px]"
                  style={{
                    backgroundColor: "var(--b-ok-bg)",
                    color: "var(--b-ok-fg)",
                  }}
                >
                  {totalEvents} E3
                </span>
              </span>
            </span>
          </button>
        </div>

        {/* Primary 3-tab switcher */}
        <div
          role="tablist"
          aria-label={lang === "ko" ? "주요 보기" : "Primary views"}
          className="order-3 flex w-full items-center gap-1 rounded-lg border p-1 sm:order-2 sm:w-auto"
          style={{
            backgroundColor: "var(--surface2)",
            borderColor: "var(--border)",
          }}
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onTabChange(tab.id)}
                className="flex-1 cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors sm:flex-initial sm:text-sm"
                style={{
                  backgroundColor: isActive ? "var(--accent)" : "transparent",
                  color: isActive ? "var(--on-accent)" : "var(--text)",
                }}
              >
                {ui[tab.labelKey]}
              </button>
            );
          })}
        </div>

        {/* Explicit click-only controls: KO/EN, Dark/Light, llms.txt */}
        <div className="order-2 flex items-center gap-2 sm:order-3">
          {/* KO / EN click-only toggle */}
          <div
            role="group"
            aria-label={lang === "ko" ? "언어 선택" : "Language selector"}
            className="inline-flex items-center rounded-lg border p-0.5 text-xs font-semibold"
            style={{
              backgroundColor: "var(--surface2)",
              borderColor: "var(--border)",
            }}
          >
            <button
              type="button"
              aria-pressed={lang === "ko"}
              onClick={() => onLangChange("ko")}
              className="cursor-pointer rounded-md px-2 py-1 transition-colors"
              style={{
                backgroundColor: lang === "ko" ? "var(--accent)" : "transparent",
                color: lang === "ko" ? "var(--on-accent)" : "var(--muted)",
              }}
            >
              KO
            </button>
            <button
              type="button"
              aria-pressed={lang === "en"}
              onClick={() => onLangChange("en")}
              className="cursor-pointer rounded-md px-2 py-1 transition-colors"
              style={{
                backgroundColor: lang === "en" ? "var(--accent)" : "transparent",
                color: lang === "en" ? "var(--on-accent)" : "var(--muted)",
              }}
            >
              EN
            </button>
          </div>

          {/* Dark / Light click-only toggle */}
          <button
            type="button"
            onClick={() => onThemeChange(theme === "dark" ? "light" : "dark")}
            aria-label={
              theme === "dark"
                ? lang === "ko"
                  ? "라이트 테마로 전환"
                  : "Switch to light theme"
                : lang === "ko"
                  ? "다크 테마로 전환"
                  : "Switch to dark theme"
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: "var(--surface2)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          >
            {theme === "dark" ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.8" />
                <path
                  d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M20.2 14.8A8.5 8.5 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            <span className="hidden md:inline">
              {theme === "dark" ? ui.themeLight : ui.themeDark}
            </span>
          </button>

          {/* Compact llms.txt link */}
          <a
            href={llmsUrl}
            className="inline-flex items-center rounded-lg border px-2 py-1.5 font-mono text-[11px] font-semibold no-underline transition-colors hover:underline"
            style={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
              color: "var(--muted)",
            }}
            title="Machine-readable English summary for LLMs & agents"
          >
            llms.txt
          </a>
        </div>
      </div>
    </header>
  );
}
