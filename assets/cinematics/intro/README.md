# Intro cinematic

`intro.json` is an array of slides played by `src/game/cinematic/` before the main menu on first launch
(and from **Title → Replay intro** / **Settings → Replay intro**).

```ts
{ image: string;              // file in this folder; a procedural placeholder frame is drawn if it is missing
  durationMs: number;         // slide length, including its incoming transition
  pan: { from: [x, y, scale]; to: [x, y, scale] };  // Ken Burns: x,y = focus point in 0..1 image space, scale >= 1
  transition: 'cut' | 'fade' | 'flash';            // how this slide comes IN
  sfx: { eventId: string; offsetMs: number }[];     // audio-manifest eventIds, offset from slide start
  subtitle?: { speaker: string; text: string } }    // subtitles are always shown (no off toggle)
```

Art drop: replace the placeholder names with 16:9 images (1920×1080 or larger; the player renders at a low
"retro" internal resolution and upscales nearest-neighbour). Music is `music.hub` by default.
Subtitles are verbatim book quotes from `content/writing/loading.json` (author-approved).
