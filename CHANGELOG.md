# Changelog

All notable changes to Joker's Gambit are documented here.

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
