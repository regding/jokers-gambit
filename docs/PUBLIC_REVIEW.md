# Public Release Review

Date: 2026-12-09
Scope: converting the private prototype into a public GitHub repository.

## Content and IP review

| Area | Result |
| --- | --- |
| Game title / branding | Renamed to **Joker's Gambit / 小丑赌局**, distinct from the reference game's branding. |
| Famous game characters | The former "gaming legends" card-face pack was removed. All card-face presets are original circus/pixel archetypes. |
| Joker names | All 53 user-facing joker names were replaced with original names. Internal IDs were also renamed to original identifiers. |
| Boss names | All 16 user-facing boss names and IDs were replaced with original names. |
| Score curve | Original target-score progression; no copied balance table. |
| Art / audio | No third-party image, font, audio or code assets. Cards are CSS/emoji; sound is synthesized at runtime. |
| Text / UI | Original UI copy. Standard poker terms and public-domain tarot/planet names only. |
| Reference game mentions | Nominative disclaimer in `NOTICE.md`; no affiliation, logos, character art, card text or assets. |
| Mechanics | Poker roguelike mechanics are inspired by the genre. Game rules/ideas are not claimed as exclusive; the implementation and presentation are original. |

This is an engineering/content review, not legal advice. Commercial use should be
checked with an IP lawyer in the relevant jurisdiction.

## Privacy review

The tracked repository was scanned for private personal data, including:

- private email addresses and real names
- credential patterns and authentication material
- local absolute paths and machine-specific configuration
- internal design notes and unreleased prototype context

Actions taken:

- Removed internal design/planning documents from the public working tree.
- Removed old promotional screenshots generated during testing.
- Removed intermediate rename/review JSON reports.
- Replaced the commit author with a project identity and a GitHub noreply email.
- Started a fresh Git history for the public repository (the old private history is
  not pushed).
- No analytics, accounts, telemetry, or persistent server-side data collection exist;
  LAN room state lives only in the running Node process memory.

Only the public GitHub owner handle and repository URL are intentionally present.

## Verification

- `npm test` — 114 tests passing.
- Syntax checks for all engine/UI/scripts/server files.
- Release package generated and tests executed from the packaged directory.
- Private/public repository visibility checked through GitHub CLI.
- CI workflow included and verified on push.
