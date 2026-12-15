# RoV LAB versioning

RoV LAB uses Semantic Versioning for release branches and the application package version.

## Branch convention

- `MAJOR.MINOR.PATCH` (for example, `1.0.0`) is the release branch name.
- Start a release branch from the latest approved `main`.
- Keep all work for that release on its version branch. Do not commit release work directly to `main`.
- Open one pull request from the version branch to `main` after the release scope and checks are complete.
- Merge and deploy only after review and explicit approval.

## Version increments

- **PATCH** (`1.0.1`): backward-compatible bug fixes and small corrections.
- **MINOR** (`1.1.0`): backward-compatible features and enhancements.
- **MAJOR** (`2.0.0`): breaking changes or major product/platform transitions.

For each release, update `package.json` and add a dated entry to `CHANGELOG.md` listing the Issues included.

Add player-facing notes (Thai, one short sentence per item) to `src/features/whatsNew/releases.ts` only for versions ending in `.0` (for example, `1.7.0`). PATCH releases such as `1.7.1` or `1.7.4` do not get separate "มีอะไรใหม่" entries. The newest note must match the current `MAJOR.MINOR.0` release; use `items: []` if that release has nothing to announce. The menu shows the available major/minor release notes, while the automatic popup appears once when a new announced version is available.

## Current release

- Branch: `1.0.0`
- Base: `main`
- Scope: GitHub Issues #489–#495
