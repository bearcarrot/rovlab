# RoV LAB — UX/UI Audit

Date: 2026-11-10
Scope: source-level audit of the application routes and shared presentation components.

## Coverage

The route table in `src/App.tsx` contains 40 route entries and 37 lazy page exports. The audit covered the shared shell and navigation, the page modules, typography and theme tokens, reusable cards/badges, and the shared empty/error/loading states.

| Area | Routes / pages reviewed |
|---|---|
| Core game tools | Home, Heroes, Hero Detail, Tier List, Counter Pick, Combo, Draft Assistant, Matchup |
| Builds and game data | Item Build, Build Detail, Build Editor, Game Data, Game Data Detail, Patch Notes |
| Player and analytics | Stats, Matches, Favorites, Profile, Player Profile, User Profile |
| Community | Learn, Guide Detail, Guide Editor, My Guides, Feed, Notifications |
| Account and support | Login, Register, Forgot Password, Reset Password, Contact |
| Operations and legal | Admin Hub, Not Found, Privacy, Terms, Disclaimer, Data Sources, Community Guidelines |

## Existing system retained

- AppShell provides one responsive application shell and a shared `max-w-6xl` content boundary.
- Tailwind theme tokens already define the RoV LAB dark surfaces, accent gold, utility blue, text, border, and tier colors.
- Kanit is the display family and IBM Plex Sans Thai is currently loaded and configured for body text. Keep the loaded font family in sync with Tailwind configuration; do not silently rename it to a family that is not actually loaded.
- Shared Card, Badge, EmptyState, ErrorState, PageNav, and Toast components already exist.
- Page-specific narrower widths (for example auth forms, editor forms, feed and notifications) are intentional content constraints rather than defects.

## Changes in this audit

1. Standardized breadcrumb back control to a 40px touch target, with consistent hover and keyboard-focus treatment.
2. Standardized EmptyState and ErrorState spacing, minimum height, readable line-height, semantic status/alert roles, and retry touch target.
3. Added a reusable page-loading skeleton and connected it to the shared AppShell Suspense boundary so route transitions no longer reserve a large blank area.
4. Added a consistent visible keyboard-focus outline for links and common interactive controls.
5. Disabled pulse animation for reduced-motion users.
6. Aligned the browser theme-color with the actual RoV LAB background token.

## Controls and filter design-system standard

The goal is consistent visual language and interaction—not forcing every page to use the same control type. Choose the control based on the number of options, available space, and whether users need to compare options at a glance.

### Shared visual rules

- Use the existing dark theme tokens; do not introduce page-specific near-duplicate colors, gradients, shadows, radii, or border treatments for common controls.
- Align control heights within the same control group. Use a 44px minimum interactive target on touch-first controls; compact desktop density must not make mobile targets difficult to tap.
- Keep typography, icon sizing, horizontal padding, corner radius, border, focus ring, disabled state, and selected state consistent across pages.
- Provide visible focus, clear selected/active state, disabled state, and readable contrast. Do not communicate selection by color alone.
- Keep labels and placeholder language consistent and concise. Avoid using placeholder text as the only accessible label.
- Preserve existing business logic, URL/query state, keyboard behavior, and responsive layout when consolidating components.

### Button

- Establish a small shared set of semantic variants: primary (main action), secondary (supporting action), outline/neutral, and destructive.
- Standardize height, horizontal padding, icon-to-label gap, radius, font weight, focus ring, hover/pressed/disabled/loading states.
- One visually dominant primary action per local action group. Do not recolor every button as primary.
- Icon-only buttons require an accessible name and a sufficiently large touch target.

### Search

- Use one consistent search-field pattern: leading search icon, predictable input height, shared border/surface/focus treatment, and a clear action when a query is present.
- Search should not be visually confused with a select/dropdown. Search placeholder describes what is searchable.
- Keep debounce, submit behavior, and query persistence specific to the feature unless they are already shared; visual standardization must not silently change request volume or data behavior.

### Input and Textarea

- Standardize label placement, control height, padding, border, background, placeholder, focus, error, disabled, and helper-text styles.
- Validation message placement and spacing should be consistent. Errors must be textually identifiable, not only red borders.
- Use the correct input type and preserve native mobile keyboard behavior.
- Textarea height may vary by task, but its typography, border, focus, and validation language should match Input.

### Dropdown / Select versus Filter Chips

- **Use filter chips** for a small set of short, frequently compared choices that should remain visible (usually 2–5 options), such as sort modes or a small number of category/status filters. They support quick scanning and one-tap switching.
- **Use a dropdown/select** for longer option lists, infrequently changed settings, or filters where showing every option would create clutter (typically 6+ options, long labels, or constrained mobile layouts).
- For multi-select filters, use chips when the selected values should remain visible and the set is small; use a searchable multi-select/dropdown when the option set is large.
- Do not mix chips and dropdowns for the same kind of filter solely because different pages were implemented by different developers. Similar tasks with similar option counts should use the same pattern.
- Keep selected styling, option spacing, checkmarks, clear/reset behavior, and labels consistent. The control must make it clear whether it is single-select or multi-select.
- On mobile, prevent filter rows from wrapping into confusing fragments. Use horizontal scrolling or a deliberate compact layout where appropriate; do not hide active filters without an accessible way to inspect or clear them.
- Do not replace a chip group with a dropdown (or vice versa) without checking option count, frequency of use, screen width, accessibility, and existing interaction semantics.

### Filter behavior

- Keep filter placement and order predictable within each feature family: search first when present, then primary filters, then sort/order controls.
- Make active filters visually apparent and provide a clear-all action when multiple filters can be active.
- Preserve filter state when navigating or changing sort only where the current page already promises that behavior; do not add persistence or URL state as an incidental part of a styling pass.
- Empty results should explain that filters produced no matches and offer a clear path to reset them.

## Page-by-page controls inventory

The source inventory confirms that the app previously had no shared Button, Input, or Select primitive in `src/components/ui`. Search fields and filter chips were partly shared in the hero feature area, while several other pages repeated their own Tailwind markup.

| Page / feature family | Search | Filter pattern | Other controls / notes |
|---|---|---|---|
| Heroes | SearchField | Role + lane chips | Shared hero filter rows |
| Tier List | Page-specific search/state | Role + lane + tier chips | Shares hero filter rows |
| Counter Pick | SearchField | Role + lane chips | Search targets enemy hero list |
| Item Build | SearchField | Role + lane chips | Shares hero filter rows |
| Combo | SearchField | Community sort chips | Create action uses shared Button |
| Matchup | No free-text search in hero grid | Role + lane chips | Two hero selection slots; avoid changing selection semantics |
| Game Data | SearchField | Type/tier/color/tree chips | Type/tier chips now use shared FilterChip |
| Patch Notes | SearchField | Patch groups / hero selection | Search spans patch and hero details |
| Stats | SearchField | Role + lane chips | Metric and rank controls are feature-specific |
| Guide Editor / Build Editor | Not a listing search | Form selects / editor controls | Preserve editor-specific keyboard and validation behavior |
| Contact | Not a listing search | Topic dropdown | Topic select now uses shared Select |
| Login / Register / password pages | Not applicable | Not applicable | Form inputs and submit buttons remain form-specific |
| Admin announcements / community / combos / users | Search appears on several pages | Mixed chips and dropdowns | Admin-specific filters require a separate migration pass |
| Admin game data / import / balance / skills | Mostly not listing search | Native selects and form controls | Dense operational forms; migrate without changing data-entry behavior |
| Feed / Notifications / Favorites / profile pages | No consistent global search pattern | Contextual tabs/chips | Keep content-navigation controls distinct from filters |

### Shared controls introduced in this pass

- `src/components/ui/button.tsx`: semantic variants (primary, secondary, outline, ghost, destructive) and consistent touch/focus/disabled states.
- `src/components/ui/input.tsx`: shared text input sizing, surface, border, placeholder, focus, and disabled styles.
- `src/components/ui/select.tsx`: shared native select wrapper with consistent styling and a chevron indicator; native select semantics are retained.
- `src/components/ui/search-field.tsx`: shared search layout, icon, 44px field height, focus treatment, accessible label, and clear action. It uses the shared Input internally.
- `src/components/ui/filter-chip.tsx`: shared pressed-state filter chip with small/medium sizes and optional icon support. Existing hero filter imports remain compatible through the HeroFilters re-export.\n- `src/components/ui/textarea.tsx`: shared multiline field with consistent border, surface, spacing, focus, and disabled states.

### Adoption completed in this pass

- SearchField: Heroes, Counter Pick, Combo, Item Build, Game Data, Patch Notes, Stats, Admin Combos, Admin Community, Admin Users, and Admin Game Data.
- FilterChip: hero role/lane/tier filters, Game Data catalog filters, and admin announcement, feedback, combo, community, contact, sponsor, user, and Verified Rank status filters.
- Button: shared Button is adopted across all 12 admin pages for action controls, plus Combo primary create and Build Editor save; page-specific semantic variants and icon-only sizing remain explicit.
- Select: Contact topic selector, Guide Editor metadata/block fields, Admin Game Data editor and rank-asset filters, Admin Import/Balance dropdowns, and Admin Users controls.
- Input: SearchField uses the shared Input primitive; Guide Editor, Build Editor, Admin Game Data, Admin Maintenance, Admin Sponsors, Admin Announcements, Admin Users, and Verified Rank review fields use Input.\n- Textarea: Admin Maintenance, Admin Announcements, Admin Users, Admin Coach Feedback, Admin Contact, and Verified Rank review fields use the shared Textarea.\n- Auth pages and Contact retain their existing shared auth style tokens, now aligned to the same 44px control height and visible focus/disabled treatment.\n- No new dependencies, database queries, or Supabase behavior were added.

- Input: shared Input is now used by Login, Register, Forgot Password, Reset Password, Contact, Profile, Guide Editor, Build Editor, and Admin Game Data; hidden file inputs, checkboxes, and specialized upload controls intentionally remain native.
- SearchField: public Heroes, Counter Pick, Combo, Item Build, Game Data, Patch Notes, Stats, Community Tier Lists, Custom Tier Board, and Favorites; admin Announcements, Combos, Community, Users, and Game Data; Draft Assistant; and the searchable ImageSelect use the same clearable search control. Specialized match-review hero/item comboboxes use the shared SearchClearButton so their combobox keyboard and accessibility behavior remains intact.
- Form action sizing: shared auth style tokens keep submit/secondary actions at a consistent 44px minimum height with focus and disabled states.

### Filter control consistency rules

Use one selection pattern consistently for the same kind of task, while choosing the pattern by option count and interaction:

| Situation | Standard |
|---|---|
| 2–5 short, frequently switched options (e.g. lane, role, tier, sort) | Visible FilterChip row; single-select uses `aria-pressed`, active state uses the shared accent treatment |
| 6+ options, long labels, or options that need more vertical space | Shared Select dropdown |
| Searchable or hierarchical options | SearchField + list/combobox pattern, not a long chip row |
| Multiple independent toggles where users benefit from seeing every active choice | FilterChip multi-select; show a clear/reset action when useful |
| Tabs that change the page/content section | Keep semantic tabs; do not restyle them as filters just because they look like chips |
| Actions such as publish, delete, save, or choose a hero | Button/action controls, never FilterChip |

Avoid mixing dropdown and chip controls for equivalent filters on sibling pages. Do not force every page into chips: dense mobile layouts and long option sets should remain dropdowns. Preserve single-select versus multi-select semantics and the current filter query/state behavior.

### Remaining migration work

- Remaining admin list and operational controls need targeted adoption only where the control is functionally equivalent; keep moderation actions, destructive confirmations, and import flows semantically distinct.
- File inputs, checkboxes, textareas, and highly specialized editor controls remain native where their behavior differs. Preserve input types, autocomplete, validation, and mobile keyboard behavior.
- Feature-specific action buttons (hero slots, card selection, dialogs, icon-only actions, destructive confirmations) should keep their semantics and only adopt shared variants/classes where equivalent. Do not globally restyle all `button` elements. A few specialized admin controls (file upload, checkbox, pagination, moderation action buttons, and dense filter dropdowns) remain native or feature-specific by design; only standard text/select controls were migrated. These still need visual QA at mobile and desktop widths.
- Filter selection should be consistent by task, not by blanket rule: short, frequently switched option sets remain visible as chips; long/searchable lists remain dropdowns. Multi-select and single-select must stay explicit.

## Findings and follow-up

- Most feature page titles already use the same display font, 20px scale, and semibold weight. Home, Patch Notes, and detail/editor contexts have deliberate hierarchy variations; do not flatten these into one template.
- Main content width is standardized at the shell level, while selected pages use narrower inner widths for forms, feeds, notifications, and editing workflows.
- Many feature-specific cards and controls are composed inline with Tailwind classes. Continue consolidating only when patterns are truly equivalent; avoid a broad class replacement that changes interaction or feature-specific information density.
- The next controls-audit pass must inventory Button, Search, Input, Textarea, Dropdown/Select, Tabs, and filter-chip usage page-by-page. Record each occurrence, current interaction (single/multi-select, clear/reset, searchable), and responsive behavior before changing implementation.
- Consolidate equivalent patterns into shared primitives only after the inventory. Do not create a new component library or add dependencies when existing components and Tailwind utilities can meet the standard.
- The source audit does not prove visual parity across actual iOS Safari, Android Chrome, installed PWA, tablet, and desktop. Those require runtime screenshots and interaction checks. No production deployment or data-layer change is part of this audit.

## Manual visual QA checklist

- [ ] iPhone Safari and iOS installed PWA: safe areas, bottom navigation, drawers, keyboard, dialogs, horizontal overflow.
- [ ] Android Chrome and installed PWA: touch targets, viewport resizing, dialogs, bottom navigation.
- [ ] Tablet: navigation transition, grid density, form widths.
- [ ] Desktop: sidebar, content max width, hover/focus states, dense tables and cards.
- [ ] Loading, empty, error, and retry states on representative pages from each feature family.
- [ ] Button, Search, Input, Textarea, Dropdown/Select, and filter-chip consistency across representative feature families.
- [ ] Keyboard-only navigation and reduced-motion behavior.
