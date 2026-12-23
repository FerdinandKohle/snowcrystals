/**
 * Snowflakes: Wilson A. Bentley's snow-crystal photographs, one at a
 * time, each melting away and the next crystallising in random order,
 * with a gallery of all of them.
 *
 * The images are the square crops in static/media/snowflakes/ (one
 * flake each, centred, all the same size; see the README there for the
 * source and how they were cut). manifest.json lists them, so adding
 * crops needs no change here.
 *
 * Autoplay: after a few seconds untouched, the flake melts (from a
 * random side) and the next one grows -- the same melt as a click.
 *
 * The merge (reduced motion only): the outgoing flake fades while the
 * incoming one grows out from the centre through a soft-edged radial mask, drawn
 * with the "lighten" blend. Every flake is centred and six-fold, so
 * halfway through the new centre sits inside the old arms and the two
 * read as one crystal.
 *
 * Click (or Enter): the flake melts away and the next one crystallises,
 * each pixel at its own moment:
 *  - Melt. Thin parts go before thick ones (how much crystal surrounds
 *    a pixel: a blurred mask) and the rim before the centre, but not
 *    evenly: each melt picks a random side that goes first, a lopsided
 *    wave or two round the flake, and a patchy noise, so it eats in
 *    faster on some sides than others. The ice blurs a little and draws
 *    in as it goes.
 *  - Crystallise. The next flake grows from the centre, anisotropically:
 *    arms ahead of the plates between them (the flake's own six arm
 *    directions, found from the six-fold angle of its brightness), each
 *    arm at its own random speed, with a little noise on the front and a
 *    faint glint on the growing edge.
 * The randomness is drawn anew for every click, so no two melts match.
 * Each frame is drawn into a 376 px copy pixel by pixel (141 k pixels, a
 * few ms). Reduced motion: a plain cross-fade instead.
 *
 * Warmth: the pointer moving over or near the flake, or a finger on a
 * phone, sets off the same melt as a click, but from its side: the
 * side nearest it goes first and the melt spreads away from it.
 * Full screen (button, top right): the project alone fills the screen;
 * Escape or the button leaves it.
 * Gallery (button, top right): every flake in a grid. Opening, the tiles
 * in view crystallise as the large flake does, each at its own random
 * moment and pace; closing (the button or Escape), they melt unevenly,
 * then the backdrop fades and the flake grows back. Picking a flake
 * fades the whole grid to black, no melting, and the picked flake grows
 * in once the screen is dark. Tiles animate at 144 px
 * on a canvas over each tile, then hand back to the image. A flake
 * picked is melted into once the gallery has gone.
 *
 * Order: a shuffled deck, reshuffled when used up, never the same flake
 * twice in a row. The next image is loaded during the hold, and a merge
 * or melt waits for it if needed. Space pauses and resumes; while paused
 * nothing melts (clicks, touch and hover are ignored).
 * Listeners sit on the project's own root, not the document.
 *
 * Registers window.CXCanvasProjects['snowflakes'] as
 * factory(container) -> { remove }; index.html mounts it.
 */
(function () {
  'use strict';

  // Captured now: document.currentScript is only set while this file
  // first runs.
  var BASE = new URL('../../media/snowflakes/', document.currentScript.src).href;

  var HOLD_MS = 3200; // a flake on its own
  var MERGE_MS = 2600; // one flake into the next
  var MELT_MS = 2100, GAP_MS = 250, GROW_MS = 2900; // melt, darkness, crystallise
  var FIT = 0.9; // share of the stage's shorter side a flake fills
  // At most this many CSS px per image px: the crops are 376 px, and
  // blown up further they turn soft (raised from 1.25 for bigger flakes).
  var MAX_SCALE = 1.8;
  var SIZE = 376;
  var EDGE = 0.28; // softness of the merge mask's edge (share of radius)
  var SOFT = 0.07; // width of the melting / growing front (share of the order)
  var ON = 24; // brighter than this is crystal (the background is 0-3)
  // Black, as the photographs' own background (values 0-3), so the
  // square crops have no visible edge on it.
  var BG = '#000';
  var FADE_MS = 700; // the gallery's black backdrop fading in or out
  var TILE = 144; // gallery tiles melt and grow at this many px a side

  var STYLE = [
    // the page (index.html): the whole browser window
    '.cx-snowflakes-page{position:fixed;inset:0;background:' + BG + '}',
    '.cx-snowflakes{position:relative;width:100%;height:100%;background:' + BG + ';outline:none;cursor:pointer;user-select:none;overflow:hidden}',
    '.cx-snowflakes canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}',
    // bottom left: the instructions, and the credit under them
    '.cx-snowflakes__cap{position:absolute;left:16px;right:16px;bottom:14px;display:flex;flex-direction:column;align-items:flex-start;gap:4px;',
    'font:11px/1.4 var(--cx-font-mono);letter-spacing:.04em;color:var(--cx-steel);pointer-events:none}',
    '.cx-snowflakes__hint{opacity:0;transition:opacity .3s}',
    '.cx-snowflakes:hover .cx-snowflakes__hint,.cx-snowflakes:focus-within .cx-snowflakes__hint,.cx-snowflakes.is-paused .cx-snowflakes__hint{opacity:1}',
    // no hover on a phone: the hint stays
    '@media (hover:none){.cx-snowflakes__hint{opacity:1}}',
    // The opening: "Touch to melt", softly breathing over the first flake
    // as it grows, until the first click, tap or key (which also lets the
    // music start -- browsers allow no sound before); then it fades away.
    // a soft dark haze behind the words, so they read over bright flakes too
    '.cx-snowflakes__intro{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:40px 80px;white-space:nowrap;pointer-events:none;',
    'background:radial-gradient(closest-side,rgba(0,0,0,.9),rgba(0,0,0,.78) 45%,rgba(0,0,0,.35) 75%,transparent);',
    'font:500 14px/1.4 var(--cx-font-mono);letter-spacing:.22em;text-transform:lowercase;color:var(--cx-surface);',
    'text-shadow:0 0 10px #000,0 0 3px #000,0 0 1px #000;opacity:0;animation:cx-snow-breathe 4.2s ease-in-out 1.4s infinite alternate}',
    '@keyframes cx-snow-breathe{from{opacity:.55}to{opacity:.95}}',
    '.cx-snowflakes.is-started .cx-snowflakes__intro{animation:none;opacity:0;transition:opacity .9s ease}',
    '.cx-snowflakes.is-gallery .cx-snowflakes__intro{animation:none;opacity:0}',
    '@media (prefers-reduced-motion:reduce){.cx-snowflakes__intro{animation:none;opacity:.85}}',
    // the photographer's name links to Wikipedia
    '.cx-snowflakes__who{pointer-events:auto;color:inherit;text-decoration:underline;text-underline-offset:3px;text-decoration-color:rgba(var(--cx-steel-rgb),.5)}',
    '.cx-snowflakes__who:hover,.cx-snowflakes__who:focus-visible{color:var(--cx-surface);outline:none}',
    // Pause / Resume: a word in the hint that does it (Space too)
    '.cx-snowflakes__pp{pointer-events:auto;padding:0;border:0;background:none;font:inherit;letter-spacing:inherit;color:inherit;cursor:pointer;',
    'text-decoration:underline;text-underline-offset:3px;text-decoration-color:rgba(var(--cx-steel-rgb),.5)}',
    '.cx-snowflakes__pp:hover,.cx-snowflakes__pp:focus-visible{color:var(--cx-surface);outline:none}',
    // bottom right, level with the caption on the left
    '.cx-snowflakes__bar{position:absolute;bottom:12px;right:12px;z-index:2;display:flex;gap:8px}',
    '.cx-snowflakes__btn{width:32px;height:32px;padding:0;display:grid;place-items:center;border-radius:var(--cx-radius-pill);',
    'border:1px solid rgba(var(--cx-steel-rgb),.45);background:' + BG + ';color:var(--cx-steel);',
    'cursor:pointer;transition:color .2s,border-color .2s}',
    '.cx-snowflakes__btn svg{width:14px;height:14px;display:block}',
    '.cx-snowflakes__btn:hover,.cx-snowflakes__btn:focus-visible{color:var(--cx-surface);border-color:var(--cx-steel);outline:none}',
    // The gallery: its black backdrop fades in over the flake, then the
    // tiles in view crystallise one by one, each at its own moment and
    // pace (drawn on a canvas over the tile, as the large flake). Closing
    // melts them, then the backdrop fades out. .is-ice: the tile's canvas
    // shows instead of its image.
    '.cx-snowflakes__grid{position:absolute;inset:0;z-index:1;overflow-y:auto;display:grid;cursor:default;',
    // the bottom padding keeps the last row clear of the buttons
    'grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:2px;padding:16px 16px 60px;background:' + BG + ';',
    'opacity:0;visibility:hidden;transition:opacity ' + FADE_MS + 'ms ease,visibility 0s linear ' + FADE_MS + 'ms}',
    '.cx-snowflakes.is-gallery .cx-snowflakes__grid{opacity:1;visibility:visible;transition:opacity ' + FADE_MS + 'ms ease,visibility 0s}',
    '.cx-snowflakes__cap{transition:opacity ' + FADE_MS + 'ms ease}',
    '.cx-snowflakes.is-gallery .cx-snowflakes__cap{opacity:0}',
    // top left: the title with a small info button, a subtitle under it,
    // and the info box; all of it leaves with the caption for the gallery
    '.cx-snowflakes__head{position:absolute;left:16px;top:14px;z-index:3;width:min(380px,calc(100% - 72px));transition:opacity ' + FADE_MS + 'ms ease}',
    '.cx-snowflakes.is-gallery .cx-snowflakes__head{opacity:0;visibility:hidden}',
    '.cx-snowflakes__row{display:flex;align-items:center;gap:10px}',
    '.cx-snowflakes__title{margin:0;font:500 15px/1.4 var(--cx-font-mono);letter-spacing:.26em;text-transform:uppercase;color:var(--cx-steel)}',
    '.cx-snowflakes__sub{margin:4px 0 0;font:11px/1.4 var(--cx-font-mono);letter-spacing:.04em;color:var(--cx-steel);opacity:.8}',
    // the info button: top right, like the buttons at the bottom right
    '.cx-snowflakes__info{position:absolute;top:12px;right:12px;z-index:3;transition:color .2s,border-color .2s,opacity ' + FADE_MS + 'ms ease}',
    '.cx-snowflakes__info[aria-expanded="true"]{color:var(--cx-surface);border-color:var(--cx-surface)}',
    '.cx-snowflakes.is-gallery .cx-snowflakes__info{opacity:0;visibility:hidden}',
    // the info: over the whole screen, the text in a calm column in the middle
    '.cx-snowflakes__box{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;padding:64px 24px;',
    'background:rgba(0,0,0,.93);overflow-y:auto;cursor:default;opacity:0;visibility:hidden;',
    'transition:opacity .5s ease,visibility 0s linear .5s}',
    '.cx-snowflakes.is-about .cx-snowflakes__box{opacity:1;visibility:visible;transition:opacity .5s ease,visibility 0s}',
    '.cx-snowflakes__boxin{max-width:520px;margin:auto;font:13px/1.75 var(--cx-font-mono);color:var(--cx-steel)}',
    '.cx-snowflakes__boxin p{margin:0 0 16px}',
    '.cx-snowflakes__boxin p:last-child{margin:0}',
    '.cx-snowflakes__boxin p:first-child{color:var(--cx-surface);font-size:15px;line-height:1.7;margin-bottom:28px}',
    '.cx-snowflakes__boxx{position:absolute;right:12px;top:12px}', // where the info button was
    '.cx-snowflakes__grid button{position:relative;display:block;padding:0;border:0;background:none;cursor:pointer;aspect-ratio:1;border-radius:var(--cx-radius-sm)}',
    '.cx-snowflakes__grid img{display:block;width:100%;height:100%;opacity:.82;transition:opacity .4s,transform .4s}',
    '.cx-snowflakes__grid canvas{position:absolute;inset:0;width:100%;height:100%;opacity:.82;display:none;pointer-events:none}',
    '.cx-snowflakes__grid button.is-ice img{opacity:0;transition:none}',
    '.cx-snowflakes__grid button.is-ice canvas{display:block}',
    '.cx-snowflakes__grid button:hover img,.cx-snowflakes__grid button:focus-visible img{opacity:1;transform:scale(1.05)}',
    '.cx-snowflakes__grid button:focus-visible{outline:1px solid var(--cx-steel)}',
  ].join('\n');

  // Icons only, no words: a 2 x 2 grid for the gallery, a cross to close.
  var ICON_GRID = '<svg viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">' +
    [1, 8].map(function (y) {
      return [1, 8].map(function (x) {
        return '<rect x="' + x + '" y="' + y + '" width="5" height="5" rx="1.2"/>';
      }).join('');
    }).join('') + '</svg>';
  // Full screen: four corners out; leaving it: four corners in.
  var ICON_FULL = '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9"/></svg>';
  var ICON_SMALL = '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 1v4H1M13 5H9V1M9 13V9h4M1 9h4v4"/></svg>';
  // Sound: a speaker with waves; off, a speaker with a cross.
  var SPEAKER = '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 5h2.5L7.5 2v10L4 9H1.5z"/>';
  var ICON_SOUND = SPEAKER + '<path d="M10 4.8a3.2 3.2 0 0 1 0 4.4M11.8 3a5.8 5.8 0 0 1 0 8"/></svg>';
  var ICON_MUTE = SPEAKER + '<path d="M10 5.2l3.2 3.6M13.2 5.2L10 8.8"/></svg>';
  var ICON_INFO = '<svg viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">' +
    '<circle cx="7" cy="3" r="1.15"/><rect x="6.2" y="5.6" width="1.6" height="6.4" rx=".8"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" ' +
    'stroke-linecap="round" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12"/></svg>';

  function ease(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function smooth(a, b, x) {
    var t = (x - a) / (b - a);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  }

  // Smooth random noise over the image, 0..1: random values on a coarse
  // grid, smoothly interpolated.
  function noiseField(cells, n) {
    var g = cells + 1, v = new Float32Array(g * g), out = new Float32Array(n * n);
    for (var i = 0; i < v.length; i++) v[i] = Math.random();
    for (var y = 0; y < n; y++) {
      var fy = (y / n) * cells, y0 = Math.floor(fy), ty = smooth(0, 1, fy - y0);
      for (var x = 0; x < n; x++) {
        var fx = (x / n) * cells, x0 = Math.floor(fx), tx = smooth(0, 1, fx - x0);
        var a = v[y0 * g + x0], b = v[y0 * g + x0 + 1];
        var c = v[(y0 + 1) * g + x0], d = v[(y0 + 1) * g + x0 + 1];
        var top = a + (b - a) * tx;
        out[y * n + x] = top + (c + (d - c) * tx - top) * ty;
      }
    }
    return out;
  }

  // Rescale an order to 0..1 over the crystal's own pixels.
  function normalise(k, L) {
    var lo = 1e9, hi = -1e9, i;
    for (i = 0; i < k.length; i++) {
      if (L[i] > ON) {
        if (k[i] < lo) lo = k[i];
        if (k[i] > hi) hi = k[i];
      }
    }
    var span = hi - lo || 1;
    for (i = 0; i < k.length; i++) k[i] = (k[i] - lo) / span;
    return k;
  }

  // ---- per flake, once: brightness and geometry, at n x n px ----------
  // Used at 376 px for the large flake and smaller for gallery tiles.
  function geometry(img, n) {
    var c = document.createElement('canvas');
    c.width = c.height = n;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, n, n);
    var d = x.getImageData(0, 0, n, n).data;
    var N = n * n, S1 = n + 1, i, xx, yy;
    var L = new Uint8ClampedArray(N);
    var I = new Float64Array(S1 * S1); // integral image of the crystal
    for (yy = 0; yy < n; yy++) {
      var row = 0;
      for (xx = 0; xx < n; xx++) {
        i = yy * n + xx;
        L[i] = d[i * 4];
        row += L[i] > ON ? 1 : 0;
        I[(yy + 1) * S1 + xx + 1] = I[yy * S1 + xx + 1] + row;
      }
    }
    var R = Math.max(2, Math.round(9 * n / SIZE)), c0 = (n - 1) / 2, rmax = 1, sx = 0, sy = 0;
    var dens = new Float32Array(N), rad = new Float32Array(N), ang = new Float32Array(N);
    for (yy = 0; yy < n; yy++) {
      var y0 = Math.max(0, yy - R), y1 = Math.min(n, yy + R + 1);
      for (xx = 0; xx < n; xx++) {
        i = yy * n + xx;
        var x0 = Math.max(0, xx - R), x1 = Math.min(n, xx + R + 1);
        dens[i] = (I[y1 * S1 + x1] - I[y0 * S1 + x1] - I[y1 * S1 + x0] + I[y0 * S1 + x0]) /
          ((2 * R + 1) * (2 * R + 1));
        var dx = xx - c0, dy = yy - c0;
        rad[i] = Math.sqrt(dx * dx + dy * dy);
        ang[i] = Math.atan2(dy, dx);
        if (L[i] > ON) {
          if (rad[i] > rmax) rmax = rad[i];
          sx += L[i] * Math.cos(6 * ang[i]);
          sy += L[i] * Math.sin(6 * ang[i]);
        }
      }
    }
    for (i = 0; i < N; i++) rad[i] /= rmax; // 0 centre .. 1 farthest crystal
    // arm: one of the six arm directions
    return { n: n, L: L, dens: dens, rad: rad, ang: ang, arm: Math.atan2(sy, sx) / 6 };
  }

  // ---- per melt: random melting and growing orders ---------------------
  // Melting order, low = goes first. from (optional, image px): where the
  // warmth came from -- a pointer or finger. That side melts first and
  // the melt spreads away from the point; without it, a random side.
  function meltOrder(g, from) {
    var N = g.L.length, k = new Float32Array(N), n = noiseField(7, g.n);
    var c0 = (g.n - 1) / 2, fx = 0, fy = 0;
    var wind = Math.random() * Math.PI * 2; // this side melts first
    if (from) {
      fx = from.x * g.n / SIZE;
      fy = from.y * g.n / SIZE;
      wind = Math.atan2(fy - c0, fx - c0);
    }
    var a2 = Math.random() * Math.PI * 2, a3 = Math.random() * Math.PI * 2;
    for (var i = 0; i < N; i++) {
      var r = g.rad[i], th = g.ang[i];
      // With a point (touch, hover, click) the melt starts right there and
      // spreads out from it -- wherever it is on the flake -- more
      // pronounced than a random autoplay melt: distance from the point
      // leads, a little lean towards its side, thickness and noise less.
      var side = from ? 0.12 : 0.32;
      k[i] = (from ? 0.32 : 0.5) * g.dens[i] + (from ? 0.1 : 0.28) * (1 - r) +
        r * (-side * Math.cos(th - wind) + 0.1 * Math.sin(2 * th + a2) + 0.07 * Math.sin(3 * th + a3)) +
        (from ? 0.18 : 0.24) * (n[i] - 0.5);
      if (from) {
        var dx = (i % g.n) - fx, dy = Math.floor(i / g.n) - fy;
        k[i] += 1.5 * Math.sqrt(dx * dx + dy * dy) / g.n;
      }
    }
    return normalise(k, g.L);
  }

  // Growing order, low = grows first: by distance, arms ahead of the
  // plates, each arm at its own speed.
  function growOrder(g) {
    var N = g.L.length, k = new Float32Array(N), n = noiseField(9, g.n), sp = [], j;
    for (j = 0; j < 6; j++) sp.push(0.72 + Math.random() * 0.56);
    var lean = Math.random() * Math.PI * 2; // a slight lean to one side
    for (var i = 0; i < N; i++) {
      var r = g.rad[i], th = g.ang[i];
      var u = (th - g.arm) / (Math.PI / 3);
      u = ((u % 6) + 6) % 6;
      var a = Math.floor(u), fr = smooth(0, 1, u - a);
      var speed = sp[a] + (sp[(a + 1) % 6] - sp[a]) * fr; // between neighbouring arms
      var armness = Math.max(0, Math.cos(6 * (th - g.arm)));
      k[i] = (r / speed) * (1 - 0.24 * armness) - 0.08 * r * Math.cos(th - lean) +
        0.07 * (n[i] - 0.5);
    }
    return normalise(k, g.L);
  }

  // Front position for progress p (0..1): starts just before the first
  // pixel, ends just past the last.
  function front(p) {
    return -SOFT + p * (1 + 2 * SOFT);
  }

  // Paint progress p of a melt (ice left) or a growth (ice so far) into
  // an ImageData of the same size, and put it on c2d.
  // part (optional): a flake melted before it had finished growing --
  // {k: its growing order, e: how far it has grown, glint: what's left of
  // the growing edge's glint, 0..1}; what hadn't grown stays missing.
  function paintMelt(g, k, p, data, c2d, part) {
    var t = front(p), o = data.data, L = g.L, pt = part ? front(part.e) : 0;
    for (var i = 0, j = 0; i < L.length; i++, j += 4) {
      var v = L[i];
      if (part) {
        var q = part.k[i] - pt;
        v *= 1 - smooth(-SOFT, SOFT, q);
        if (part.glint > 0 && L[i] > 6) v += part.glint * 110 * Math.exp(-(q * q) / 0.0004) * (L[i] / 255);
      }
      v *= smooth(t - SOFT, t + SOFT, k[i]);
      o[j] = o[j + 1] = o[j + 2] = v;
      o[j + 3] = 255;
    }
    c2d.putImageData(data, 0, 0);
  }

  function paintGrow(g, k, p, data, c2d) {
    var t = front(p), o = data.data, L = g.L;
    for (var i = 0, j = 0; i < L.length; i++, j += 4) {
      var l = L[i], v = 0;
      if (l > 6) {
        var q = k[i] - t;
        v = l * (1 - smooth(-SOFT, SOFT, q));
        v += 110 * Math.exp(-(q * q) / 0.0004) * (l / 255); // glint on the edge
      }
      o[j] = o[j + 1] = o[j + 2] = v;
      o[j + 3] = 255;
    }
    c2d.putImageData(data, 0, 0);
  }

  // ---- music ---------------------------------------------------------------
  // A piano and a little celesta-like bell, composed in the browser as it
  // plays; above all fragile and passing -- soft, sparse, much silence. Snowflakes: simple rules, endless variation -- so each flake
  // gets its own short tune (seeded from it), played as a theme, a
  // variation, its mirror (upside down or backwards, like the crystal's
  // symmetry) and another variation, over bright, slow chords; phrases
  // breathe (louder in the middle, slowing at the end, never quite in
  // time); now and then a faint wordless voice far back in the room. A
  // flake appearing makes no sound of its own -- no chime, nothing
  // like a notification; it only changes the tune. One melting drifts
  // down on the piano. The bells are rare. Off until the speaker button is pressed
  // (browsers only allow sound after a click anyway).
  var MUSIC_VOL = 1;
  var SAMPLE_GAIN = 1.2; // a recorded note's level per unit of velocity
  var BEAT = 0.7; // s; the music's loose pulse
  var VOICE_GAIN = 0.19; // the voice: faint but present, about 4 dB under the piano (0.05 was inaudible)
  // Female vowel resonances (Hz) and their strengths: oo, oh, ah.
  var VOWELS = [
    [[350, 1], [900, 0.45], [2700, 0.12]],
    [[480, 1], [950, 0.5], [2800, 0.14]],
    [[800, 1], [1250, 0.6], [2850, 0.2]],
  ];
  // E major, kept bright: chords as pitch classes above the key's tonic.
  // II is the dreamy one (its F#-A#: the raised fourth, Lydian).
  var TONIC = 64; // E4
  var MAJOR = [0, 2, 4, 5, 7, 9, 11];
  var CHORDS = [
    { root: 0, pcs: [0, 4, 7, 11, 2] }, // I maj9
    { root: 2, pcs: [2, 6, 9, 4], lydian: true }, // II add9
    { root: 5, pcs: [5, 9, 0, 4, 7] }, // IV maj9
    { root: 9, pcs: [9, 0, 4, 7, 11] }, // vi7 add9, the one shadow
    { root: 7, pcs: [7, 0, 2, 9] }, // V sus
  ];
  // where each chord may go next (repeats weigh the choice)
  var MOVES = [[1, 2, 2, 3], [2, 0], [0, 0, 4, 1], [2, 1], [0, 3]];

  function absPcs(c) {
    return c.pcs.map(function (p) { return (p + TONIC) % 12; });
  }

  // The key's scale as steps: step k -> MIDI note (Lydian: the fourth raised).
  function stepNote(k, lydian) {
    var o = Math.floor(k / 7), d = k - 7 * o;
    return TONIC + 12 * o + MAJOR[d] + (lydian && d === 3 ? 1 : 0);
  }

  function noteStep(m) {
    var best = 0, err = 1e9;
    for (var k = -35; k <= 35; k++) {
      var e = Math.abs(stepNote(k) - m);
      if (e < err) { err = e; best = k; }
    }
    return best;
  }

  // A small random generator seeded from a string: a flake's own tune.
  function seeded(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () {
      h = (h + 0x6D2B79F5) | 0;
      var t = Math.imul(h ^ (h >>> 15), h | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A tune: 3-5 notes as scale steps from the first, mostly small steps,
  // in note lengths of beats, the last one long.
  function makeMotif(r) {
    var n = 3 + Math.floor(r() * 3), deg = [0], dur = [];
    var STEPS = [1, -1, 2, -2, 1, -1, 3, -3, 4, 2, -1];
    var DURS = [0.5, 1, 1, 1, 1.5, 2];
    for (var i = 1; i < n; i++) {
      deg.push(Math.max(-4, Math.min(7, deg[i - 1] + STEPS[Math.floor(r() * STEPS.length)])));
      dur.push(DURS[Math.floor(r() * DURS.length)]);
    }
    dur.push(3);
    return { deg: deg, dur: dur };
  }

  // The same tune, a little changed: an inner note moved a step; more:
  // maybe a passing note, maybe ending an octave up.
  function varyMotif(m, more) {
    var deg = m.deg.slice(), dur = m.dur.slice();
    var i = 1 + Math.floor(Math.random() * Math.max(1, deg.length - 2));
    deg[i] += Math.random() < 0.5 ? 1 : -1;
    if (more && Math.random() < 0.4) {
      deg.splice(i, 0, deg[i] + (deg[i - 1] > deg[i] ? 1 : -1));
      dur.splice(i, 0, 0.5);
    }
    if (more && Math.random() < 0.45) deg[deg.length - 1] += 7;
    return { deg: deg, dur: dur };
  }

  // Its mirror: upside down, or back to front.
  function mirrorMotif(m) {
    if (Math.random() < 0.5) return { deg: m.deg.map(function (d) { return -d; }), dur: m.dur.slice() };
    return { deg: m.deg.slice().reverse(), dur: m.dur.slice() };
  }

  function hz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // A note of the given pitch classes in lo..hi, likely near `near`.
  function pickNote(pcs, lo, hi, near) {
    var c = [], w = [], sum = 0;
    for (var m = Math.ceil(lo); m <= hi; m++) {
      if (pcs.indexOf(((m % 12) + 12) % 12) < 0) continue;
      var x = Math.exp(-Math.abs(m - near) / 3);
      c.push(m); w.push(x); sum += x;
    }
    if (!c.length) return Math.round(near);
    var r = Math.random() * sum;
    for (var i = 0; i < c.length; i++) { r -= w[i]; if (r <= 0) return c[i]; }
    return c[c.length - 1];
  }

  // The recorded piano (static/media/snowflakes/piano/, see its README): a
  // Kawai upright, a sample every minor third in a soft and a loud layer.
  // Resolves to {pick(m, layer)} -> the nearest sample, preferring the layer.
  function loadPiano(ac, base) {
    function decode(ab) {
      return new Promise(function (ok, fail) { ac.decodeAudioData(ab, ok, fail); });
    }
    return fetch(base + 'manifest.json')
      .then(function (r) {
        if (!r.ok) throw new Error('piano manifest ' + r.status);
        return r.json();
      })
      .then(function (list) {
        return Promise.all(list.map(function (e) {
          return fetch(base + e[0] + e[1] + '.m4a')
            .then(function (r) {
              if (!r.ok) throw new Error('piano ' + e[0] + e[1] + ' ' + r.status);
              return r.arrayBuffer();
            })
            .then(decode)
            .then(function (buf) { return { key: e[0], layer: e[1], buf: buf }; });
        }));
      })
      .then(function (samples) {
        return {
          pick: function (m, layer) {
            var best = null, cost = 1e9;
            for (var i = 0; i < samples.length; i++) {
              var c = Math.abs(m - samples[i].key) + (samples[i].layer === layer ? 0 : 1.6);
              if (c < cost) { cost = c; best = samples[i]; }
            }
            return best;
          },
        };
      });
  }

  // The piano and its room, playing into `out`. fill(until) composes up to
  // that time (audio clock); melt(t) and grow(t) add the flake's notes.
  // With `bank` (loadPiano) it plays the recorded piano, otherwise a
  // synthesised one.
  function makeMusic(ac, out, bank) {
    var sr = ac.sampleRate;
    // the felt and hammer: a short, soft knock
    var knock = ac.createBuffer(1, Math.round(sr * 0.12), sr), kd = knock.getChannelData(0);
    for (var i = 0; i < kd.length; i++) kd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.018));
    // the room: a long, airy reverb that softens as it fades (made up)
    var len = Math.round(sr * 6), ir = ac.createBuffer(2, len, sr);
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch), lp = 0;
      for (var j = 0; j < len; j++) {
        var t = j / sr;
        lp += (0.3 + 0.65 * Math.exp(-t / 1.6)) * ((Math.random() * 2 - 1) - lp);
        d[j] = t < 0.025 ? 0 : lp * Math.exp(-t / 1.5) * Math.min(1, (6 - t) / 0.8);
      }
    }
    var verb = ac.createConvolver();
    verb.buffer = ir;
    var tone = ac.createBiquadFilter(); // felt: no harsh top
    tone.type = 'lowpass';
    tone.frequency.value = 4800;
    tone.Q.value = 0.5;
    var dry = ac.createGain(), wet = ac.createGain();
    dry.gain.value = 0.72;
    wet.gain.value = 0.55;
    tone.connect(dry); dry.connect(out);
    tone.connect(verb); verb.connect(wet); wet.connect(out);
    // the bells skip the felt filter and sit further back in the room
    var bells = ac.createGain(), bellDry = ac.createGain();
    bellDry.gain.value = 0.5;
    bells.connect(bellDry); bellDry.connect(out);
    bells.connect(verb);

    // A faint wordless voice, far back in the room: a breathy source with
    // a female voice's resonances, drifting between oo, oh and ah. Two
    // voices a hair apart; each note scoops up into its pitch, swells in,
    // gets its vibrato only as it's held, and fades away.
    var voiceBus = ac.createGain(), voiceDry = ac.createGain(), soft = ac.createBiquadFilter();
    soft.type = 'lowpass'; // no buzzy top
    soft.frequency.value = 3200;
    soft.Q.value = 0.5;
    voiceDry.gain.value = 0.35;
    voiceBus.connect(soft);
    soft.connect(voiceDry); voiceDry.connect(out);
    soft.connect(verb);
    var glottal = (function () { // a soft source: harmonics falling away
      var n = 48, re = new Float32Array(n), im = new Float32Array(n);
      for (var h = 1; h < n; h++) im[h] = Math.pow(h, -1.6);
      return ac.createPeriodicWave(re, im);
    })();
    var breath = ac.createBuffer(1, sr * 2, sr), bd = breath.getChannelData(0);
    for (var b = 0; b < bd.length; b++) bd[b] = Math.random() * 2 - 1;

    // A fuller voice: one each side and a soft one an octave below, all on
    // the same vowels.
    function voice(m, t, dur, v) {
      var a = VOWELS[Math.floor(Math.random() * 3)], z = VOWELS[Math.floor(Math.random() * 3)];
      voiceLayer(m, t, dur, v * 0.62, -0.45, a, z);
      voiceLayer(m, t + 0.04, dur, v * 0.62, 0.45, a, z);
      voiceLayer(m - 12, t + 0.1, dur, v * 0.4, 0, a, z);
    }

    function voiceLayer(m, t, dur, v, where, a, z) {
      var f = hz(m), end = t + dur, swell = Math.min(3.5, dur * 0.45), out_ = Math.min(3.5, dur * 0.5);
      var env = ac.createGain(), sum = ac.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(v * VOICE_GAIN, t + swell);
      env.gain.setValueAtTime(v * VOICE_GAIN, end - out_);
      env.gain.linearRampToValueAtTime(0, end);
      sum.connect(env);
      var head = env;
      if (ac.createStereoPanner) {
        var pan = ac.createStereoPanner();
        pan.pan.value = where;
        env.connect(pan); head = pan;
      }
      head.connect(voiceBus);
      // vibrato that arrives late (the voice swelling a little with it), a
      // slow drift, and a scoop up into the note
      var lfo = ac.createOscillator(), depth = ac.createGain(), trem = ac.createGain();
      lfo.frequency.value = 4.6 + Math.random() * 0.8;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(f * 0.004, t + Math.min(dur * 0.6, 2.2));
      lfo.connect(depth);
      trem.gain.value = v * VOICE_GAIN * 0.12;
      lfo.connect(trem); trem.connect(env.gain);
      var drift = ac.createOscillator(), dg = ac.createGain();
      drift.frequency.value = 0.15 + Math.random() * 0.2;
      dg.gain.value = f * 0.0018;
      drift.connect(dg);
      var nodes = [lfo, drift];
      // the vowel: from one to another over the note
      var forms = a.map(function (fm, i) {
        var bp = ac.createBiquadFilter(), g = ac.createGain();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(fm[0], t);
        bp.frequency.linearRampToValueAtTime(z[i][0], end);
        bp.Q.value = fm[0] / (90 + 35 * i);
        g.gain.value = fm[1] * (i ? 1.6 : 1);
        bp.connect(g); g.connect(sum);
        return bp;
      });
      for (var k = 0; k < 3; k++) { // three voices, a few cents apart
        var o = ac.createOscillator();
        o.setPeriodicWave(glottal);
        var cents = [-7, 0, 8][k] + (Math.random() - 0.5) * 4;
        o.frequency.setValueAtTime(f * Math.pow(2, (cents - 40) / 1200), t);
        o.frequency.setTargetAtTime(f * Math.pow(2, cents / 1200), t, 0.12 + 0.05 * k);
        depth.connect(o.frequency);
        dg.connect(o.frequency);
        var og = ac.createGain();
        og.gain.value = 0.36;
        o.connect(og);
        forms.forEach(function (bp) { og.connect(bp); });
        nodes.push(o);
      }
      // breath: a little air through the same resonances
      var air = ac.createBufferSource(), ag = ac.createGain();
      air.buffer = breath;
      air.loop = true;
      ag.gain.value = 0.16; // airy
      air.connect(ag);
      forms.forEach(function (bp) { ag.connect(bp); });
      nodes.push(air);
      nodes.forEach(function (nd) { nd.start(t); nd.stop(end + 0.05); });
      nodes[2].onended = function () { head.disconnect(); };
    }

    // A celesta / music-box bell: a sine bent by another at 3.5 times its
    // pitch, brightest at the strike, then a pure ring that fades.
    function bell(m, v, t) {
      var f = hz(m), car = ac.createOscillator(), mod = ac.createOscillator();
      var mg = ac.createGain(), g = ac.createGain();
      car.frequency.value = f;
      mod.frequency.value = f * 3.5;
      mg.gain.setValueAtTime(f * (0.8 + 1.6 * v), t);
      mg.gain.setTargetAtTime(f * 0.08, t, 0.12);
      var tau = Math.max(0.35, Math.min(1.6, 1.3 * Math.pow(880 / f, 0.5)));
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v * 0.16, t + 0.003);
      g.gain.setTargetAtTime(0, t + 0.004, tau);
      mod.connect(mg); mg.connect(car.frequency);
      car.connect(g);
      var head = g;
      if (ac.createStereoPanner) {
        var pan = ac.createStereoPanner();
        pan.pan.value = (Math.random() - 0.5) * 0.7;
        g.connect(pan); head = pan;
      }
      head.connect(bells);
      car.start(t); mod.start(t);
      car.stop(t + tau * 6); mod.stop(t + tau * 6);
      car.onended = function () { head.disconnect(); mg.disconnect(); };
    }

    // One note: a few slightly stretched overtones (a real string's), the
    // lowest two as two strings a hair apart so they slowly beat; a quick
    // first drop, then a long fade, the higher overtones fading first.
    // A recorded note, retuned from the nearest sample; softer notes are
    // also darker, which is most of what makes a piano sound felted.
    function sampled(m, v, t) {
      var s = bank.pick(m, v > 0.3 ? 'H' : 'L');
      var src = ac.createBufferSource(), lp = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = s.buf;
      src.playbackRate.value = Math.pow(2, (m - s.key) / 12);
      lp.type = 'lowpass';
      lp.frequency.value = 2000 + 9000 * v;
      lp.Q.value = 0.4;
      g.gain.value = SAMPLE_GAIN * v;
      var head = g;
      if (ac.createStereoPanner) {
        var pan = ac.createStereoPanner();
        pan.pan.value = Math.max(-0.4, Math.min(0.4, (m - 64) / 50));
        g.connect(pan); head = pan;
      }
      src.connect(lp); lp.connect(g); head.connect(tone);
      src.start(t);
      src.onended = function () { head.disconnect(); };
    }

    function note(m, v, t) {
      if (bank) { sampled(m, v, t); return; }
      var f0 = hz(m), T = Math.max(1.6, Math.min(9, 7 * Math.pow(110 / f0, 0.4)));
      var bus = ac.createGain(), head = bus;
      if (ac.createStereoPanner) {
        var pan = ac.createStereoPanner();
        pan.pan.value = Math.max(-0.5, Math.min(0.5, (m - 64) / 44));
        bus.connect(pan); head = pan;
      }
      head.connect(tone);
      var longest = null;
      for (var n = 1; n <= 7; n++) {
        var fn = f0 * n * Math.sqrt(1 + 0.0004 * n * n);
        if (fn > 9000) break;
        var a = v * 0.55 * Math.pow(n, -1.7) * (n === 1 ? 1 : Math.min(1, 0.35 + v));
        var tau = T / (1 + 0.8 * (n - 1)), strings = n <= 2 ? 2 : 1;
        for (var s = 0; s < strings; s++) {
          var o = ac.createOscillator(), g = ac.createGain(), aa = a / strings;
          o.frequency.value = fn * (s ? Math.pow(2, (1.1 + 0.4 * Math.random()) / 1200) : 1);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(aa, t + 0.008 + 0.006 * (1 - v));
          g.gain.setTargetAtTime(aa * 0.5, t + 0.015, 0.18);
          g.gain.setTargetAtTime(0, t + 0.35, tau);
          o.connect(g); g.connect(bus);
          o.start(t);
          o.stop(t + 0.35 + tau * 5);
          if (!longest) longest = o;
        }
      }
      var k = ac.createBufferSource(), bp = ac.createBiquadFilter(), kg = ac.createGain();
      k.buffer = knock;
      bp.type = 'bandpass';
      bp.frequency.value = Math.min(2400, f0 * 2.5);
      bp.Q.value = 0.8;
      kg.gain.value = v * 0.05;
      k.connect(bp); bp.connect(kg); kg.connect(bus);
      k.start(t);
      longest.onended = function () { head.disconnect(); }; // let it go
    }

    var chord = 0, at = 0, center = 79;
    var motif = null, form = [], verseEnd = false;

    // The next shape to play: a verse is the tune, a variation, its
    // mirror, a bigger variation; a new flake starts a new verse.
    function nextShape() {
      if (!form.length) {
        if (!motif) motif = makeMotif(Math.random);
        form = [motif, varyMotif(motif, false), mirrorMotif(motif), varyMotif(motif, true)];
      }
      var m = form.shift();
      verseEnd = !form.length;
      return m;
    }

    // One phrase over the current chord, from time t; returns when it ends.
    function phrase(t) {
      var c = CHORDS[chord], pcs = absPcs(c), m = nextShape();
      var beat = BEAT * (0.9 + Math.random() * 0.2), n = m.deg.length;
      // The fragile, passing moment matters most: soft, sparse, much
      // silence, and some phrases break off before they're finished.
      var fade = 0.75 + Math.random() * 0.25; // this phrase's touch
      var cut = Math.random() < 0.25 ? 2 + Math.floor(Math.random() * 2) : n;
      // under it: perhaps a soft bass note, perhaps the chord rolled upwards
      if (Math.random() < 0.4) note(pickNote([(c.root + TONIC) % 12], 45, 57, 51), 0.12, t);
      if (Math.random() < 0.35) {
        var r = pickNote(pcs, 55, 62, 58);
        for (var j = 0; j < 3; j++) {
          note(r, 0.1 + Math.random() * 0.03, t + 0.04 + j * (0.06 + Math.random() * 0.05));
          r = pickNote(pcs, r + 3, r + 7, r + 4);
        }
      }
      // the tune: from a chord tone near where the last one sat
      var start = pickNote(pcs, 71, 86, center + Math.random() * 6 - 3);
      var k0 = noteStep(start), tt = t + beat * (0.5 + Math.random() * 0.5), played = [];
      for (var i = 0; i < Math.min(n, cut); i++) {
        var p = stepNote(k0 + m.deg[i] - m.deg[0], c.lydian);
        if (i === n - 1) p = pickNote(pcs, p - 2, p + 2, p); // it settles on the chord
        while (p > 96) p -= 12;
        while (p < 67) p += 12;
        // a breath: up a little, then fading away
        var v = (0.16 + 0.1 * Math.sin(Math.PI * (i + 0.5) / n) + (Math.random() - 0.5) * 0.05) * fade * (1 - 0.35 * i / n);
        if (i === n - 1 || i === cut - 1) v *= 0.8;
        if (i > 0 && Math.random() < 0.1) note(p + (Math.random() < 0.5 ? 2 : 1), v * 0.55, tt - 0.07); // a grace note
        note(p, v, tt);
        played.push([p, v, tt]);
        var push = i === 0 ? 1.06 : i >= n - 2 ? 1.28 : 0.95; // lean in, then slow at the end
        tt += m.dur[i] * beat * push * (1 + (Math.random() - 0.5) * 0.1);
      }
      center = 0.6 * center + 0.4 * start;
      // now and then the voice: one long note on the chord, swelling in and
      // fading, sometimes sighing down a step into a second
      if (Math.random() < 0.4) {
        var vt = t + beat * (1 + Math.random() * 2), vd = 4.5 + Math.random() * 3.5;
        var vp = pickNote(pcs, 62, 74, 67), vv = 0.7 + Math.random() * 0.3; // alto: warmer
        if (Math.random() < 0.35) {
          voice(vp, vt, vd * 0.6, vv);
          voice(stepNote(noteStep(vp) - 1, c.lydian), vt + vd * 0.45, vd * 0.7, vv * 0.85);
        } else {
          voice(vp, vt, vd, vv);
        }
      }
      // the bells: sometimes an echo of the tune an octave up, like a canon;
      // sometimes only its last note
      if (Math.random() < 0.1) {
        var lag = beat * (Math.random() < 0.5 ? 1.5 : 2);
        played.forEach(function (q) { bell(q[0] + 12 <= 100 ? q[0] + 12 : q[0], q[1] * 0.45, q[2] + lag); });
      } else if (Math.random() < 0.15) {
        var q = played[played.length - 1];
        bell(q[0] + 12 <= 100 ? q[0] + 12 : q[0], q[1] * 0.5, q[2] + 0.01);
      }
      var mv = MOVES[chord];
      chord = mv[Math.floor(Math.random() * mv.length)];
      // breathing room: a slow tide over about a minute and a half, longer
      // after a verse
      var tide = 1 + 0.5 * Math.sin(2 * Math.PI * t / 95);
      return tt + beat * (3.5 + Math.random() * 5) * tide + (verseEnd ? beat * (3 + Math.random() * 4) : 0);
    }

    return {
      fill: function (until) {
        if (at < ac.currentTime) at = ac.currentTime + 0.1;
        while (at < until) at = phrase(at);
      },
      // a new flake: its own tune, from the next phrase
      flake: function (name) {
        motif = makeMotif(seeded(String(name)));
        form = [];
      },
      // melting: two notes drifting down, slowing and fading
      melt: function (t) {
        var pcs = absPcs(CHORDS[chord]), p = pickNote(pcs, 84, 91, 88), gap = 0.36;
        for (var i = 0; i < 2; i++) {
          note(p, 0.14 - i * 0.04, t);
          t += gap;
          gap *= 1.45;
          p = pickNote(pcs, p - 7, p - 2, p - 4);
        }
      },
    };
  }

  function factory(container) {
    var dead = false;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var style = document.createElement('style');
    style.textContent = STYLE;
    var root = document.createElement('div');
    root.className = 'cx-snowflakes';
    root.tabIndex = 0;
    root.setAttribute('role', 'img');
    root.setAttribute('aria-label', 'Snowflake photographs by Wilson A. Bentley, melting one into the next');
    var canvas = document.createElement('canvas');
    var cap = document.createElement('div');
    cap.className = 'cx-snowflakes__cap';
    var name = document.createElement('span');
    name.appendChild(document.createTextNode('Photo credits: '));
    var who = document.createElement('a'); // the photographer, on Wikipedia
    who.className = 'cx-snowflakes__who';
    who.href = 'https://en.wikipedia.org/wiki/Wilson_Bentley';
    who.target = '_blank';
    who.rel = 'noopener';
    who.textContent = 'Wilson A. Bentley';
    name.appendChild(who);
    who.addEventListener('click', function (ev) { ev.stopPropagation(); }); // not a touch on the flake
    var hint = document.createElement('span');
    hint.className = 'cx-snowflakes__hint';
    hint.appendChild(document.createTextNode('Touch to melt · '));
    var pp = document.createElement('button');
    pp.type = 'button';
    pp.className = 'cx-snowflakes__pp';
    pp.textContent = 'Pause';
    hint.appendChild(pp);
    cap.appendChild(hint);
    cap.appendChild(name);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cx-snowflakes__btn';
    btn.innerHTML = ICON_GRID;
    btn.setAttribute('aria-label', 'Show all snowflakes');
    btn.title = 'All snowflakes';
    // Full screen: the project's own root, so only the snowflakes fill
    // the screen. Left out where the browser has no full-screen API.
    var full = document.createElement('button');
    full.type = 'button';
    full.className = 'cx-snowflakes__btn';
    full.innerHTML = ICON_FULL;
    full.setAttribute('aria-label', 'Full screen');
    full.title = 'Full screen';
    var canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen);
    // Sound: on to begin with (it starts at the first click, tap or key --
    // browsers allow no sound before). Left out where there's no Web Audio.
    var sound = document.createElement('button');
    sound.type = 'button';
    sound.className = 'cx-snowflakes__btn';
    sound.innerHTML = ICON_MUTE;
    sound.setAttribute('aria-label', 'Sound');
    sound.setAttribute('aria-pressed', 'false');
    sound.title = 'Sound';
    var canSound = !!(window.AudioContext || window.webkitAudioContext);
    var bar = document.createElement('div');
    bar.className = 'cx-snowflakes__bar';
    if (canSound) bar.appendChild(sound);
    if (canFull) bar.appendChild(full);
    bar.appendChild(btn);
    var grid = document.createElement('div');
    grid.className = 'cx-snowflakes__grid';
    grid.setAttribute('role', 'list');
    root.appendChild(canvas);
    root.appendChild(cap);
    var head = document.createElement('div');
    head.className = 'cx-snowflakes__head';
    var row = document.createElement('div');
    row.className = 'cx-snowflakes__row';
    var title = document.createElement('h1');
    title.className = 'cx-snowflakes__title';
    title.textContent = 'Snowcrystals';
    var info = document.createElement('button');
    info.type = 'button';
    info.className = 'cx-snowflakes__btn cx-snowflakes__info';
    info.innerHTML = ICON_INFO;
    info.setAttribute('aria-label', 'About Snowcrystals');
    info.setAttribute('aria-expanded', 'false');
    info.title = 'About';
    row.appendChild(title);
    var sub = document.createElement('p');
    sub.className = 'cx-snowflakes__sub';
    sub.textContent = 'explore the ephemeral beauty of snowflakes';
    var about = document.createElement('div');
    about.className = 'cx-snowflakes__box';
    about.id = 'cx-snowflakes-about-' + Math.random().toString(36).slice(2, 8);
    about.setAttribute('role', 'dialog');
    about.setAttribute('aria-label', 'About Snowcrystals');
    about.setAttribute('aria-hidden', 'true');
    info.setAttribute('aria-controls', about.id);
    var aboutIn = document.createElement('div');
    aboutIn.className = 'cx-snowflakes__boxin';
    var aboutX = document.createElement('button'); // in the info button's place
    aboutX.type = 'button';
    aboutX.className = 'cx-snowflakes__btn cx-snowflakes__boxx';
    aboutX.innerHTML = ICON_CLOSE;
    aboutX.setAttribute('aria-label', 'Close');
    aboutX.title = 'Close';
    about.appendChild(aboutIn);
    about.appendChild(aboutX);
    function para(parts) {
      var p = document.createElement('p');
      parts.forEach(function (x) { p.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
      aboutIn.appendChild(p);
    }
    var bentley = document.createElement('a');
    bentley.className = 'cx-snowflakes__who';
    bentley.href = 'https://en.wikipedia.org/wiki/Wilson_Bentley';
    bentley.target = '_blank';
    bentley.rel = 'noopener';
    bentley.textContent = 'Wilson A. Bentley';
    para(['An interactive exploration of the ephemeral beauty of snowflakes. Each snowflake is unique and fleeting: ' +
      'hover or click to watch it disappear, making room for another to emerge. A quiet reflection on impermanence, ' +
      'uniqueness, and the beauty of things that exist only for a moment.']);
    para(['Photographs: ', bentley, ' (1865\u20131931), Snow Crystal Photomicrographs (1885\u20131931).']);
    para(['Collection acquired: 1903, when Bentley donated 500 snowflake photographs to the Smithsonian Institution.']);
    head.appendChild(row);
    head.appendChild(sub);
    root.appendChild(head);
    root.appendChild(info);
    root.appendChild(about);
    var intro = document.createElement('div');
    intro.className = 'cx-snowflakes__intro';
    intro.textContent = 'Touch to melt';
    root.appendChild(intro);
    root.appendChild(grid);
    root.appendChild(bar);
    container.appendChild(style);
    container.appendChild(root);

    var ctx = canvas.getContext('2d');
    var mask = document.createElement('canvas'); // incoming flake, masked
    var mctx = mask.getContext('2d');
    var px = document.createElement('canvas'); // the flake being melted or grown
    px.width = px.height = SIZE;
    var pctx = px.getContext('2d');
    var pdata = pctx.createImageData(SIZE, SIZE);
    var W = 0, H = 0, dpr = 1;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, Math.round(root.clientWidth * dpr));
      H = Math.max(1, Math.round(root.clientHeight * dpr));
      canvas.width = W;
      canvas.height = H;
      draw();
    }

    var names = [];
    var deck = [];
    var cur = null; // {name, img}
    var next = null;
    var phase = 'hold'; // 'hold' | 'merge' | 'melt'
    var t0 = 0;
    var mk = 0; // merge progress, 0..1, kept so a resize mid-merge redraws it
    var mt = 0; // time into a melt, ms, the same for melts
    var want = false; // a click waiting for the next flake to load
    var wantFrom = null; // ...and where it was
    var picked = null; // a flake chosen in the gallery, loaded
    var picking = false; // that flake is still loading
    var regrow = false; // the large flake is to grow in again (its order not made yet)
    var paused = false;
    var pausedAt = 0;
    var gallery = false;
    var raf = 0;
    var loading = null;

    function deal() {
      if (!deck.length) {
        deck = names.slice();
        for (var i = deck.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var t = deck[i]; deck[i] = deck[j]; deck[j] = t;
        }
        if (cur && deck.length > 1 && deck[deck.length - 1] === cur.name) deck.unshift(deck.pop());
      }
      return deck.pop();
    }

    function load(n) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.decoding = 'async';
        img.onload = function () { resolve({ name: n, img: img }); };
        img.onerror = reject;
        img.src = BASE + n;
      });
    }

    function prefetch() {
      next = null;
      var n = deal();
      loading = load(n).then(function (f) {
        if (!dead) next = f;
        return f;
      }, function () {
        if (!dead) prefetch(); // a missing file: take the next one
      });
    }

    function box() {
      var s = Math.min(Math.min(W, H) * FIT, SIZE * MAX_SCALE * dpr);
      return { x: (W - s) / 2, y: (H - s) / 2 - (H > 140 * dpr ? 8 * dpr : 0), s: s };
    }

    function drawFlake(c, f, b, alpha) {
      c.globalAlpha = alpha;
      c.imageSmoothingQuality = 'high';
      c.drawImage(f.img, b.x, b.y, b.s, b.s);
      c.globalAlpha = 1;
    }

    function analyse(f) {
      if (!f.geo) f.geo = geometry(f.img, SIZE);
    }


    function drawMelt(b) {
      var cx = b.x + b.s / 2, cy = b.y + b.s / 2;
      if (reduce) {
        var e = Math.min(1, mt / 1200);
        drawFlake(ctx, cur, b, 1 - e);
        ctx.globalCompositeOperation = 'lighter';
        drawFlake(ctx, next, b, e);
        ctx.globalCompositeOperation = 'source-over';
        return;
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.globalCompositeOperation = 'lighten';
      if (mt < MELT_MS) {
        var p = mt / MELT_MS, e1 = p * p * (3 - 2 * p);
        var part = cur.part;
        if (part && part.v) {
          // touched while growing: the growth runs on, slowing to a stop,
          // and its glint fades, as the melt takes over -- no hard stop
          var u = Math.max(0, mt - part.m0);
          part.e = Math.min(1, part.e0 + part.v * COAST_MS * (1 - Math.exp(-u / COAST_MS)));
          part.glint = Math.max(0, 1 - u / 500);
        }
        paintMelt(cur.geo, cur.order, p, pdata, pctx, cur.part);
        var s = b.s * (1 - 0.06 * e1); // the ice draws in as it melts
        ctx.filter = 'blur(' + (e1 * 3 * b.s / SIZE).toFixed(2) + 'px)';
        ctx.drawImage(px, cx - s / 2, cy - s / 2, s, s);
        ctx.filter = 'none';
      } else if (mt >= MELT_MS + GAP_MS) {
        var p2 = Math.min(1, (mt - MELT_MS - GAP_MS) / GROW_MS);
        paintGrow(next.geo, next.order, 1 - Math.pow(1 - p2, 2), pdata, pctx); // quick at first, settling at the end
        ctx.drawImage(px, b.x, b.y, b.s, b.s);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    function draw() {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
      if (!cur) return;
      var b = box();
      if (phase === 'grow') {
        // After the gallery: the flake grows into view again (quickly at
        // first, settling at the end, as after a melt).
        if (regrow || !cur.order) return;
        var p = Math.max(0, Math.min(1, mt / GROW_MS));
        paintGrow(cur.geo, cur.order, 1 - Math.pow(1 - p, 2), pdata, pctx);
        ctx.imageSmoothingQuality = 'high';
        ctx.globalCompositeOperation = 'lighten';
        ctx.drawImage(px, b.x, b.y, b.s, b.s);
        ctx.globalCompositeOperation = 'source-over';
        return;
      }
      if (phase === 'melt' && next) {
        drawMelt(b);
        return;
      }
      if (phase !== 'merge' || !next) {
        if (cur.part) {
          // touched while growing, waiting for the next flake to load
          paintGrow(cur.geo, cur.part.k, cur.part.e, pdata, pctx);
          ctx.imageSmoothingQuality = 'high';
          ctx.globalCompositeOperation = 'lighten';
          ctx.drawImage(px, b.x, b.y, b.s, b.s);
          ctx.globalCompositeOperation = 'source-over';
        } else {
          drawFlake(ctx, cur, b, 1);
        }
        return;
      }
      var e = ease(mk);
      if (reduce) {
        drawFlake(ctx, cur, b, 1 - e);
        ctx.globalCompositeOperation = 'lighter';
        drawFlake(ctx, next, b, e);
        ctx.globalCompositeOperation = 'source-over';
        return;
      }
      // Outgoing: fades, a little slower at first so the arms linger.
      drawFlake(ctx, cur, b, 1 - Math.pow(e, 1.6));
      // Incoming: grown from the centre through a radial mask.
      if (mask.width !== W || mask.height !== H) { mask.width = W; mask.height = H; }
      mctx.globalCompositeOperation = 'source-over';
      mctx.clearRect(0, 0, W, H);
      drawFlake(mctx, next, b, 1);
      var cx = b.x + b.s / 2, cy = b.y + b.s / 2;
      var r = (b.s * 0.75) * e + 1; // to the square's corners at the end
      var g = mctx.createRadialGradient(cx, cy, Math.max(0, r * (1 - EDGE)), cx, cy, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      mctx.globalCompositeOperation = 'destination-in';
      mctx.fillStyle = g;
      mctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighten';
      ctx.drawImage(mask, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }

    function melt(from) {
      if (picked) { next = picked; picked = null; }
      if (!next) { want = true; wantFrom = from; return; } // runs once the next flake has loaded
      want = false;
      if (!reduce) {
        analyse(cur);
        analyse(next);
        cur.order = meltOrder(cur.geo, from);
        next.order = growOrder(next.geo);
      }
      phase = 'melt';
      mt = 0;
      meltAsk = null;
      t0 = performance.now();
      if (music) music.flake(next.name);
      accent('melt', 0.05);
    }

    function settle(now) {
      cur = next;
      cur.order = null; // free the per-click order
      cur.part = null;
      phase = 'hold';
      mk = 0;
      mt = 0;
      t0 = now;
      prefetch();
      draw();
    }

    // ---- touched while still growing -------------------------------------
    // A touch, click or hover while a flake crystallises is kept (meltAsk);
    // once the flake is half grown, it melts from that point -- straight
    // away if it is past half already. The melt starts from what has
    // grown; the rest never appears.
    var RIPE = 0.5;
    var COAST_MS = 450; // a touched growth slowing to a stop
    var meltAsk = null; // {from} -- from may be null (no point)

    // How far the flake on show has grown (0..1, as drawn), or -1 when it
    // isn't growing.
    function growth() {
      if (reduce) return -1;
      if (phase === 'grow' && !regrow && cur && cur.order) {
        var p = Math.max(0, Math.min(1, mt / GROW_MS));
        return 1 - Math.pow(1 - p, 2);
      }
      if (phase === 'melt' && next && next.order && mt >= MELT_MS + GAP_MS) {
        var q = Math.min(1, (mt - MELT_MS - GAP_MS) / GROW_MS);
        return 1 - Math.pow(1 - q, 2);
      }
      return -1;
    }

    // A melt asked for: now, later in the growth, or (outside a growth) not.
    function ask(from) {
      if (phase === 'hold') { melt(from); return; }
      if (growth() >= 0) meltAsk = { from: from }; // only while a flake is growing
    }

    function ripen(now) {
      if (!meltAsk) return false;
      var e = growth();
      if (e < RIPE) return false;
      var from = meltAsk.from;
      meltAsk = null;
      var f = phase === 'melt' ? next : cur;
      // how fast it was growing (per ms), so it can coast on
      var gp = phase === 'grow' ? mt / GROW_MS : (mt - MELT_MS - GAP_MS) / GROW_MS;
      var v = 2 * (1 - Math.min(1, gp)) / GROW_MS;
      f.part = { k: f.order, e: e, e0: e, v: v, glint: 1, m0: 0 };
      f.order = null;
      if (phase === 'melt') {
        cur.order = null; // the one that had melted
        cur = next;
        prefetch();
      }
      phase = 'hold';
      mt = 0;
      t0 = now;
      melt(from); // waits (want) if the next flake hasn't loaded yet
      if (phase === 'melt') {
        // start where the first pixels are already going, not from a
        // standstill (the front starts a little before the first pixel)
        var lead = MELT_MS * SOFT / (1 + 2 * SOFT);
        t0 = now - lead;
        mt = lead;
        f.part.m0 = lead;
      }
      draw();
      return true;
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (paused || gallery || !cur || now < calmUntil) return;
      if (phase === 'grow') {
        if (picking) return; // a flake picked in the gallery: wait for it
        if (regrow) {
          if (picked) {
            cur = picked;
            picked = null;
            if (next && next.name === cur.name) prefetch();
          }
          analyse(cur);
          cur.order = growOrder(cur.geo);
          regrow = false;
          if (music) music.flake(cur.name);
        }
        mt = now - t0;
        if (ripen(now)) return;
        draw();
        if (mt >= GROW_MS) {
          cur.order = null;
          phase = 'hold';
          mt = 0;
          t0 = now;
          draw();
        }
        return;
      }
      if (phase === 'hold' && warmth && !want) {
        // a pointer moving near the flake, or a finger on it: the melt
        // starts from its side
        var from = warmth;
        warmth = null;
        melt(from);
        if (phase !== 'melt') return;
      }
      if (phase === 'hold') {
        if ((want && next) || picked) melt(want ? wantFrom : null);
        else if (now - t0 >= HOLD_MS && next) {
          // untouched: melt and grow, as a touch would (from a random
          // side); reduced motion keeps the gentle merge
          if (reduce) { phase = 'merge'; t0 = now; } else melt(null);
        }
        else return; // nothing moves during a hold
      }
      if (phase === 'melt') {
        mt = now - t0;
        if (ripen(now)) return;
        if (mt < (reduce ? 1200 : MELT_MS + GAP_MS + GROW_MS)) draw();
        else settle(now);
        return;
      }
      if (phase === 'merge') {
        mk = Math.min(1, Math.max(0, (now - t0) / (reduce ? 1200 : MERGE_MS)));
        draw();
        if (mk >= 1) settle(now);
      }
    }

    // ---- sound -------------------------------------------------------------
    var ac = null, music = null, master = null, soundOn = false;
    var musicTimer = 0, suspendT = 0;

    function soundTick() { // compose two seconds ahead
      if (music && ac.state === 'running') music.fill(ac.currentTime + 2);
    }

    // Up when on, otherwise down and then the audio stops. Pausing the
    // snowflakes doesn't touch the music.
    function fadeSound() {
      var up = soundOn, t = ac.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      clearTimeout(suspendT);
      if (up) {
        if (ac.state !== 'running') ac.resume().then(soundTick, function () {}); // may wait for a click
        master.gain.linearRampToValueAtTime(MUSIC_VOL, t + 2.5);
        soundTick();
      } else {
        master.gain.linearRampToValueAtTime(0, t + 1.5);
        suspendT = setTimeout(function () {
          if (ac && !soundOn) ac.suspend();
        }, 1700);
      }
    }

    function setSound(on) {
      soundOn = on;
      sound.innerHTML = on ? ICON_SOUND : ICON_MUTE;
      sound.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on && !ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        ac.onstatechange = onAudioState;
        master = ac.createGain();
        master.gain.value = 0;
        var comp = ac.createDynamicsCompressor(); // keeps chords from peaking
        comp.threshold.value = -18;
        comp.ratio.value = 3;
        master.connect(comp);
        comp.connect(ac.destination);
        // the recorded piano; if it can't be loaded, the synthesised one
        loadPiano(ac, BASE + 'piano/').then(function (bank) {
          if (dead) return;
          music = makeMusic(ac, master, bank);
          if (cur) music.flake(cur.name);
        }, function (err) {
          console.warn('Snowflakes: piano samples', err);
          if (!dead) music = makeMusic(ac, master, null);
        }).then(soundTick);
        musicTimer = setInterval(soundTick, 250);
      }
      if (ac) fadeSound();
    }

    // Browsers keep a page silent until it's clicked, tapped or typed on:
    // the first of those anywhere starts the music, if it's on. On phones
    // only some of them count (the end of a tap, a click), so all are
    // listened to. iPhones also mute this kind of sound when the side
    // switch is on silent, unless the page says it is media playback:
    // audioSession where Safari has it (16.4+), otherwise a silent looping
    // <audio>, started in the tap, which makes iOS treat it as playback.
    var shush = null;
    function asPlayback() {
      if (navigator.audioSession) {
        try { navigator.audioSession.type = 'playback'; } catch (e) { /* not allowed here */ }
        return;
      }
      if (shush || !('ontouchend' in document)) return;
      var n = 4000, wav = new DataView(new ArrayBuffer(44 + n)); // 0.5 s of 8 kHz silence
      function str(o, t) { for (var i = 0; i < t.length; i++) wav.setUint8(o + i, t.charCodeAt(i)); }
      str(0, 'RIFF'); wav.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
      wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
      wav.setUint32(24, 8000, true); wav.setUint32(28, 8000, true); wav.setUint16(32, 1, true);
      wav.setUint16(34, 8, true); str(36, 'data'); wav.setUint32(40, n, true);
      for (var j = 0; j < n; j++) wav.setUint8(44 + j, 128);
      shush = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
      shush.loop = true;
      shush.setAttribute('playsinline', '');
      var played = shush.play();
      if (played && played.catch) played.catch(function () {});
    }
    var unlockArmed = false;
    function unlock() {
      if (!ac || !soundOn) return;
      asPlayback();
      if (ac.state !== 'running') {
        // a moment of silence started inside the tap: older iOS needs it
        var b = ac.createBufferSource();
        b.buffer = ac.createBuffer(1, 1, 22050);
        b.connect(ac.destination);
        b.start(0);
        ac.resume().then(soundTick, function () {});
      }
      if (ac.state === 'running') dropUnlock();
    }
    var UNLOCK = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
    function armUnlock() {
      if (unlockArmed) return;
      unlockArmed = true;
      UNLOCK.forEach(function (e) { document.addEventListener(e, unlock, true); });
    }
    // A phone locking, a call or another app stops the audio: the next
    // tap brings it back.
    function onAudioState() {
      if (soundOn && ac && ac.state !== 'running') armUnlock();
    }
    function onVisible() {
      if (document.visibilityState === 'visible' && soundOn && ac && ac.state !== 'running') {
        ac.resume().then(soundTick, function () {});
        armUnlock();
      }
    }
    // the first of them also ends the opening words
    function begin() {
      root.classList.add('is-started');
      UNLOCK.forEach(function (e) { document.removeEventListener(e, begin, true); });
    }
    function dropUnlock() {
      unlockArmed = false;
      UNLOCK.forEach(function (e) { document.removeEventListener(e, unlock, true); });
    }

    function onSound(ev) {
      ev.stopPropagation();
      // on but still held silent by the browser: this click starts it
      // (unlock, just before, has asked to resume) rather than turning it off
      if (soundOn && ac && ac.state !== 'running') return;
      setSound(!soundOn);
    }

    // The flake's own notes, when the sound is on.
    function accent(kind, delay) {
      if (!music || !soundOn || paused || ac.state !== 'running') return;
      music[kind](ac.currentTime + delay);
    }

    function togglePause() {
      paused = !paused;
      root.classList.toggle('is-paused', paused);
      pp.textContent = paused ? 'Resume' : 'Pause';
      if (paused) pausedAt = performance.now();
      else t0 += performance.now() - pausedAt;
    }

    // A click melts from where it landed; Enter, from a random side.
    // ---- info box ----------------------------------------------------------
    var infoOpen = false;
    function setInfo(on) {
      if (on === infoOpen) return;
      infoOpen = on;
      root.classList.toggle('is-about', on);
      about.setAttribute('aria-hidden', on ? 'false' : 'true');
      info.setAttribute('aria-expanded', on ? 'true' : 'false');
      (on ? aboutX : info).focus({ preventScroll: true });
    }
    function onInfo(ev) {
      ev.stopPropagation(); // not a touch on the flake
      setInfo(!infoOpen);
    }
    // The × or a click outside the text closes it; nothing in it melts a flake.
    function onBox(ev) {
      ev.stopPropagation();
      if (aboutX.contains(ev.target) || !aboutIn.contains(ev.target)) setInfo(false);
    }

    function onClick(ev) {
      if (infoOpen) { setInfo(false); return; } // a click beside the box closes it
      if (gallery || paused) return; // paused: nothing melts
      var from = ev && ev.type === 'click' && ev.detail ? nearFlake(ev) : null;
      ask(from); // a merge, or the melting itself: ignored
    }

    // ---- gallery ---------------------------------------------------------
    var galleryAt = 0;
    var calmUntil = 0;
    var built = false;

    function buildGrid() {
      if (built) return;
      built = true;
      // last plates first: the later plates' flakes read most clearly as
      // snowflakes, so they open the gallery (the slideshow order is its own)
      names.slice().reverse().forEach(function (n) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'listitem');
        b.setAttribute('aria-label', 'Show this snowflake');
        b.dataset.name = n;
        var img = document.createElement('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.alt = '';
        img.src = BASE + n;
        b.appendChild(img);
        grid.appendChild(b);
      });
    }

    // ---- gallery tiles: crystallising in, melting away -------------------
    var tiles = []; // tiles animating: {b, c, x, d, g, k, melt, at, dur, state}
    var tileRaf = 0;
    var tileDone = null; // called once every tile has finished
    var geos = {}; // name -> geometry at TILE px, computed once
    var leaving = false; // the gallery is melting away

    function inView() {
      var r = grid.getBoundingClientRect();
      return [].filter.call(grid.children, function (b) {
        var q = b.getBoundingClientRect();
        return q.bottom > r.top && q.top < r.bottom;
      });
    }

    function tileCanvas(b) {
      var c = b.querySelector('canvas');
      if (!c) {
        c = document.createElement('canvas');
        c.width = c.height = TILE;
        b.appendChild(c);
      }
      return c;
    }

    function tileGeo(b) {
      var n = b.dataset.name;
      if (!geos[n]) geos[n] = geometry(b.querySelector('img'), TILE);
      return geos[n];
    }

    function blank(t) {
      t.x.fillStyle = BG;
      t.x.fillRect(0, 0, TILE, TILE);
    }

    // The ice on show again: the image in place of the canvas, without its
    // fade, so nothing flickers.
    function thaw(b) {
      var img = b.querySelector('img');
      img.style.transition = 'none';
      b.classList.remove('is-ice');
      void img.offsetWidth;
      img.style.transition = '';
    }

    function tileFrame(now) {
      tileRaf = 0;
      if (dead) return;
      var busy = false;
      tiles.forEach(function (t) {
        if (t.state === 'done' || t.state === 'wait') { busy = busy || t.state === 'wait'; return; }
        var p = (now - t.at) / t.dur;
        if (p < 0) { busy = true; return; }
        if (p >= 1) {
          if (t.melt) { blank(t); t.c.style.filter = t.c.style.transform = ''; }
          else thaw(t.b);
          t.state = 'done';
          return;
        }
        busy = true;
        if (t.melt) {
          var e = p * p * (3 - 2 * p);
          paintMelt(t.g, t.k, p, t.d, t.x);
          t.c.style.filter = 'blur(' + (e * 1.2).toFixed(2) + 'px)';
          t.c.style.transform = 'scale(' + (1 - 0.06 * e).toFixed(3) + ')';
        } else {
          paintGrow(t.g, t.k, p * p, t.d, t.x); // ease in: slow start, then quicker
        }
        t.state = 'run';
      });
      if (busy) tileRaf = requestAnimationFrame(tileFrame);
      else if (tileDone) { var f = tileDone; tileDone = null; f(); }
    }

    function runTiles(done) {
      tileDone = done;
      if (!tileRaf) tileRaf = requestAnimationFrame(tileFrame);
    }

    // Opening: every tile in view hides, then grows in at a random moment
    // (0-0.65 s, counted from when its image has loaded) and pace (0.8-1.5 s),
    // easing in.
    function growTiles() {
      tiles = [];
      inView().forEach(function (b) {
        var c = tileCanvas(b);
        var t = { b: b, c: c, x: c.getContext('2d'), melt: false, state: 'wait' };
        t.d = t.x.createImageData(TILE, TILE);
        blank(t);
        b.classList.add('is-ice');
        tiles.push(t);
        var img = b.querySelector('img');
        var ready = img.complete && img.naturalWidth ? Promise.resolve() : img.decode();
        ready.then(function () {
          if (dead || t.state !== 'wait' || leaving) return;
          t.g = tileGeo(b);
          t.k = growOrder(t.g);
          t.at = performance.now() + Math.random() * 650;
          t.dur = 800 + Math.random() * 700;
          t.state = 'run';
          runTiles(null);
        }, function () {
          t.state = 'done'; // could not load: show the tile as it is
          thaw(b);
        });
      });
      runTiles(null);
    }

    // Closing: tiles still to come stay dark; the rest melt, each from a
    // random moment (0-0.6 s) at its own pace (1.1-1.8 s).
    function meltTiles(done) {
      var now = performance.now();
      var shown = inView().filter(function (b) {
        var t = null;
        tiles.forEach(function (u) { if (u.b === b) t = u; });
        if (t && t.state === 'wait') { t.state = 'done'; return false; }
        if (t && t.state === 'run' && !t.melt && now < t.at) { t.state = 'done'; return false; }
        var img = b.querySelector('img');
        return img.complete && img.naturalWidth > 0;
      });
      tiles = shown.map(function (b) {
        var c = tileCanvas(b);
        var t = { b: b, c: c, x: c.getContext('2d'), melt: true, state: 'run' };
        t.d = t.x.createImageData(TILE, TILE);
        t.g = tileGeo(b);
        t.k = meltOrder(t.g);
        t.at = now + Math.random() * 600;
        t.dur = 1100 + Math.random() * 700;
        paintMelt(t.g, t.k, 0, t.d, t.x);
        b.classList.add('is-ice');
        return t;
      });
      runTiles(done);
    }

    // After the backdrop has faded: every tile back to its plain image.
    function resetTiles() {
      tiles = [];
      [].forEach.call(grid.querySelectorAll('.is-ice'), function (b) {
        var c = b.querySelector('canvas');
        if (c) c.style.filter = c.style.transform = '';
        thaw(b);
      });
    }

    // quiet: a flake was picked -- no melting, the grid just fades to black
    // and the picked flake grows once the screen is dark.
    function setGallery(on, quiet) {
      if (on === gallery || leaving) return;
      if (on) setInfo(false);
      var now = performance.now();
      btn.innerHTML = on ? ICON_CLOSE : ICON_GRID;
      btn.setAttribute('aria-label', on ? 'Close the snowflakes' : 'Show all snowflakes');
      btn.title = on ? 'Close' : 'All snowflakes';
      if (on) {
        gallery = true;
        galleryAt = now;
        buildGrid();
        grid.scrollTop = 0;
        root.classList.add('is-gallery');
        if (!reduce) growTiles();
        return;
      }
      // The animation waits while the gallery is open, and on until it
      // has melted and faded away.
      // Then the large flake grows into view as the backdrop fades: the
      // one shown before, or the one picked. (Paused, or reduced motion:
      // the flake is simply there again; a picked one is melted into.)
      function away() {
        root.classList.remove('is-gallery');
        var end = performance.now();
        if (!reduce && !paused && cur) {
          phase = 'grow';
          regrow = true;
          mt = 0;
          calmUntil = 0;
          t0 = end + (quiet ? FADE_MS + 100 : 150);
          draw(); // dark until it starts growing
        } else {
          calmUntil = end + FADE_MS;
          t0 += calmUntil - galleryAt;
        }
        gallery = false;
        leaving = false;
        setTimeout(function () { if (!dead && !gallery) resetTiles(); }, FADE_MS);
        root.focus();
      }
      if (reduce || quiet) { away(); return; }
      leaving = true;
      meltTiles(away);
    }

    function onBtn(ev) {
      ev.stopPropagation();
      setGallery(!gallery);
    }

    function onGrid(ev) {
      ev.stopPropagation();
      if (leaving) return;
      var b = ev.target.closest('button');
      if (!b || !b.dataset.name) return;
      var n = b.dataset.name;
      if (paused) togglePause();
      setGallery(false, true);
      if (cur && n === cur.name) return;
      picking = true;
      load(n).then(function (f) {
        picking = false;
        if (!dead) picked = f; // grown in once the gallery has gone
      }, function () { picking = false; /* missing file: the current flake grows back */ });
    }

    // ---- warmth: a pointer or finger sets off the melt, from its side ---
    // A mouse moving over or near the flake (within a fifth of its size
    // outside it), or a finger touching it, starts the usual melt during
    // a hold, ordered from the pointer's position: the side it's on goes
    // first and the melt spreads away from it. Only movement counts, and
    // only after the flake has stood a moment, so a resting cursor doesn't
    // melt every new flake at once.
    var warmth = null; // {x, y} in image px: a melt asked for, from there
    var SETTLE_MS = 1500; // a new flake stands at least this long first

    function nearFlake(ev) {
      var r = canvas.getBoundingClientRect();
      var x = (ev.clientX - r.left) * dpr, y = (ev.clientY - r.top) * dpr;
      var b = box(), m = b.s * 0.2;
      if (x < b.x - m || x > b.x + b.s + m || y < b.y - m || y > b.y + b.s + m) return null;
      return { x: (x - b.x) / b.s * SIZE, y: (y - b.y) / b.s * SIZE };
    }

    function feel(ev) {
      if (gallery || reduce || paused || !cur) return;
      var at = nearFlake(ev);
      if (!at) return;
      if (phase === 'hold') {
        if (performance.now() - t0 >= SETTLE_MS) warmth = at;
      } else if (growth() >= 0 && !meltAsk) {
        meltAsk = { from: at }; // growing: melts once it's half grown
      }
    }

    function onPointerMove(ev) {
      if (ev.pointerType === 'mouse' || ev.buttons) feel(ev);
    }

    function onPointerDown(ev) {
      if (ev.pointerType !== 'mouse') feel(ev); // a finger: melts from where it touched
    }

    function isFull() {
      return (document.fullscreenElement || document.webkitFullscreenElement) === root;
    }

    function onFull(ev) {
      ev.stopPropagation();
      if (isFull()) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else {
        var r = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
        if (r && r.catch) r.catch(function () { /* refused: stay as is */ });
      }
    }

    function onFullChange() {
      var on = isFull();
      full.innerHTML = on ? ICON_SMALL : ICON_FULL;
      full.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
      full.title = on ? 'Leave full screen' : 'Full screen';
    }

    function onPP(ev) {
      ev.stopPropagation(); // not a click on the flake
      togglePause();
    }

    function onKey(ev) {
      if (ev.key === 'Escape' && infoOpen) { ev.preventDefault(); setInfo(false); }
      else if (ev.key === 'Escape' && gallery) { ev.preventDefault(); setGallery(false); }
      else if (gallery) return;
      else if (ev.key === ' ') { ev.preventDefault(); togglePause(); }
      else if (ev.key === 'Enter' && ev.target === root) { ev.preventDefault(); onClick(); }
    }

    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    pp.addEventListener('click', onPP);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);

    btn.addEventListener('click', onBtn);
    full.addEventListener('click', onFull);
    sound.addEventListener('click', onSound);
    info.addEventListener('click', onInfo);
    about.addEventListener('click', onBox);
    UNLOCK.forEach(function (e) { document.addEventListener(e, begin, true); });
    if (canSound) {
      armUnlock();
      document.addEventListener('visibilitychange', onVisible);
      setSound(true);
    }
    document.addEventListener('fullscreenchange', onFullChange);
    document.addEventListener('webkitfullscreenchange', onFullChange);
    grid.addEventListener('click', onGrid);
    var ro = new ResizeObserver(resize);
    ro.observe(root);
    resize();

    fetch(BASE + 'manifest.json')
      .then(function (r) {
        if (!r.ok) throw new Error('manifest ' + r.status);
        return r.json();
      })
      .then(function (list) {
        if (dead) return;
        names = list;
        prefetch();
        // A failed load starts another, so wait on whichever is current.
        function first() {
          return loading.then(function (f) { return f || first(); });
        }
        return first().then(function (f) {
          if (dead) return;
          cur = f;
          prefetch();
          if (reduce) {
            t0 = performance.now();
          } else {
            // the first flake crystallises out of the dark
            phase = 'grow';
            regrow = true;
            t0 = performance.now() + 600;
          }
          draw();
          raf = requestAnimationFrame(frame);
        });
      })
      .catch(function (err) {
        if (dead) return;
        name.textContent = 'The snowflakes could not be loaded.';
        console.warn('Snowflakes:', err);
      });

    return {
      remove: function () {
        dead = true;
        cancelAnimationFrame(raf);
        cancelAnimationFrame(tileRaf);
        ro.disconnect();
        root.removeEventListener('click', onClick);
        root.removeEventListener('keydown', onKey);
        pp.removeEventListener('click', onPP);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerdown', onPointerDown);

        btn.removeEventListener('click', onBtn);
        full.removeEventListener('click', onFull);
        sound.removeEventListener('click', onSound);
        info.removeEventListener('click', onInfo);
        about.removeEventListener('click', onBox);
        dropUnlock();
        document.removeEventListener('visibilitychange', onVisible);
        if (shush) { shush.pause(); URL.revokeObjectURL(shush.src); }
        UNLOCK.forEach(function (e) { document.removeEventListener(e, begin, true); });
        clearInterval(musicTimer);
        clearTimeout(suspendT);
        if (ac) ac.close();
        document.removeEventListener('fullscreenchange', onFullChange);
        document.removeEventListener('webkitfullscreenchange', onFullChange);
        if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        grid.removeEventListener('click', onGrid);
        root.remove();
        style.remove();
      },
    };
  }

  window.CXCanvasProjects = window.CXCanvasProjects || {};
  window.CXCanvasProjects['snowflakes'] = factory;
})();
