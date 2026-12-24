# The Knowledge Atlas

A Docusaurus field guide to practical web architecture. Current topics cover browser ↔ backend authentication and authorization, identity and federation protocols (OAuth 2.0, OpenID Connect, SAML 2.0, SCIM provisioning, delegated flows, GNAP/UMA, verifiable credentials), cryptographic foundations, algorithm selection, and application patterns, X.509 certificates and public key infrastructure, networking and traffic management, web page rendering and delivery, messaging and event streaming systems, Linux distribution family trees (Debian/Ubuntu including Zorin OS, Arch, Slackware, Gentoo, SUSE/RHEL, and independent roots), system-design case studies (read receipts, watch progress, file sync, live location, distributed counters, reservations, autocomplete, adaptive bitrate, and cancellable generation), and AI-assisted security scanning (scoping and mapping, coverage ledgers, data-flow hunting, independent verification, and the assistant roles, tools, and guardrails that execute them).

## Develop

Requires Node.js 20.19 or newer and pnpm. Tool versions are pinned in `.tool-versions` (Node.js, Python, pnpm, and gitleaks) for [asdf](https://asdf-vm.com/):

```sh
asdf install
pip install -r requirements.txt
pre-commit install
pre-commit install --hook-type commit-msg
pnpm install
pnpm start
```

Docusaurus serves the site at `http://localhost:3000` with live reload.

## Quiz

The **Quiz** page (`/quiz`, linked from the top navigation) generates self-test questions from the guides: choose topics or individual guides, a question count, difficulties (Foundational / Intermediate / Advanced), and Study mode (immediate feedback) or Exam mode (optionally timed, feedback at the end). Questions are hand-curated in `src/data/quiz/questions/*.json`, each citing the guide section it is drawn from; `pnpm quiz:validate` checks the bank (unique ids, one correct answer, anchors that resolve in the cited guide) and runs as part of `pnpm lint`.

Progress — the quiz in progress (resumable after reload), completed attempts, per-guide accuracy, and history — is stored only in the browser under the `localStorage` key `knowatlas-quiz:v1`. There is no account and nothing is sent to a server. The dashboard's **Reset all quiz progress** deletes it. A deep link pre-fills the setup with one guide: `/quiz?guide=networking/reverse-proxies`.

## Tools

Interactive tools are a regular documentation topic (`docs/tools/`) with its own sidebar: the top-navigation **Guides** and **Tools** items are equal `docSidebar` entries, and each opens a distinct left-hand list (Guides: the content topics; Tools: only the tools articles) — there is intentionally no custom tools menu widget. Each tool is one reusable React component embedded both in its Tools article and, where contextually useful, in the guide section that teaches the underlying concept:

- **Browser login** (`/docs/tools/browser-login`, `src/components/browser-login/`): runs the browser-only public-client sign-in flow — OpenID Connect authorization code with PKCE, or OAuth 2.0 only — against an authorization server you configure: discovery with exact issuer matching, redirect sign-in at the provider, direct token exchange, ID-token signature/claims validation against the provider JWKS, UserInfo, and RP-initiated logout. PKCE verifier/state/nonce live in `sessionStorage` only for the redirect round-trip; tokens are kept in page memory only and are never stored or sent anywhere except the configured provider endpoints. It never asks for a password or client secret.
- **Encryption key generator** (`/docs/tools/key-generator`, `src/components/KeyGenerator.tsx`): generates example keys with the Web Crypto API in the tab. The same component stays embedded in [Choosing cryptographic algorithms](docs/cryptography/algorithms.md).
- **Quiz** (`/quiz`): remains a standalone page (its setup/results views are an application, not an article) catalogued from the Tools topic overview; route and `?guide=` deep links are unchanged.

Adding a tool: implement it once as a component under `src/components/<tool>/`, add an article under `docs/tools/` following the guide template (frontmatter, Audience line, Test-yourself quiz line, Next section) embedding that component, add quiz questions for the new guide(s) in `src/data/quiz/questions/tools.json` plus topic registration in `src/data/quiz/topics.ts` (the bank validator requires questions for every guide), confirm the top-navigation Tools item and footer entries reach it (no per-tool navbar entry — the sidebar is the menu), and cross-link it from the guide section whose concept it demonstrates. Never fork the component for its article — embed the same one.

## Verify

```sh
pnpm typecheck
pnpm build
```

Or run both checks with `pnpm lint`. Formatting is enforced by pre-commit (Prettier for code and documents, YAML formatting for workflow files); `pnpm format` and `pnpm format:check` run the same Prettier configuration locally. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) via commitlint (see `commitlint.config.mjs`).

## CI/CD

This is a documentation-only repository: there is no release, tagging, or changelog automation.

- `Lint and Build` (`.github/workflows/ci.yml`) runs on pushes and pull requests to `main`: checkout, tool setup from `.tool-versions`, frozen pnpm install, then `pnpm lint` (TypeScript check plus a production build, which also validates links).
- `Check code/commit conventions` (`.github/workflows/pre-commit.yml`) runs the pre-commit hooks on pushes and pull requests to `main`. On pushes it may commit hook fixes (such as formatting) back to the branch; on pull requests it only reports.
- `Publish Docusaurus static site` (`.github/workflows/deploy.yml`) runs on pushes to `main` and manual dispatch: it builds the site and pushes the static output (no source) to the `cf-pages` branch. Any static host can serve that branch — GitHub Pages (**Settings → Pages → Source: Deploy from a branch**, folder `/ (root)`), Cloudflare Pages, Vercel, and so on.

Shared setup lives in `.github/actions/setup-tools` (asdf tools plus `requirements.txt`) and `.github/actions/setup-npm` (frozen pnpm install with caching).

## Deployment configuration

Set `DOCS_URL` to the public site origin and, when hosted below a subpath, set `DOCS_BASE_URL` (for example, `/knowatlas/`). In GitHub Actions, set the repository variables `DOCS_URL` and `DOCS_BASE_URL` to override the deploy workflow defaults (for example, for a custom domain, or `/knowatlas/` for a GitHub Pages project site); when they are unset, the workflow builds for `https://<owner>.github.io/` at the site root.

Content lives in `docs/`; the landing page is `src/pages/index.tsx`.

The build also publishes agent-readable exports at the site root — `llms.txt` (index), `llms-full.txt` (all guides in one file), and a per-page `.md` file beside each page's HTML — generated from rendered HTML by `@signalwire/docusaurus-plugin-llms-txt` (see `plugins` in `docusaurus.config.ts`).

## Add a topic

Each top-level folder under `docs/` is a topic with a generated landing page. Top-level topic categories are declared explicitly in `sidebars.ts` — one per topic, wrapping an autogenerated item for its folder — split between the `guidesSidebar` (content topics) and `toolsSidebar` (tools) so the top-navigation **Guides** and **Tools** items each open a distinct left sidebar. Nested collections such as `docs/cryptography/certificates-and-pki/` instead use a `_category_.json` inside their folder and are discovered automatically by the parent topic's autogenerated item.

Use `docs/authentication/`, `docs/identity-protocols/`, `docs/cryptography/`, and `docs/networking/` as complete examples. To add another topic, create its folder, add its explicit category block to the appropriate sidebar in `sidebars.ts`, register it in the quiz topics (`src/data/quiz/topics.ts`), then add the first article. For example, a future observability topic could begin with:

```md
---
title: Observability foundations
sidebar_position: 1
description: Connect metrics, logs, and traces to the behavior of a web system.
---
```

Keep article `sidebar_position` values scoped to their topic. Adding articles (or nested collections with `_category_.json`) inside an existing topic needs no sidebar edit; homepage and footer links are only for content you want to feature.

Agents working in this repository should load the project skill at `.opencode/skills/knowatlas-docs/SKILL.md`; it encodes the writing, structure, diagram, and verification conventions summarized above.

## Toolchain note

The site uses TypeScript 7 with the recommended Docusaurus compiler settings kept directly in `tsconfig.json`. The current `@docusaurus/tsconfig` preset still includes `baseUrl`, which TypeScript 7 has removed.
