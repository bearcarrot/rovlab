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

## Current release

- Branch: `1.0.0`
- Base: `main`
- Scope: GitHub Issues #489–#495
