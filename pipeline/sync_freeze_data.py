#!/usr/bin/env python3
"""Sync frozen MVP-v1-FREEZE public projection into llm-chronicle/public/data and validate Zero-Leak.

Usage:
  python3 -I -B pipeline/sync_freeze_data.py
  python3 -I -B pipeline/sync_freeze_data.py --validate-only
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = REPO_DIR / "public"
OUT_DATA_DIR = PUBLIC_DIR / "data"

FORBIDDEN_PATTERNS = [
    "/home/",
    "/Users/",
    "C:\\Users\\",
    "●",
    "⚠",
    "RAG #",
    "Phase 0",
]

FORBIDDEN_REGEXES = [
    ("regex:Phase-0", re.compile(r"\bPhase\s*0\b", re.I)),
    ("regex:internal-audit-id", re.compile(r"\bS4-\d{3}\b")),
]

HTTPS_RE = re.compile(r"^https://[^\s/$.?#][^\s]*$", re.I)

ROADMAP_TRACK_META = [
    {"id": "attn", "name_ko": "어텐션 & 장문맥 메모리", "name_en": "Attention & Long-Context Memory"},
    {"id": "moe", "name_ko": "희소 MoE & 라우팅", "name_en": "Sparse MoE & Routing"},
    {"id": "spec", "name_ko": "투기적 디코딩 & MTP", "name_en": "Speculative Decoding & MTP"},
    {"id": "engine", "name_ko": "추론 엔진 & 커널", "name_en": "Inference Engines & Kernels"},
    {"id": "frontier_domains", "name_ko": "멀티모달·에이전트·월드모델", "name_en": "Multimodal, Agents & World Models"},
]


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def scan_zero_leak(text: str, label: str) -> list[str]:
    errs: list[str] = []
    masked = re.sub(r"https?://[^\s\"']+/home/", "https://URL_MASKED/", text)
    for pat in FORBIDDEN_PATTERNS:
        target = masked if pat == "/home/" else text
        if pat.lower() in target.lower():
            errs.append(f"{label}: forbidden pattern {pat!r}")
    for rx_name, rx in FORBIDDEN_REGEXES:
        if rx.search(text):
            errs.append(f"{label}: forbidden regex {rx_name}")
    return errs


def build_data(freeze_dir: Path, ark_data_dir: Path | None) -> None:
    if not freeze_dir.exists():
        raise FileNotFoundError(f"Freeze snapshot not found: {freeze_dir}")
    OUT_DATA_DIR.mkdir(parents=True, exist_ok=True)

    manifest = json.loads((freeze_dir / "MANIFEST.json").read_text(encoding="utf-8"))
    entities = json.loads((freeze_dir / "entities.json").read_text(encoding="utf-8"))
    events = json.loads((freeze_dir / "events.json").read_text(encoding="utf-8"))
    claims = json.loads((freeze_dir / "claims.json").read_text(encoding="utf-8"))
    sources = json.loads((freeze_dir / "sources.json").read_text(encoding="utf-8"))
    bridges = json.loads((freeze_dir / "bridges.json").read_text(encoding="utf-8"))

    # Populate roadmap_tracks families from ARK taxonomy (if present) with deterministic fallback from bridges
    track_families: dict[str, list[str]] = {m["id"]: [] for m in ROADMAP_TRACK_META}
    ark_taxonomy = (ark_data_dir / "taxonomy.json") if ark_data_dir else None
    if ark_taxonomy and ark_taxonomy.exists():
        tax = json.loads(ark_taxonomy.read_text(encoding="utf-8"))
        for trk in tax.get("roadmapTracks", []):
            tid = trk.get("id")
            if tid in track_families:
                for fid in trk.get("families", []):
                    if fid not in track_families[tid]:
                        track_families[tid].append(fid)
    for br in bridges:
        if br.get("chronicle_kind") == "architecture" and br.get("ark_family_id"):
            fid = br["ark_family_id"]
            for tid in br.get("ark_roadmap_tracks") or []:
                if tid in track_families and fid not in track_families[tid]:
                    track_families[tid].append(fid)
    roadmap_tracks = [
        {**m, "families": sorted(track_families.get(m["id"], []))}
        for m in ROADMAP_TRACK_META
    ]

    bundle = {
        "version": "1.0.0",
        "freeze_version": manifest["freeze_version"],
        "frozen_at_utc": manifest["frozen_at_utc"],
        "schema_version": manifest["schema_version"],
        "license": "LicenseRef-MITNC-1.0",
        "eras": manifest["eras"],
        "roadmap_tracks": roadmap_tracks,
        "events": events,
        "entities": entities,
        "claims": claims,
        "sources": sources,
        "bridges": bridges,
    }

    # 1. Write chronicle-bundle.json
    bundle_text = json.dumps(bundle, ensure_ascii=False, separators=(",", ":")) + "\n"
    (OUT_DATA_DIR / "chronicle-bundle.json").write_text(bundle_text, encoding="utf-8")

    # 2. Write bridge-map.json (for 3-site CI verification)
    bridge_map = {
        "version": "1.0.0",
        "frozen_at_utc": manifest["frozen_at_utc"],
        "sites": {
            "blog": "https://arknill.github.io/",
            "model_ark": "https://arknill.github.io/open-weight-model-ark-202612/",
            "llm_chronicle": "https://arknill.github.io/llm-chronicle/",
        },
        "count": len(bridges),
        "bridges": bridges,
    }
    bridge_text = json.dumps(bridge_map, ensure_ascii=False, indent=2) + "\n"
    (OUT_DATA_DIR / "bridge-map.json").write_text(bridge_text, encoding="utf-8")

    # 3. Write compact llms-chronicle.jsonl (301 events, agent-friendly)
    ent_by_id = {e["entity_id"]: e["canonical_name"] for e in entities}
    src_by_id = {s["source_id"]: s for s in sources}
    clm_by_ev: dict[str, list[dict]] = {}
    for c in claims:
        clm_by_ev.setdefault(c["event_id"], []).append(c)
    br_by_ev: dict[str, list[dict]] = {}
    for b in bridges:
        if b["chronicle_kind"] == "event":
            br_by_ev.setdefault(b["chronicle_id"], []).append(b)

    jsonl_lines = []
    for ev in events:
        ev_urls = []
        for c in clm_by_ev.get(ev["event_id"], []):
            u = (src_by_id.get(c["source_id"]) or {}).get("canonical_url")
            if u and u not in ev_urls:
                ev_urls.append(u)
        ev_bridges = [
            {"ark_model_id": b.get("ark_model_id"), "ark_family_id": b.get("ark_family_id"), "deeplink": b.get("ark_deeplink")}
            for b in br_by_ev.get(ev["event_id"], [])
        ]
        row = {
            "id": ev["event_id"],
            "date": ev["date_value"],
            "precision": ev["date_precision"],
            "role": ev["date_role"],
            "tier": ev["era_tier"],
            "era": ev["era_id"],
            "type": ev["event_type"],
            "title_en": ev["title_en"],
            "title_ko": ev["title_ko"],
            "actors": [ent_by_id.get(a, a) for a in ev.get("actor_ids", [])],
            "topics": ev.get("topics", []),
            "grade": ev["evidence_grade"],
            "urls": ev_urls[:3],
            "ark": ev_bridges,
        }
        jsonl_lines.append(json.dumps(row, ensure_ascii=False))
    jsonl_text = "\n".join(jsonl_lines) + "\n"
    (OUT_DATA_DIR / "llms-chronicle.jsonl").write_text(jsonl_text, encoding="utf-8")

    # 4. Write public/data/manifest.json
    files_meta = {}
    for fn in ("chronicle-bundle.json", "bridge-map.json", "llms-chronicle.jsonl"):
        p = OUT_DATA_DIR / fn
        raw = p.read_bytes()
        files_meta[fn] = {"bytes": len(raw), "sha256": sha256_bytes(raw)}
    pub_manifest = {
        "version": "1.0.0",
        "freeze_version": manifest["freeze_version"],
        "frozen_at_utc": manifest["frozen_at_utc"],
        "schema_version": manifest["schema_version"],
        "license": "LicenseRef-MITNC-1.0",
        "counts": {
            "events": len(events),
            "before_chatgpt": sum(1 for e in events if e["era_tier"] == "before_chatgpt"),
            "after_chatgpt": sum(1 for e in events if e["era_tier"] == "after_chatgpt"),
            "entities": len(entities),
            "claims": len(claims),
            "sources": len(sources),
            "bridges": len(bridges),
        },
        "event_by_era": dict(sorted(Counter(e["era_id"] for e in events).items())),
        "files": files_meta,
    }
    (OUT_DATA_DIR / "manifest.json").write_text(json.dumps(pub_manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # 5. Write English-fixed public/llms.txt
    before_n = pub_manifest["counts"]["before_chatgpt"]
    after_n = pub_manifest["counts"]["after_chatgpt"]
    llms_txt = f"""# LLM Chronicle & Wiki (1943–2026)

> Primary-source verified interactive dual-tier LLM timeline (Before/After ChatGPT), 5-track architecture lineages, and entity wiki: {len(events)} E3 events ({before_n} Before ChatGPT, {after_n} After ChatGPT), {len(entities)} entities, {len(claims)} claims, {len(sources)} primary sources, and {len(bridges)} Open-Weight Model Ark bridges. 100% static client-side, click-based language/theme switcher (zero browser/hardware probing).

License: MITNC-1.0 (LicenseRef-MITNC-1.0; see Section 2) — https://arknill.github.io/llm-chronicle/LICENSE.txt (original code and summaries only; cited papers, announcements, and filings keep their original copyrights).
Crawler Policy: https://arknill.github.io/llm-chronicle/robots.txt (Anthropic crawlers disallowed).
Editorial Policy: Non-filtered historical indexing across all major open-weight and frontier labs (link-only primary citations).

## Endpoints
- Web App: https://arknill.github.io/llm-chronicle/
- GitHub: https://github.com/ArkNill/llm-chronicle
- Compact JSONL ({len(events)} events, LLM/agent default): https://arknill.github.io/llm-chronicle/data/llms-chronicle.jsonl
- Full Public Bundle (JSON): https://arknill.github.io/llm-chronicle/data/chronicle-bundle.json
- 3-Site Bridge Map (JSON): https://arknill.github.io/llm-chronicle/data/bridge-map.json
- Manifest & Checksums (JSON): https://arknill.github.io/llm-chronicle/data/manifest.json

## Hash Deep-Links & Embed Widget
- Dual-tier timeline: https://arknill.github.io/llm-chronicle/?lang=en#/timeline
- Era focus: https://arknill.github.io/llm-chronicle/?lang=en#/era/<era_id_or_YYYY>
- Architecture lineage: https://arknill.github.io/llm-chronicle/?lang=en#/lineage/<track_or_family_id>
- Entity / person wiki: https://arknill.github.io/llm-chronicle/?lang=en#/person/<slug>
- Event / model detail: https://arknill.github.io/llm-chronicle/?lang=en#/event/<event_id>
- Lightweight embed widget: https://arknill.github.io/llm-chronicle/?embed=1&lineage=<id>&era=<YYYY>&lang=en

## Companion Sites (Same Origin)
- Blog & Portfolio: https://arknill.github.io/
- Open-Weight Model Ark: https://arknill.github.io/open-weight-model-ark-202612/

## Key Fields (llms-chronicle.jsonl)
- `id`, `date` (pure UTC ISO calendar string, never timezone-shifted), `precision` (`day|month|year|range`), `role`
- `tier` (`before_chatgpt|after_chatgpt`), `era` (`pre-g0|pre-g1|main-y0..main-y4`), `type`, `title_en`, `title_ko`
- `actors`, `topics`, `grade` (`E3`), `urls` (primary HTTPS citations), `ark` (Model Ark bridge targets)
"""
    (PUBLIC_DIR / "llms.txt").write_text(llms_txt, encoding="utf-8")
    print(f"Synced MVP-v1-FREEZE -> {OUT_DATA_DIR} ({len(events)} events, {len(entities)} entities, {len(bridges)} bridges)")


def validate_public_outputs(ark_data_dir: Path | None = None) -> None:
    errors: list[str] = []
    bundle_path = OUT_DATA_DIR / "chronicle-bundle.json"
    bridge_path = OUT_DATA_DIR / "bridge-map.json"
    jsonl_path = OUT_DATA_DIR / "llms-chronicle.jsonl"
    llms_path = PUBLIC_DIR / "llms.txt"

    for p in (bundle_path, bridge_path, jsonl_path, llms_path):
        if not p.exists():
            errors.append(f"Missing output file: {p}")
            continue
        errors.extend(scan_zero_leak(p.read_text(encoding="utf-8"), p.name))

    if bundle_path.exists():
        b = json.loads(bundle_path.read_text(encoding="utf-8"))
        ev_ids = {e["event_id"] for e in b["events"]}
        ent_ids = {e["entity_id"] for e in b["entities"]}
        src_by_id = {s["source_id"]: s for s in b["sources"]}

        # Parent-intersection & E3/E2 grade checks
        for ev in b["events"]:
            if ev.get("evidence_grade") not in ("E3", "E2"):
                errors.append(f"Unverified event in public bundle: {ev['event_id']}")
            if not (ev.get("title_en") or "").strip():
                errors.append(f"Missing title_en: {ev['event_id']}")
            if not ev.get("actor_ids"):
                errors.append(f"Missing actor_ids: {ev['event_id']}")
        for c in b["claims"]:
            if c["event_id"] not in ev_ids:
                errors.append(f"Claim references non-public event: {c['claim_id']} -> {c['event_id']}")
            if c["source_id"] not in src_by_id:
                errors.append(f"Claim references missing source: {c['claim_id']} -> {c['source_id']}")
            if "reviewer" in c or "internal" in c:
                errors.append(f"Internal field leaked on claim: {c['claim_id']}")
        for s in b["sources"]:
            if not HTTPS_RE.match(str(s.get("canonical_url") or "")):
                errors.append(f"Non-HTTPS public source: {s['source_id']} -> {s.get('canonical_url')}")

        # Bridge ID integrity (also cross-check ARK catalog if present locally)
        ark_ids = set()
        ark_families = set()
        ark_catalog = (ark_data_dir / "catalog.json") if ark_data_dir else None
        ark_taxonomy = (ark_data_dir / "taxonomy.json") if ark_data_dir else None
        if ark_catalog and ark_catalog.exists():
            cat = json.loads(ark_catalog.read_text(encoding="utf-8"))
            for sh in cat.get("sheets", []):
                for row in sh.get("rows", []):
                    ark_ids.add(row["id"])
        if ark_taxonomy and ark_taxonomy.exists():
            tax = json.loads(ark_taxonomy.read_text(encoding="utf-8"))
            ark_families = set(tax.get("archFamilies", {}).keys())

        for br in b["bridges"]:
            if br["chronicle_kind"] == "event" and br["chronicle_id"] not in ev_ids:
                errors.append(f"Broken event bridge: {br['bridge_id']}")
            if br["chronicle_kind"] != "event" and br["chronicle_id"] not in ent_ids:
                errors.append(f"Broken entity bridge: {br['bridge_id']}")
            if br.get("ark_model_id"):
                if not str(br["ark_model_id"]).startswith("1_"):
                    errors.append(f"Non-s1 ARK model bridge: {br['bridge_id']} -> {br['ark_model_id']}")
                if ark_ids and br["ark_model_id"] not in ark_ids:
                    errors.append(f"Unknown ARK model ID: {br['bridge_id']} -> {br['ark_model_id']}")
            if ark_families and br.get("ark_family_id") and br["ark_family_id"] not in ark_families:
                errors.append(f"Unknown ARK family ID: {br['bridge_id']} -> {br['ark_family_id']}")

    if errors:
        print(f"VALIDATION FAILED ({len(errors)} errors):")
        for e in errors[:20]:
            print(" ", e)
        sys.exit(1)
    print("PUBLIC DATA VALIDATION PASSED (0 leaks, 0 broken bridges, 100% E3/E2 public projection)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--validate-only", action="store_true")
    ap.add_argument("--freeze-dir", type=Path, default=Path(os.environ["CHRONICLE_FREEZE_DIR"]) if os.environ.get("CHRONICLE_FREEZE_DIR") else None)
    ap.add_argument("--ark-data-dir", type=Path, default=Path(os.environ["ARK_DATA_DIR"]) if os.environ.get("ARK_DATA_DIR") else None)
    args = ap.parse_args()
    if not args.validate_only:
        if args.freeze_dir is None:
            raise SystemExit("Pass --freeze-dir or set CHRONICLE_FREEZE_DIR to sync from a frozen snapshot.")
        build_data(args.freeze_dir, args.ark_data_dir)
    validate_public_outputs(args.ark_data_dir)


if __name__ == "__main__":
    main()
