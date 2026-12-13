# Daily Talk hero illustrations

One picture per card, shown at the top of `/rm-magazine/{slug}` under the
three-line intro (2026-12-06).

- File name = the card's slug, `.jpg`, 1400×1120, quality 82 (140–240 KB so a
  phone on mobile data loads it quickly).
- The queue column `HERO_IMAGE_URL` in `콘텐츠대기열` holds the address of the
  picture for that row. The publisher prints that address as the first line of
  `contentRich`, and `rm-daily-talk.js` lifts it into the hero card as an
  `<img>` — readers never see the address as text.
- Addresses are served by jsDelivr from this folder at a pinned commit, so the
  picture a published article shows never changes under it:

  `https://cdn.jsdelivr.net/gh/batlifer-cmyk/ryan-members-app@<COMMIT_SHA>/daily-talk/hero/<slug>.jpg`

- A row with no `HERO_IMAGE_URL` renders exactly like the 2026-12-06 이전 글:
  three-line intro, no picture.
- Illustration style: warm cream background, sage green and soft coral, Korean
  everyday scenes, no text or letters in the picture (Korean/English lettering
  in images reads as a mistake at thumbnail size).
