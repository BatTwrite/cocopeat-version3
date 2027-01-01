# GAIA'S HAW: scroll film

React + Vite. Frame sequences made from the supplied clips are drawn on one canvas and driven by scrolling; all text, cards and the form are HTML.

    npm install
    npm run dev                 # development
    npm run build               # finished site in dist/ (static, any web host)
    npm run verify              # all checks in Edge, pictures in shots/ (build first)
    npm run verify -- mobile    # one part: pace-desktop pace-mobile fps-desktop fps-mobile first swipe jumps edges sizes desktop mobile steady form send modes

| Where | What |
| --- | --- |
| `src/data/content.js` | All copy, figures, stages, cards, scroll lengths and card sides |
| `src/config.js` | Email, WhatsApp number and profiles. **Empty: to be filled in by the client** |
| `.env.example` | The three EmailJS values. Copy to `.env.local`, fill in, build again. Without them the send button is off |
| `src/send.js` | Sends the enquiry to EmailJS, without an extra package |
| `src/film/` | `load.js` download with real progress, `player.js` decoding and drawing, `engine.js` scroll, jumps, glass guard |
| `public/frames/<stage>/` | Frames as WebP, packed into one file per stage: `wide` 1600x900 and `tall` 900x1700. `<set>.*.bin` is the light copy, `<set>.full.*.bin` the full pictures |
| `public/clip/` | The supplied clips (`public/clips/01-machine.mp4` and so on works too). Not part of the finished site |

## Pacing
`PACE` in `content.js` sets how much scrolling a stage takes (separately for wide and upright screens) and when its card and giant word come and go.
`engine.js`: `LERP` is the one smoothing. `FASTEST` is the least time a stage takes however hard somebody scrolls, `LEAD` how far a flick may run ahead, `GLIDE` the longest move of a dot, Next or Previous. `npm run verify -- pace-desktop pace-mobile` measures all of it with real wheel and finger input.

## Swapping a clip
Replace the file in `public/clip/`, then `FFMPEG=/path/to/ffmpeg node scripts/frames.mjs machine` (one stage, half a minute) or without a name (all, two and a half minutes), then `npm run build`.
The script prints frames and megabytes per stage. Cutting, mirroring and the framing for phones are set per stage at the top of it.

## Frames, size and downloads
The light copy of the whole film loads and is decoded behind the loader. The full pictures then stream one stage at a time: the stage on the screen, then the next ones.
With Save-Data or below a measured 3 Mbit/s the light copy stays.

## Keeping it steady
- Same quality and same spacing for every frame of a clip. Varying either shows as shimmer or stutter.
- The two versions of a stage are exchanged as a whole: off the screen, or with a fade while the film stands still.
- The last picture of a stage fades into the first of the next one (`PACE.cut`), under the brown band.
- No vibration, bounce or blinking faster than the frames: it turns into a random wobble. `npm run verify -- steady` checks slow scrolling.

## Before launch
- `content.js`, `todo: true`: moisture, EC and sieve size show "To be confirmed" until values from a lab report are filled in.
- `content.js`, `TODO(verify)`: 5 : 1, 70–75 L and "70+ litres of life" come from the brief and have not been verified.
- 4,800 blocks × 5 kg is 24 t net: check it against the payload and road limits of the shipping line.
- `src/config.js`: email, WhatsApp number and profiles. Until then the send buttons are off and say "Contact details coming soon".
- `index.html`: put the full site address in front of `og.jpg`, or social networks will not find the picture.
- EmailJS values, see `.env.example`. Then send one real enquiry from the live address.
- Let the host cache `frames/**/*.bin` for a long time: their names change with their contents.

## Memory
`node scripts/memory.mjs dist phone` loads and scrolls fresh pages, prints the memory they use and reports crashes with their code.

## Reading the frame rate check
`node scripts/profile.mjs dist edge phone-slow firefox` measures how scrolling feels (picture changes per second, how long the film moves on
after a stop, frame times). `fps-*` in the verification only counts screen redraws. Both measure on this computer, with whatever else is using its graphics chip. A video or a busy tab in another browser can
take the desktop figure from 144 to below 30 fps. Close those before trusting a low result.
