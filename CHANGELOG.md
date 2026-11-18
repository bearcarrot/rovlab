# Changelog

All notable changes to RoV LAB are documented here.

## [1.0.0] - 2026-11-18

### Fixed
- #489 Remember the last Liquipedia Pro Stats URL only after the importer validates and successfully reads its data. Restore it after refresh; fall back to the RPL URL when no validated URL is stored.
- #490 Prevent the profile action menu from being clipped by the profile header card.
- #491 Make Patch Notes hero icons 40px and horizontally scrollable without wrapping.
- #495 Fix the Item Build React hook-order error by calling coach quick-chat hooks consistently while data loads.

### Added
- #493 Add a double-tap gesture on a hero portrait to toggle that hero in Favorites. A single tap continues to open the hero page.
- #494 Move Community reporting into a three-dot menu on Draft, Tier List, Combo, and Item Build cards. Admin-only hide and permanent-delete actions are shown after the shared admin-role check.
- #492 Update Draft Assistant and Tier List onboarding to explain draft modes, ranked ban controls, phase filters, and the lane-based Tier List editor.

### Notes
- No database migrations, production data changes, or Proxy changes are included in this version.
