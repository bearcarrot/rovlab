# Official Tier List Video PiP

## Implementation

The Official Tier List page now includes a PiP control when the official list is loaded and has visible results.

- Reuses the exact in-memory `grid`, lane columns, patch label, and rank label already rendered by the page.
- Draws a 16:9 compact Tier × Lane view to Canvas.
- Uses existing hero icon URLs; images are loaded only when the PiP renderer is mounted and cached for that component lifetime.
- Captures the Canvas at 1 FPS and requests native video PiP only after the user taps the button.
- Redraws when the selected lane, tier, role, rank, patch, or underlying list changes.
- Stops media tracks and detaches the video stream when PiP is closed or the component unmounts.

## Resource constraints

- No new Supabase queries, tables, migrations, RLS changes, polling, dependencies, or generated video files.
- No extra data fetching: the renderer consumes the existing page grid.
- The Canvas is redrawn on data changes and when a hero icon finishes loading, not on a continuous animation loop.
- The captured stream is limited to 1 FPS.
- Media tracks are stopped on close/unmount.

## Device test matrix

Test the real Tier List page over HTTPS on physical devices:

| Platform | Context | What to verify |
| --- | --- | --- |
| Android | Chrome tab | PiP opens and remains visible after switching to RoV |
| Android | Installed PWA | PiP remains visible after switching apps |
| iPhone | Safari tab | Check API availability and whether Canvas-backed video can enter PiP |
| iPhone | Home Screen PWA | Test separately; do not assume Safari behavior carries over |
| iPad | Safari | Check API availability and background behavior |

## Known limitations

- Browser API presence is only a capability signal; it does not guarantee OS-level PiP behavior or background playback on every device.
- iOS Safari and installed Home Screen web apps must be validated independently.
- Hero images are cross-origin assets. The production asset host must return suitable CORS headers for Canvas capture; otherwise icons may be omitted or capture may fail.
- The implementation does not claim universal iOS support. Unsupported browsers show a disabled PiP control with an explanation.

## Review checklist

- [ ] Typecheck and production build pass.
- [ ] Android Chrome tab verified.
- [ ] Android installed PWA verified.
- [ ] iPhone Safari verified.
- [ ] iPhone Home Screen PWA verified separately.
- [ ] PiP closes cleanly and media tracks stop.
- [ ] Switching filters updates the PiP frame without additional database requests.
