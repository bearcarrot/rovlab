# Official Tier List Video PiP

## Implementation

The Official Tier List page now includes a PiP control when the official list is loaded and has visible results.

- Reuses the exact in-memory `grid`, lane columns, patch label, and rank label already rendered by the page.
- Draws a 16:9 compact Tier × Lane view to Canvas.
- Uses existing hero icon URLs; images are loaded only when the PiP renderer is mounted and cached for that component lifetime. Cross-origin URLs are requested with CORS so they cannot taint the canvas.
- Requests native video PiP only after the user taps the button (two taps: prepare, then open).
- Redraws when the selected lane, tier, role, rank, patch, or underlying list changes.
- Stops media tracks, revokes any blob URL and detaches the video when PiP is closed or the component unmounts.

## Video source per platform

| Browser | Video source | Why |
| --- | --- | --- |
| WebKit (iPhone / iPad / macOS Safari) | ~1.5 s clip of the canvas recorded with `MediaRecorder`, played as a looping `blob:` video | iOS WebKit does not allow Picture-in-Picture for a `<video>` backed by a `MediaStream`, and has a long-standing history of blank `canvas.captureStream()` playback |
| Chromium (Android Chrome, desktop) | `canvas.captureStream(1)` assigned to `srcObject` | Works directly with `requestPictureInPicture()` |

The recorded clip lives only in memory (`blob:` URL) and is never uploaded or stored.

## Resource constraints

- No new Supabase queries, tables, migrations, RLS changes, polling, dependencies, or uploaded/stored video files.
- No extra data fetching: the renderer consumes the existing page grid.
- The Canvas is redrawn on data changes and when a hero icon finishes loading, not on a continuous animation loop (WebKit's short recording redraws a single corner pixel every 100 ms for 1.5 s so the encoder receives frames).
- Chromium stream is limited to 1 FPS.
- Media tracks are stopped and the blob URL revoked on close/unmount.

## Device test matrix

Test the real Tier List page over HTTPS on physical devices:

| Platform | Context | What to verify |
| --- | --- | --- |
| Android | Chrome tab | PiP opens and remains visible after switching to RoV |
| Android | Installed PWA | PiP remains visible after switching apps |
| iPhone | Safari tab | Status shows `(mp4)` after the first tap; second tap opens PiP; closing the PiP window resets the button |
| iPhone | Home Screen PWA | Test separately; do not assume Safari behavior carries over |
| iPad | Safari | Check API availability and background behavior |

## Known limitations

- Browser API presence is only a capability signal; it does not guarantee OS-level PiP behavior or background playback on every device.
- iOS Safari and installed Home Screen web apps must be validated independently. Safari returns no error when it refuses PiP, so the UI checks the resulting presentation mode after ~0.8 s and reports a refusal.
- On WebKit the PiP window shows a snapshot taken when the user tapped "prepare". Changing filters afterwards does not update an already-open PiP window; close and prepare again.
- Hero images are cross-origin assets. The production asset host must return suitable CORS headers for Canvas capture; otherwise icons fall back to initials.
- The implementation does not claim universal iOS support. Unsupported browsers show a disabled PiP control with an explanation.

## Review checklist

- [ ] Typecheck and production build pass.
- [ ] Android Chrome tab verified.
- [ ] Android installed PWA verified.
- [ ] iPhone Safari verified.
- [ ] iPhone Home Screen PWA verified separately.
- [ ] PiP closes cleanly and media tracks stop.
- [ ] Re-opening PiP after closing works and does not leak blob URLs.
