# Changelog

All notable changes to Joker's Gambit are documented here.

## [1.2.0] — 2026-12-14

Phone-first UI and LAN-only multiplayer.

### Mobile interface

- Dedicated phone layout with a fixed 56px top bar, safe-area padding and
  touch-sized controls.
- Table becomes a single-screen layout: desktop blind panel hidden, compact
  score/HUD, 8 cards fitting on one row, horizontally scrollable companion and
  consumable panels, and an always-visible action bar.
- Mobile table hint shows the target and selection state in the felt area.
- The mobile sort toolbar now occupies its own row and reserves headroom for the
  selected-card lift, so it no longer covers the rightmost hand cards.
- Joker row compacts to filled jokers only and hides table reorder arrows;
  shopping becomes a 2-column grid with the controls below the cards.
- Mobile menu, select screen, modal sizing and LAN room form are compacted.
- Verified at 390x844, 360x640 and 430x932 with no horizontal page overflow.

### Deployment

- Added a Node 20 Alpine Dockerfile, compose file, health check and
  `.dockerignore`.
- `PUBLIC_URL` lets Docker deployments advertise the host's LAN address instead
  of the container's internal IP, so phone invite links work.
- Verified the production image with all 114 tests inside the container.

### Multiplayer scope

- Removed the local same-screen co-op entry. Multiplayer is now LAN only.
- Legacy local co-op saves are ignored with a clear message; current solo saves
  continue to work.
- Help, README and design docs now describe only LAN co-op.

## [1.1.0] — 2026-12-12

Two-player co-op, local and over LAN.

### Two-player gameplay

- Co-op run: two players share money, jokers, consumables, shops and the blind
  target, while each keeps a private 8-card hand, own discards and own score.
- Six shared hands per blind (headliners that limit hands get a fair co-op
  minimum), two discards per player and a 1.6x target scale.
- Players alternate hands; different consecutive hand types build a shared
  "sync" meter. At three points the active player can spend it on a team strike
  that doubles the final multiplier.
- Co-op-aware headliner rules, gold-card payout, iron-hook discard target and
  per-player contribution stats / MVP at the end of the run.
- Local hot-seat UI with both hands visible, active-player highlighting, sync
  meter and team-strike button.

### LAN multiplayer

- Zero-dependency, server-authoritative LAN rooms with six-character codes,
  random player tokens, join links, online presence and six-hour expiry.
- Server-Sent Events push full state to both browsers; plain POST actions are
  validated for phase and turn order, and the POST response carries a full
  event fallback if SSE is still reconnecting.
- Refresh recovery via session storage and a "resume room" menu action. Leaving
  a room keeps the token and never overwrites the local solo/co-op save.
- Shared shop purchases for both players; advancing the blind, endless mode and
  restart are host-confirmed so one player cannot rush the other.
- Offline guest seats can be reclaimed after a one-minute grace period.
- Terminal prints the LAN URLs and invite links use the LAN address even when
  the host opened `localhost`.
- Save payload version 2 stores `coop` and both players while still loading
  version 1 saves from the single-player release.

### Verification

- Added co-op engine tests, room-store tests and a real HTTP/SSE server test.
- Added headless-browser smoke coverage for local co-op, team strike, payout,
  shared shop, save/continue, LAN create/join, real-time sync and reconnection.
- 114 automated tests passing.

## [1.0.0] — 2026-12-08

First public release.

### Gameplay

- Complete 8-ante run loop with Small Blind / Big Blind / Headliner Encounter.
- 53 jokers across common, uncommon and rare rarities, including scaling,
  retrigger, held-card, copy and economy effects.
- 16 headliner encounters with real rule changes and safe 0-score fallbacks.
- 9 planet cards, 15 tarot cards and 8 card enhancements.
- 9 poker hand types with permanent level upgrades.
- 5 joker slots, 2 consumable slots, 4 shop items, rerolls and selling.
- Interest, unused-hand payouts, gold cards, joker round-end income.
- Victory after Ante 8 plus endless mode.

### Convenience and presentation

- Hand toolbar with rank/suit sorting, automatic re-sorting on every deal,
  clear-selection and a best-hand recommendation.
- Card face customization: classic, original circus, original pixel
  companions, and fully editable per-rank emoji/name card faces.
- Scoring event animation, target progress, shop and payout screens.
- Responsive desktop/tablet layout.
- Persistent sound, sort, face and best-run preferences.
- Optional silent mode for testing/streaming (`?silent=1`).

### Release readiness

- Automatic run save after every action; continue from the title screen.
- Saving and leaving the title screen preserves the run.
- New-game confirmation and custom seed entry when overwriting a save.
- Local data is robust against corrupt or outdated save payloads.
- Zero-runtime-dependency static server and Windows/Unix launch scripts.
- 96 automated tests covering cards, hands, scoring, jokers, headliners, shop,
  consumables, persistence and card faces.
- MIT-licensed original source with an explicit third-party notice.
