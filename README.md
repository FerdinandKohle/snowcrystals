# Snowcrystals

Wilson A. Bentley's snow crystal photographs, one at a time: touch one and it
melts, and the next crystallises in its place. A piano plays music composed as
it goes; each flake has its own short tune.

Open `index.html` through a web server (for example `python3 -m http.server`
in this folder, then http://localhost:8000); opened straight from the disk,
the browser won't load the image list.

## Credits

- **Photographs:** Wilson A. Bentley (1865-1931), snow crystal
  photomicrographs, public domain. Each crop here is one flake, centred on its
  centre of symmetry. <https://en.wikipedia.org/wiki/Wilson_Bentley>
- **Piano:** "Upright Piano KW" from the FreePats project, CC0 1.0
  (<https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html#UprightKW>):
  a Kawai upright, recorded by Gonzalo and Roberto. Converted to AAC, A1-C7.
- **Font:** Geist Mono, from Google Fonts.

## Files

- `index.html`: the page.
- `js/canvas/snowflakes.js`: everything else -- drawing, melting and growing,
  the gallery, and the music (composed in the browser; the voice and bells are
  synthesised).
- `media/snowflakes/`: the 288 crops and `manifest.json`, `piano/` (48
  samples and their manifest), and the icons.
