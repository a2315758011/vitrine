# FFmpeg Mastering

Purpose: exact, verified commands to turn stepped PNG frames into platform-safe masters, previews
and posters, plus the ffprobe values that prove each spec.

## Contents

1. H.264 showcase master from a PNG pipe
2. Color: why TV range and explicit BT.709 tags
3. Rate control, GOP and faststart
4. Audio muxing
5. 9:16 vertical deliverable (`1080×1920`)
6. VP9 hover preview and WebP poster
7. Why never GIF
8. Verification (ffprobe table, atom order, framemd5)

## 1. H.264 showcase master from a PNG pipe

```bash
<frame-producer> | ffmpeg -y -f image2pipe -framerate 60 -i - \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" \
  -an -c:v libx264 -profile:v high -level:v 4.2 -preset slow -crf 16 \
  -maxrate 16M -bufsize 32M -g 120 -pix_fmt yuv420p \
  -color_range tv -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -movflags +faststart master-1080p60.mp4
```

From numbered files instead of a pipe: `-framerate 60 -i frames/%05d.png` (same output args).
`-framerate` on the input is what makes the stream CFR; never use `-r` on the output to "fix"
a variable-rate capture — it duplicates or drops frames.

| Flag                           | Why                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| `-profile:v high -level:v 4.2` | Universal hardware decode; 4.2 is the lowest level allowing 1080p60                |
| `-preset slow`                 | ≈ 8–12 % smaller than `medium` at equal quality; `veryslow` adds ≈ 3 % for 2× time |
| `-crf 16`                      | Visually lossless for gradients/fog; platforms re-encode, so feed them headroom    |
| `-maxrate 16M -bufsize 32M`    | Caps spikes (particles, foliage) so uploads stay within social ingest limits       |
| `-g 120` (= fps × 2)           | 2 s GOP: fast seeking, matches platform segmenters                                 |
| `-pix_fmt yuv420p`             | 4:4:4 / 4:2:2 or 10-bit fail on many phones and browsers                           |
| `+faststart`                   | Moves `moov` before `mdat` so playback starts before full download                 |

CRF guide (1080p60 3D renders): 14 archival, **16 showcase**, 18 web embed, 20–23 drafts. Each
+6 CRF roughly halves bitrate.

Drafts: capture JPEG at quality 98 and use `-preset veryfast -crf 20`; never ship drafts.

## 2. Color: why TV range and explicit BT.709 tags

Browser screenshots are full-range sRGB RGB. Video players expect limited ("TV", 16–235 luma)
YUV with a declared matrix.

- **Matrix:** `scale=out_color_matrix=bt709` converts RGB → YUV with BT.709 coefficients. Without
  it, swscale defaults to BT.601 and reds/greens shift hue on playback.
- **Range:** `out_range=tv` maps 0–255 to 16–235. Full-range files that a player assumes are TV
  range look **crushed** (blacks clipped, high contrast); TV files flagged as full look **washed
  out** (gray blacks). Tagging plus actual range must agree.
- **Tags:** primaries, transfer and matrix must all read `bt709`. Untagged files are guessed per
  player (Safari, Chrome, QuickTime, phone galleries all guess differently).
- **Pitfall (FFmpeg 7+):** frames leaving the filter graph carry their own color properties, and
  untouched properties stay `unknown` — overriding the output flags `-color_primaries` /
  `-color_trc`. Result: `color_space=bt709` but primaries/transfer `unknown`. Fix with
  `setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709` at the end of
  `-vf` (or `-x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv`). Keep the
  output flags too for older builds.
- sRGB and BT.709 share primaries; their transfer curves differ slightly in the shadows. Tagging
  `bt709` is the convention every platform expects for SDR web video.

## 3. Rate control, GOP and faststart

- One-pass CRF + VBV (`maxrate`/`bufsize`) is right for showcase masters; two-pass ABR only when a
  platform demands an exact file size: `-b:v 12M -pass 1 -f null /dev/null` then `-pass 2`.
- Social re-encoders punish masters below ≈ 8 Mb/s at 1080p60 (visible blocking in fog, water,
  particles). Above ≈ 20 Mb/s some uploaders reject or re-encode harder.
- Keep `bufsize = 2 × maxrate`.
- Optional closed-GOP tuning for loops: `-x264-params keyint=120:min-keyint=120:scenecut=0` makes
  every segment start on an I-frame.

## 4. Audio muxing

Mux a separately rendered soundtrack (for deterministic capture, render audio offline and mux
after video):

```bash
ffmpeg -y -i master-1080p60.mp4 -i soundtrack.wav \
  -map 0:v:0 -map 1:a:0 -c:v copy \
  -c:a aac -b:a 256k -ar 48000 -ac 2 -shortest -movflags +faststart master-1080p60-audio.mp4
```

- `-c:v copy` keeps the video bit-exact (framemd5 unchanged).
- 48 kHz is the video standard; 44.1 kHz sources get resampled by platforms, sometimes with drift.
- `-shortest` trims to the shorter stream so the tail is not silent black or frozen.
- Loudness target for social: `-af loudnorm=I=-14:TP=-1.5:LRA=11` (two-pass loudnorm for
  precision); ambient-only pieces sit fine at −18 to −16 LUFS integrated.
- Fade audio edges to avoid clicks: `-af "afade=t=in:d=0.3,afade=t=out:st=14.6:d=0.4"`.

## 5. 9:16 vertical deliverable (`1080×1920`)

Vertical feeds (Reels, Shorts, TikTok, vertical X cards) require **1080 × 1920** at locked 60 fps
CFR. **Reframe natively in the 3D camera — never blind-center-crop a 16:9 master:** cropping 16:9
to 9:16 discards 68 % of the horizontal frame, slicing off silhouettes and destroying lead-room.

1. Set the headless viewport to `1080 × 1920` (aspect `0.5625`).
2. Adjust the vertical shot's dolly distance from the narrower horizontal FOV:
   `hFOV = 2·atan(tan(vFOV / 2) · 0.5625)` — e.g. at `vFOV = 27°` (50 mm), `hFOV` drops from
   `46.2°` (16:9) to `15.4°` (9:16), so pull back up to ≈ 3.16× (ratio `(16/9)/(9/16)`) or widen `vFOV` deliberately to keep the
   hero within 8–12 % horizontal margins.
3. Respect mobile overlay safe zones: keep primary focal subjects out of the top 14 %, bottom
   20 %, and rightmost 15 % where platform icons and captions sit.
4. Pipe the native `1080 × 1920` PNG stream into the exact same H.264 High@4.2 BT.709 TV-range
   command from §1:

```bash
<frame-producer-1080x1920> | ffmpeg -y -f image2pipe -framerate 60 -i - \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" \
  -an -c:v libx264 -profile:v high -level:v 4.2 -preset slow -crf 16 \
  -maxrate 16M -bufsize 32M -g 120 -pix_fmt yuv420p \
  -color_range tv -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -movflags +faststart master-1080x1920-60p.mp4
```

Audit with `python3 scripts/contact_sheet.py master-1080x1920-60p.mp4 --expect-fps 60 --expect-size 1080x1920 --cols 4 --rows 2 --width 270`.

## 6. VP9 hover preview and WebP poster

Hover previews autoplay muted in grids; they must be small and start instantly.

```bash
ffmpeg -y -i master-1080p60.mp4 -an \
  -vf "fps=30,scale=960:600:force_original_aspect_ratio=increase:flags=lanczos,crop=960:600" \
  -c:v libvpx-vp9 -crf 34 -b:v 1400k -maxrate 1900k -bufsize 2800k \
  -deadline good -cpu-used 2 -row-mt 1 -pix_fmt yuv420p preview.webm
```

- 960 × 600 (16:10) matches card thumbnails; `increase` + `crop` fills without letterboxing.
- `fps=30` halves size; hover previews do not need 60 fps.
- `lanczos` keeps thin edges (wires, branches) crisp when downscaling.
- Target 2–6 s, ≤ 1.5 MB. Loop seamlessly: start and end on the same shot.

Poster (first Shot 1 frame, same crop):

```bash
ffmpeg -y -ss 0 -i master-1080p60.mp4 -frames:v 1 \
  -vf "scale=960:600:force_original_aspect_ratio=increase:flags=lanczos,crop=960:600" poster.png
cwebp -q 90 poster.png -o poster.webp      # or: ffmpeg ... -c:v libwebp -quality 90 poster.webp
```

Many FFmpeg builds ship without `libwebp`; `cwebp` (libwebp tools) or the browser's
`Page.captureScreenshot({ format: 'webp', quality: 90 })` are reliable alternatives.

## 7. Why never GIF

GIF is 256-color, 1-bit alpha, no inter-frame compression worth the name: a 5 s 960 × 600 clip is
10–30× the size of the VP9 equivalent and bands every gradient (sky, fog, water). Use VP9/WebM
(or H.264 MP4 for maximum compatibility) with `muted autoplay loop playsinline`.

## 8. Verification

Field dump:

```bash
ffprobe -v error -select_streams v:0 -show_entries \
  stream=codec_name,profile,level,pix_fmt,width,height,r_frame_rate,avg_frame_rate,nb_frames,color_range,color_space,color_primaries,color_transfer \
  -of default=nw=1 master-1080p60.mp4
```

| Field               | Expected (showcase master)                    |
| ------------------- | --------------------------------------------- |
| `codec_name`        | `h264`                                        |
| `profile`           | `High`                                        |
| `level`             | `42`                                          |
| `pix_fmt`           | `yuv420p`                                     |
| `width` × `height`  | `1920` × `1080` (or `1080` × `1920` for 9:16) |
| `r_frame_rate`      | `60/1`                                        |
| `avg_frame_rate`    | `60/1` (equal ⇒ CFR)                          |
| `nb_frames`         | `duration × 60` (± 1)                         |
| `color_range`       | `tv`                                          |
| `color_space`       | `bt709`                                       |
| `color_primaries`   | `bt709`                                       |
| `color_transfer`    | `bt709`                                       |
| audio `codec_name`  | `aac`                                         |
| audio `sample_rate` | `48000`                                       |

Faststart: top-level atoms must read `ftyp, moov, …, mdat`. Check with
`ffprobe -v trace master.mp4 2>&1 | grep -m3 -E "type:'(moov|mdat)'"` or the bundled
`scripts/contact_sheet.py --audit-only`, which walks the box headers directly.

Determinism (decoded pixels, not file bytes):

```bash
ffmpeg -v error -i take-a.mp4 -map 0:v -f framemd5 a.md5
ffmpeg -v error -i take-b.mp4 -map 0:v -f framemd5 b.md5
diff a.md5 b.md5 && echo DETERMINISTIC || diff a.md5 b.md5 | head -4   # first differing frame
```

For PNG sequences before encoding: `shasum -a 256 frames/*.png > take.sha` and diff two takes.
Encode both takes with identical settings and thread count: x264 is deterministic for identical
input under identical settings, so any framemd5 difference comes from the renderer.
