# JavaScript minification

Use Terser 5.51.4 at build time. Adding it gives the offline game 83,227 more bytes of room under the existing 1,000,000-byte limit. The source page still loads the original scripts, and the standalone, hosted and optional inline outputs share one compact JavaScript bundle. The builder keeps classic script order and leaves compression optimisations and name mangling off. This preserves the named globals, object keys and third-party QR entry point used by the game and its browser tests. [Builder](../tools/build.mjs)

## Comparison

Both builds used the same game files, HTML, CSS, font and notices from `cc1bd22abbafa7daf6cdba0e1746c9c0ef21d013` on Cloud Node 24.22.3. The trial changed the packaging step only. Compression estimates use gzip level 9 and Brotli quality 6 on each hosted file separately.

| Output or budget | Concatenated bytes | Compact bytes | Reduction in bytes |
| --- | ---: | ---: | ---: |
| Standalone HTML | 945,511 | 862,284 | 83,227 |
| Standalone headroom | 54,489 | 137,716 | |
| Optional inline HTML | 945,675 | 862,448 | 83,227 |
| Hosted JavaScript, raw | 345,661 | 262,434 | 83,227 |
| Hosted JavaScript, gzip 9 | 108,940 | 92,928 | 16,012 |
| Hosted JavaScript, Brotli 6 | 102,840 | 87,558 | 15,282 |
| All hosted files, raw | 812,074 | 728,847 | 83,227 |
| All hosted files, gzip 9 | 526,589 | 510,577 | 16,012 |
| All hosted files, Brotli 6 | 520,314 | 505,032 | 15,282 |

Every raw byte saved came from JavaScript. The hosted font is still 400,228 bytes and its base64 text takes 533,640 bytes in each offline file. Hosted HTML, CSS and font files matched byte for byte. The builder retained the complete font licence and QR copyright and permission notice.

A single pass over the game and QR code produced the smallest trial. Leaving the QR code unchanged produced a standalone file of 887,333 bytes. Compacting each file separately produced 862,334 bytes and required a separate transformation and safe separator for each script. The chosen pass gives the larger standalone saving with one transformation.

The median full build on this Cloud instance rose from 106 ms to 563 ms over five timed invocations per build after warm-up. The measured dependency install grew from 26 to 37 packages and from 11,308 to 16,228 KiB of allocated disk space. All 11 added packages are development dependencies. The runtime dependency count remained 26. The extra build work buys considerably more room for future text and drawing assets. Recheck the cap as content is added.

## Verification

After `npm ci`, run `node --test tests/build.test.mjs` and `node tools/build.mjs --inline`. The build checks cover the offline and hosted asset references, the original font and notices, classic script order and named globals. They also cover the raw closing-tag check and an unsafe output returned by a simulated minifier. The builder checks the exact compact script again before writing either inline page.

Use the [browser setup](../README.md#chromium-browser-checks) for Chromium smoke and run `tests/playthrough.py --bundle` to play the current full catalogue from the standalone file. The ordinary playthrough uses the source page. Rooms can be verified against the local server with the [contributor checks](../CONTRIBUTING.md#choose-checks-for-your-change). Chromium 158 passed the source and standalone smoke checks. The two standalone builds produced identical scores for all 15 seeded practice games in the pre-quiz benchmark. The optional inline file played from a file URL, and the hosted loopback page loaded its separate JavaScript, stylesheet and font. Loopback QR and audio, direct play, and room smoke in both connection modes passed. WebKit coverage for the compact bundle is pending. Include file-URL smoke, hosted assets and `--inline` in the final WebKit rehearsal.
