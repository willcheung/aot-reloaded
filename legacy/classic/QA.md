# Bellfall playtest · December 12, 2026

The final offline build passed npm test and npm run test:browser. Chrome used an isolated Playwright profile on macOS. The game was loaded from disk. A separate offline browser pass captured the [menu](../../docs/images/classic/preview.jpg), [roof](../../docs/images/classic/rooftop.jpg) and [strike](../../docs/images/classic/strike.jpg) with networking disabled.

| Scenario | Outcome |
| --- | --- |
| Day hunt | All three wardens defeated in nine strikes |
| Night hunt | All three defeated in 15 strikes with six shield phases |
| Controls | Field guide, quality switch, sound toggle, focus, pause, resume and restart passed |
| Score | Best score remained after reload |
| Touch | Portrait start, hold, strike, pause, exit and landscape night launch passed in emulation |
| Simulation | Range, guards, damage, evasion, depletion of health, timeout, roof targeting and victory passed |

Two touch defects were corrected during the playtest. A tap could open the field guide instead of starting the hunt, and the pause button lacked a click handler. The mobile.cjs flow covers both regressions. The [night frame](../../docs/images/classic/night.jpg) shows the harder encounter.

Physical phones, other browser engines and sustained frame rates on lower-end hardware remain unverified. The audio toggle was exercised programmatically. Sound quality was not assessed by ear.
