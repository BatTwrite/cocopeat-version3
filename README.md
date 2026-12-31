# GAIA'S HAW: V10 scroll film

React + Vite. Pre-rendered frame sequences are drawn on one canvas and driven by scrolling; all text, cards and the form are HTML.

    npm install
    npm run dev                 # development
    npm run build               # finished site in dist/ (static, any web host)
    npm run verify              # all checks in Edge, pictures in shots/ (build first)
    npm run verify -- mobile    # one part: pacing fps-desktop fps-mobile first swipe edges sizes desktop mobile form modes

| Where | What |
| --- | --- |
| `src/data/content.js` | All copy, figures, scroll length and card side of each stage |
| `src/film/` | `load.js` download with real progress, `player.js` decoding and drawing, `engine.js` scroll, intro, jumps |
| `public/film/` | Frames: `wide` 1280×720 (under 20 MB), `tall` 720×1360 (under 8 MB). A visitor loads one of the two |
| `render/` | Makes the frames from 3D scenes. Not part of the site. `sh render/all.sh` renders everything and packs it |

## Pacing
`PACE` in `content.js` sets how much scrolling a stage takes (separately for wide and upright screens) and when its card and giant word come and go.
`LERP` and `LIMIT` in `engine.js` set the one smoothing and the top speed. `npm run verify -- pacing` measures how long each card can be read.

## Swapping in a filmed or AI-generated clip
Export it as WebP frames named `0000.webp`, `0001.webp`, ... in `render/out/wide/<clip>/` (1280×720) and `render/out/tall/<clip>/` (720×1360),
with the number of frames that `render/shots.js` gives for it, then run `node render/pack.mjs`. Save them in high quality: the packer compresses them itself.

## Size budget
`render/shots.js` holds the frame counts (60 to 90 for each clip on computers; on phones 30 to 45 for the last six clips, to stay under 8 MB) and the download budgets. `pack.mjs` picks the highest WebP quality that
stays inside them and prints frames, MB and triangles per stage. The browser gets pictures only: no glTF, no three.js, no triangles.

## Before launch
- `content.js`, `todo: true`: moisture, EC and sieve size show "To be confirmed" until values from a lab report are filled in.
- `content.js`, `check: true`, and the hero line: 5 : 1, 70–75 L and "70+ litres of life" come from the brief and have not been verified.
- 4,800 blocks × 5 kg is 24 t net: check it against the payload and road limits of the shipping line.
- `socials` in `content.js`: icons are shown but are not links until addresses are filled in.
- `index.html`: put the full site address in front of `og.jpg`, or social networks will not find the picture.
- The form does not send anything. It prepares a summary to copy. The place to connect a service is `prepare` in `Enquiry.jsx`.
- Let the host cache `film/*.bin` for a long time: their names change with their contents.

## Memory
`node scripts/memory.mjs dist phone` loads and scrolls fresh pages, prints the memory they use and reports crashes with their code.

## Reading the frame rate check
`node scripts/profile.mjs dist edge phone-slow firefox` measures how scrolling feels (picture changes per second, how long the film moves on
after a stop, frame times). `fps-*` in the verification only counts screen redraws. Both measure on this computer, with whatever else is using its graphics chip. A video or a busy tab in another browser can
take the desktop figure from 144 to below 30 fps. Close those before trusting a low result.
