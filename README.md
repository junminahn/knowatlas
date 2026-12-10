# The Knowledge Atlas

A Docusaurus field guide to practical web architecture. Current topics cover browser ↔ backend authentication and authorization, identity and federation protocols (OAuth 2.0, OpenID Connect, SAML 2.0, SCIM provisioning, delegated flows, GNAP/UMA, verifiable credentials), cryptographic foundations, algorithm selection, and application patterns, X.509 certificates and public key infrastructure, and networking and traffic management.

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

## Browser login tool

The **Browser login tool** (`/tools/browser-login`, linked from the top navigation) runs the browser-only public-client sign-in flow — OpenID Connect authorization code with PKCE, or OAuth 2.0 only — against an authorization server you configure: discovery with exact issuer matching, redirect sign-in at the provider, direct token exchange, ID-token signature/claims validation against the provider JWKS, UserInfo, and RP-initiated logout. Implementation lives in `src/components/browser-login/` (`oidc.ts` holds the protocol helpers). PKCE verifier/state/nonce live in `sessionStorage` only for the redirect round-trip; tokens are kept in page memory only and are never stored or sent anywhere except the configured provider endpoints. The tool is a demonstration against OPs configured for browser public clients — it never asks for a password or client secret.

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

Each top-level folder under `docs/` is a topic with its own `_category_.json` metadata and generated landing page. The sidebar and `/docs` topic index are generated automatically. Nested collections such as `docs/cryptography/certificates-and-pki/` use the same metadata pattern and are also discovered automatically.

Use `docs/authentication/`, `docs/identity-protocols/`, `docs/cryptography/`, and `docs/networking/` as complete examples. To add another topic, create its folder and `_category_.json`, then add the first article. For example, a future observability topic could begin with:

```md
---
title: Observability foundations
sidebar_position: 1
description: Connect metrics, logs, and traces to the behavior of a web system.
---
```

Keep article `sidebar_position` values scoped to their topic. No sidebar edit is needed when adding articles or topics; homepage and footer links are only for content you want to feature.

Agents working in this repository should load the project skill at `.opencode/skills/knowatlas-docs/SKILL.md`; it encodes the writing, structure, diagram, and verification conventions summarized above.

## Toolchain note

The site uses TypeScript 7 with the recommended Docusaurus compiler settings kept directly in `tsconfig.json`. The current `@docusaurus/tsconfig` preset still includes `baseUrl`, which TypeScript 7 has removed.
