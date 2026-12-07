# Contributing to Vitrine

[Code of conduct](CODE_OF_CONDUCT.md)

## Report a bug or propose a work

Search [existing issues](https://github.com/felixpy/vitrine/issues) first, then open a [bug report or feature request](https://github.com/felixpy/vitrine/issues/new/choose). English and Simplified Chinese are both welcome.

For rendering or visual bugs, include the scene name or URL, steps to reproduce, expected and actual behavior, browser + GPU + OS details, and a screenshot or short clip.

## Set up locally

Use Node.js 22+ and `pnpm`.

```sh
pnpm install
pnpm dev
```

`pnpm install` sets up the repository’s Husky Git hooks (`pnpm hooks:install` reinstalls them).

- **Pre-commit (`lint-staged`)**: runs `oxfmt --check` and `oxlint` on staged files. Run `pnpm format` to auto-format and `pnpm lint:fix` to apply safe lint fixes.
- **Commit messages (`commitlint`)**: enforces [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) subjects, such as `feat(scene): add alpine snow cabin` or `fix(gallery): align card footer height`. Use the same convention for pull request titles.

## Add a new interactive 3D work

1. Scaffold a new scene directory:

   ```sh
   pnpm new:scene three-my-work --engine=three
   ```

2. Implement the scene under `src/scenes/three-my-work/`, filling out `meta.ts` with broad, reusable `tags` (e.g., `Urban`, `Nature`, `Architecture`, `Weather`, `Action`, `Particles`) and a concise implementation `prompt`.
3. Register the scene in `src/app/scene-registry.ts` (or let the auto-glob pick it up) and capture its hover preview clip and poster:

   ```sh
   node scripts/capture-previews.mjs three-my-work
   ```

4. Follow [.oxfmtrc.json](.oxfmtrc.json), [.oxlintrc.json](.oxlintrc.json), [.editorconfig](.editorconfig), and [AGENTS.md](AGENTS.md).

## Verify before opening a pull request

Run the full check suite locally:

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build
```

For visual changes, verify live WebGPU rendering in Chrome across both Day and Night gallery themes and attach before-and-after screenshots or recordings in the pull request.
