# Daily Talk AAA dialogue audio

One recording per small-talk day (2026-12-30 onward): the day's question, the
learner's three-sentence Answer · Add · Ask said as one turn, and the other
speaker's short reaction. The page draws it as the `🎧 대화로 듣기 (AAA)` card
right under `STEP 5 · AAA IN ACTION`.

## Files

| File | What it is |
| --- | --- |
| `{slug}.mp3` | the recording (about 20–30 s, mono, 24 kHz, ~64 kbps, ~150–250 KB) |
| `{slug}.txt` | the speaker script that was read aloud, one turn per line: `<name>: <words>` |

`{slug}` is the article's magazine slug, e.g.
`small-talk-2026-12-29-resolution-vs-first-sunrise`. No file → no player; older
small talks and every business card stay exactly as they were.

## Voices and script

- `Mike` = **Puck** (male, upbeat) — opens with today's question, returns with
  a short reaction line at the end.
- `Emma` = **Aoede** (female, light) — answers with Answer → Add → Ask as one
  turn, with an optional `<laugh>` / `<short pause>` stage mark.
- Stage marks in angle brackets (`<laugh>`, `<short pause>`) are performed by
  the voice, not read. The page strips them when it shows the script.
- English only; do not add wording the card does not teach.

Example (`small-talk-2026-12-29-resolution-vs-first-sunrise.txt`):

```
Mike: Do you make a New Year's resolution, or do you just watch the sun come up?
Emma: <laugh> I make a New Year's resolution every year, and most of them last a month at best. <short pause> This year I'm going to the beach on January first to watch the first sunrise. How do you usually ring in the new year?
Mike: Oh, nice! I usually just stay up for the countdown and sleep in the next morning.
```

Built with the built-in speech command (no API key needed):

```
speech --file daily-talk/audio/{slug}.txt --speaker Mike=Puck --speaker Emma=Aoede --out daily-talk/audio/{slug}.mp3
```

## How the page finds it

- `wix/rm-magazine/rm-daily-talk.js` is pinned in Wix Custom Code to a commit
  SHA, but the audio is read from the **branch** so a new morning's file needs
  no snippet change:

  `https://cdn.jsdelivr.net/gh/batlifer-cmyk/ryan-members-app@claude/daily-talk-go-live/daily-talk/audio/{slug}.mp3`

- The script sends one `HEAD` request for that URL. Only HTTP 200 draws the
  player (play/pause, progress bar, 0.8x / 1.0x, 화자 대본 보기). 404 draws
  nothing.
- `{slug}.txt` is fetched only when the reader opens the speaker script.
- A brand-new path is fetched fresh from the branch on first request (jsDelivr
  does not cache a 404), so a file pushed before the 08:00 Kakao send is live
  for that morning's readers.

## Adding or backfilling one

1. Write `daily-talk/audio/{slug}.txt` from the day's card (`STRUCTURE_JSON`
   steps Answer / Add / Ask and `SUBSTITUTIONS_JSON.questionEn` in the
   `콘텐츠대기열` sheet).
2. Run the `speech` command above.
3. Commit both files to `claude/daily-talk-go-live`, push, and confirm the
   jsDelivr branch URL returns 200.

From 2026-12-30 a scheduled action generates and commits the day's pair every
morning after the 06:35 content generation, before the 08:00 Kakao send.
