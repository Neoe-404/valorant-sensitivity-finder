# Repository Guidelines

## Project Structure & Module Organization

This is a VALORANT sensitivity finder built with Next.js App Router, React, and TypeScript.

- `app/`: routes for setup, testing, results, and history; shared layout and `globals.css`.
- `components/`: aim arena, interactive test scenes, result charts, and layout UI. `components/tests/` contains application features, not unit tests.
- `hooks/`: pointer lock, mouse tracking, and session orchestration.
- `lib/`: scoring, sensitivity search, statistics, analysis, and browser storage.
- `types/`: shared data models; `tests/`: Vitest unit tests.

Aim visuals are drawn with Canvas; Tailwind design tokens live in `app/globals.css`. Keep generated `.next/` files and dependencies out of changes.

## Build, Test, and Development Commands

- `npm ci`: install dependencies from `package-lock.json`.
- `npm run dev`: start development at `http://localhost:3000`.
- `npm run build`: create the production build; `npm start`: serve it.
- `npm run lint`: run ESLint with Next.js and TypeScript rules.
- `npm run typecheck`: check strict TypeScript without emitting JavaScript.
- `npm test`: run all unit tests; `npm run test:watch`: rerun interactively.

## Build Hygiene (Round 20)

- `npm run bundle-size` after `npm run build`: asserts total client JS ≤ 1.5 MB and largest single chunk ≤ 400 KB (`scripts/check-bundle-size.mjs`, dependency-free on purpose — no `@next/bundle-analyzer`). CI runs it after the Pages export build. Raise a budget only deliberately, in the commit that justifies the growth.
- Content-Security-Policy is a `<meta>` tag in `app/layout.tsx` (GitHub Pages cannot set response headers). `script-src`/`style-src` need `'unsafe-inline'` because the static export emits inline RSC-payload scripts and inline styles; `frame-ancestors` is ignored in `<meta>` tags, so it is a known gap — move the policy to headers and switch to nonces if hosting ever changes.
- Dependabot (`.github/dependabot.yml`): weekly npm PRs, Mondays 03:00 Asia/Shanghai, max 5 open. Next.js / React major bumps are ignored — those are deliberate, scheduled upgrades, and need a manual `/test` pointer-lock smoke check before merging.

## Coding Style & Naming Conventions

Match existing two-space indentation, double quotes, and semicolons. Use PascalCase component files (`ScoreCard.tsx`), `use`-prefixed hooks (`usePointerLock.ts`), and kebab-case utility modules (`mouse-math.ts`). Prefer shared types and the `@/` alias in application imports. Tests use relative imports. ESLint is configured; Prettier is configured (`.prettierrc.json`: 2-space, double quotes, semicolons, print width 100) — run `npm run format` on files you touch and keep `npm run format:check` passing for them. A one-time whole-repo `npm run format` pass has not been done yet: 71 pre-existing files predate Prettier and would create a large rewrap-only diff, so `format:check` is not gated in CI until that pass lands as its own commit.

Keep scoring and search logic independent of UI. Preserve ref-driven Canvas animation to avoid React updates on every frame. Reuse existing Tailwind tokens.

## Testing Guidelines

Vitest runs in Node and discovers `tests/**/*.test.ts`. Use descriptive `describe`/`it` cases, deterministic fixtures, and browser API mocks where needed. Cover changed calculations, boundary inputs, and storage behavior. No coverage threshold is configured.

Before submitting, run tests, lint, typecheck, and build. For interaction changes, manually check pointer lock, Escape/pause/resume, and the setup-to-results flow on desktop; `/test?debug=true` exposes diagnostic data.

## Commit & Pull Request Guidelines

Git history is unavailable in this checkout, so existing commit conventions cannot be verified. Use concise imperative subjects, such as `Fix sensitivity boundary handling`.

PRs should explain the behavior change, link relevant issues, list validation performed, and include screenshots for UI changes. Highlight scoring or storage-format changes explicitly.

## Data & Configuration

Settings and history use localStorage through `lib/storage.ts`; preserve SSR safety and compatibility with saved records. Derive reported performance from actual mouse measurements. Keep secrets out of source; `.env*` files are ignored.
