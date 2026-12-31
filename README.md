# GAIA'S HAW: scroll film

React + Vite. Pre-rendered frame sequences are drawn on one canvas and driven by scrolling; all text, cards and the form are HTML.

    npm install
    npm run dev                 # development
    npm run build               # finished site in dist/ (static, any web host)
    npm run verify              # all checks in Edge, pictures in shots/ (build first)
    npm run verify -- mobile    # one part: pace-desktop pace-mobile fps-desktop fps-mobile first swipe jumps edges sizes desktop mobile steady form modes

| Where | What |
| --- | --- |
| `src/data/content.js` | All copy, figures, scroll length and card side of each stage |
| `src/config.js` | Email, WhatsApp number and profiles. **Empty: to be filled in by the client** |
| `src/film/` | `load.js` download with real progress, `player.js` decoding and drawing, `engine.js` scroll, intro, jumps |
| `public/film/` | Frames: `wide` 1600x900 and `tall` 900x1700. A visitor uses one of the two. `<clip>.*.bin` is the light copy, `<clip>.full.*.bin` the full pictures |
| `render/` | Makes the frames from 3D scenes. Not part of the site. `sh render/all.sh` renders everything and packs it |

## Pacing
`PACE` in `content.js` sets how much scrolling a stage takes (separately for wide and upright screens) and when its card and giant word come and go.
`engine.js`: `LERP` is the one smoothing. `FASTEST` is the least time a stage takes however hard somebody scrolls, `LEAD` how far a flick may run ahead, `GLIDE` the longest move of a dot, Next or Previous. `npm run verify -- pace-desktop pace-mobile` measures all of it with real wheel and finger input.

## Swapping in a filmed or AI-generated clip
Export it as WebP frames named `0000.webp`, `0001.webp`, ... in `render/out/wide/<clip>/` (1600x900) and `render/out/tall/<clip>/` (900x1700),
with the number of frames that `render/shots.js` gives for it (`count`), then run `node render/pack.mjs`. Save them in high quality: the packer compresses them itself.

## Frames, size and downloads
`render/shots.js` holds frame counts, sizes and quality. Every frame is the average of 32 pictures (`--samples=` in `export.mjs`) that differ in pixel position, sun, sky, lens and moment. That gives the soft shadows, the dark corners, the clean edges and the motion blur.
A light copy of the whole film loads first (`budget`). The full pictures (`quality`) then stream one stage at a time: the stage on the screen, then the next ones. Stages nobody comes near are not downloaded. With Save-Data, on 2G/3G or below 3 Mbit/s the light copy stays.
`node render/pack.mjs` prints the megabytes of every stage; `node render/pack.mjs tall` packs one set only. The browser gets pictures only: no three.js, no triangles.

## Keeping it steady
- Same quality and same spacing for every frame of a clip. Varying either shows as shimmer or stutter.
- The two versions of a stage are exchanged as a whole: off the screen, or with a fade while the film stands still.
- `ends` in `shots.js` is the speed at both ends of a stage and must match its neighbour, or the film brakes at the cut.
- No vibration, bounce or blinking faster than the frames: it turns into a random wobble. `npm run verify -- steady` checks slow scrolling.

## Before launch
- `content.js`, `todo: true`: moisture, EC and sieve size show "To be confirmed" until values from a lab report are filled in.
- `content.js`, `TODO(verify)`: 5 : 1, 70–75 L and "70+ litres of life" come from the brief and have not been verified.
- 4,800 blocks × 5 kg is 24 t net: check it against the payload and road limits of the shipping line.
- `src/config.js`: email, WhatsApp number and profiles. Until then the send buttons are off and say "Contact details coming soon".
- `index.html`: put the full site address in front of `og.jpg`, or social networks will not find the picture.
- The form has no server: it opens the visitor's own mail program or WhatsApp with the enquiry filled in.
- Let the host cache `film/*.bin` for a long time: their names change with their contents.

## Memory
`node scripts/memory.mjs dist phone` loads and scrolls fresh pages, prints the memory they use and reports crashes with their code.

## Reading the frame rate check
`node scripts/profile.mjs dist edge phone-slow firefox` measures how scrolling feels (picture changes per second, how long the film moves on
after a stop, frame times). `fps-*` in the verification only counts screen redraws. Both measure on this computer, with whatever else is using its graphics chip. A video or a busy tab in another browser can
take the desktop figure from 144 to below 30 fps. Close those before trusting a low result.
