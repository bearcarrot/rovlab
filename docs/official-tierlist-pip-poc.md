# Official Tier List PiP — Technical PoC

## Scope

This PR adds an isolated browser demo at `/pip-tier-list-poc.html` to validate the mobile-first Canvas-to-Video Picture-in-Picture path before integrating it into the Official Tier List.

- Uses sample hero labels only; it does not query Supabase or load production hero assets.
- Draws a 16:9 tier-list preview into a Canvas.
- Captures the Canvas with `captureStream(1)` and assigns the stream to a muted, inline video.
- Requests native video PiP only after an explicit user click.
- Stops media tracks and releases the video stream when PiP is closed or the user stops the demo.
- Provides lane buttons to validate that the rendered frame changes with the selected lane.

## Test matrix

Run the page over HTTPS (or localhost) on real devices:

| Platform | Context | What to verify |
| --- | --- | --- |
| Android | Chrome tab | PiP opens and remains visible after switching to RoV |
| Android | Installed PWA | Same behavior as browser tab |
| iPhone | Safari tab | Check API availability and whether Canvas-backed video can enter PiP |
| iPhone | Home Screen PWA | Test separately; do not assume Safari behavior carries over |
| iPad | Safari | Check API availability and background behavior |

## Known limitations

- Browser API presence is only a capability signal; it does not guarantee OS-level PiP behavior or background playback on every device.
- iOS Safari and installed Home Screen web apps must be validated independently.
- The demo intentionally does not claim cross-platform support.
- The page uses generated placeholder initials and sample labels, not the production Tier List data or RoV LAB hero icons.

## Next step after device testing

Only after the target devices pass should the renderer be extracted into a reusable app module and connected to the existing Official Tier List state. Keep the production integration separate from this PoC; do not add database tables, Supabase queries, polling, generated video files, or deployment-specific configuration for this experiment.
