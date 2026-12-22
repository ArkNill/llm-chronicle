# LLM Chronicle & Wiki (1943–2026)

Primary-source verified interactive dual-tier LLM timeline (**Before / After ChatGPT**), 5-track architecture lineages, and entity wiki.

- **Coverage**: `301` primary-verified (`E3`) events (`69` Before ChatGPT · `232` After ChatGPT through `2026-12-21`), `270` entities (`116` people, `112` labs/orgs, `41` architecture families), `438` claims, `421` primary sources, and `66` Open-Weight Model Ark bridges.
- **Privacy & Architecture**: 100% static client-side (Vite + React 19 + TypeScript + Tailwind v4 + pure SVG), zero third-party CDNs/trackers, click-based language (`KO`/`EN`) and theme (`Dark`/`Light`) controls with zero browser/hardware probing.
- **3-Site Ecosystem**: Same-origin switcher and bidirectional hash deep-links connecting [Blog & Portfolio](https://arknill.github.io/), [Open-Weight Model Ark](https://arknill.github.io/open-weight-model-ark-202612/), and **LLM Chronicle**.
- **Agent / LLM Friendly**: Machine-readable [llms.txt](./public/llms.txt) and compact [llms-chronicle.jsonl](./public/data/llms-chronicle.jsonl).

## Local Commands

```bash
npm run data:sync      # Sync MVP-v1-FREEZE snapshot & validate Zero-Leak / bridges
npm run typecheck      # Strict TypeScript check
npm run test           # UTC calendar, router, bridge & Zero-Leak Vitest suite
npm run build          # Production static bundle (dist/)
```

## License & Contact

- Original code and summaries: **MITNC-1.0** (`LicenseRef-MITNC-1.0`, see [LICENSE](./LICENSE)). Cited papers, announcements, and filings remain under their respective upstream copyrights (link-only citations).
- Contact: `nillwithk343@gmail.com`
