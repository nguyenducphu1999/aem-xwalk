# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

General project instructions (EDS conventions, code style, block structure, publishing process) live in AGENTS.md:

@AGENTS.md

## Repo-specific notes (supplements / corrections to AGENTS.md)

### Commands
- `npm run lint` — ESLint (JS **and** JSON, including `eslint-plugin-xwalk` model rules) + Stylelint. This is the only CI check (`.github/workflows/main.yaml`). There is no test suite.
- `npm run lint:js` / `npm run lint:css` — run one linter only.
- `npm run build:json` — regenerate the aggregated Universal Editor files from the partials.
- Local dev: `npx -y @adobe/aem-cli up --no-open --forward-browser-logs` (add `--html-folder drafts` to serve static test pages from `drafts/`).

### Universal Editor model aggregation
- The generated root files are `component-models.json`, `component-definition.json` (singular, not "definitions") and `component-filters.json`. Do not edit them by hand.
- They are built by `merge-json-cli` from `models/_component-*.json`. Those files use `"...": "path#/key"` spread references that pull in `models/_*.json` (default content, section, page) and every `blocks/*/_*.json`. A new block's `_blockname.json` is picked up automatically. To make the block insertable in a section, add its id to the section filter in `models/_section.json`.
- The Husky pre-commit hook (`.husky/pre-commit.mjs`) runs `build:json` and stages the three generated files whenever a staged file matches `_*.json`. Running `build:json` by hand is still needed to test locally before committing.
- `xwalk.json` turns on the xwalk `multi-field` feature.

### Content source
- `fstab.yaml` mounts `/` to an AEM Cloud Service author (`markup` type). Content is authored in Universal Editor, not in Google Docs or SharePoint.

### Decoration and Universal Editor instrumentation
- When a block rebuilds its DOM, it must keep the Universal Editor `data-aue-*` and `data-richtext-*` attributes by calling `moveInstrumentation(from, to)` from `scripts/scripts.js`. Otherwise editing in UE breaks for those elements. `cards`, `carousel`, `tabs`, `category-tiles`, `product-carousel` and `promo-banner` are working examples.
- `scripts/editor-support.js` re-decorates content in place when UE sends a content patch: sanitizes it with DOMPurify, then replaces the main, block or section and calls `decorateMain`, `decorateBlock` and `loadBlock` again. Block `decorate()` functions therefore have to be safe to run again on fresh markup. `editor-support-rte.js` handles richtext instrumentation.
- `decorateButtons` in `scripts.js` turns a link into a button only when it is the only content of its paragraph **and** is wrapped in bold/italic: `strong` → `.primary`, `em` → `.secondary`, both → `.accent`.
- The page language is hard-coded to Vietnamese (`document.documentElement.lang = 'vi'` in `loadEager`).

### Skills (Adobe `aem-edge-delivery-services`)
Adobe's EDS skills are available two ways: as the plugin enabled in `.claude/settings.json`, and as a copy vendored into `.claude/skills/` (copied from plugin v1.3.10; to update, re-copy from the plugin cache). Check the relevant skill before working from memory, because the boilerplate changes faster than training data.

This is a Universal Editor (xwalk) project. Content is authored in AEM, not in DA, Word or Google Docs. Use:
- **New block, or a change to what authors enter:** `content-driven-development` → `content-modeling` (decide the structure) → `ue-component-model` (write `_blockname.json`, register in the `models/_section.json` filter, run `build:json`) → `building-blocks` (JS/CSS).
- **Code-only change** (CSS, JS bug, `scripts.js`, performance): `building-blocks`.
- **Look for an existing block to start from:** `block-collection-and-party`.
- **Local dev server problems:** `aem-cli`.
- **Tests or browser validation before a PR:** `testing-blocks`. **Find real pages that use a block:** `find-test-content`.
- **Review a PR or diff:** `code-review`.
- **Migrate an existing site:** `brand-setup`, `migrate-header`, `page-import` (+ `preview-import`). Its helper skills `scrape-webpage`, `identify-page-structure`, `page-decomposition`, `authoring-analysis` and `generate-import-html` are called by `page-import` and are not used directly. Its output is DA-style HTML, so in this project treat it as test content or a reference, not something to publish directly.

These skills target DA / document authoring, so do **not** use them here: `da-content`, `da-auth`, `aem-layout-view`, `aem-block-library`, `figma-to-content`, `snowflake`, `create-site`. Also skip `slicc-handoff` unless the user asks for SLICC.

### Serving
- `.hlxignore` excludes files starting with `_` (so model partials are never served), plus `*.md` and dotfiles.
