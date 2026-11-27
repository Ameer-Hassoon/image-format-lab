# Image Format Lab

[![CI](https://github.com/Ameer-Hassoon/image-format-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/Ameer-Hassoon/image-format-lab/actions/workflows/ci.yml)

**Convert images between JPG, PNG, WebP, AVIF and SVG in the browser, then measure exactly what each conversion cost in file size, visual quality and time.**

**Live demo: [ameer-hassoon.github.io/image-format-lab](https://ameer-hassoon.github.io/image-format-lab/)** · Project report: [docs/report.md](docs/report.md)

Image processing project by Ameer Safaa Hassoon (امير صفاء حسون).

![Converter with before/after slider](docs/screenshots/converter.jpg)

The project answers one question: *which image format gives the best balance of size and quality?* Instead of guessing, the app encodes an image, decodes the result back to pixels and compares it with the original using standard image-quality metrics, all implemented from scratch. A benchmark on a standard image set then answers the question for photographs in general.

Everything runs locally in the browser. Images are never uploaded.

## Findings

From the built-in benchmark: JPG, WebP and AVIF at 11 quality settings on the 24 photographs of the [Kodak image set](#credits), 816 encodes in total. BD-rate is the average difference in file size at equal quality (negative = fewer bits).

| | At equal PSNR | At equal SSIM |
|---|---|---|
| WebP vs JPG | **−25.9%** (better on 24/24 images) | **+4.3%** (better on 4/24) |
| AVIF vs JPG | **−42.8%** (24/24) | **−15.6%** (23/24) |
| AVIF vs WebP | **−22.7%** (24/24) | **−16.6%** (24/24) |

1. **AVIF is the most efficient format** by either measure: 16–43% smaller than JPG for the same quality, and better on 23 of 24 photos even by SSIM.
2. **The quality metric can flip the conclusion.** WebP beats JPG by 26% when quality is measured with PSNR, but needs 4% *more* bits when it is measured with SSIM. Each encoder is tuned for a different idea of quality, which is why codec comparisons should report more than one metric.
3. **AVIF's efficiency costs time:** about 1.1 s per 768 × 512 photo on average, against 0.08 s for WebP and 0.15 s for JPG (balanced effort, in the browser).
4. **The quality slider is not comparable across formats.** At "quality 80", AVIF produces files 32% larger than JPG, but with a PSNR 4.9 dB higher.

Full method, tables and discussion: [docs/report.md](docs/report.md).

## Features

**Converter**
- Input: JPG, PNG, WebP, AVIF, SVG, GIF, BMP (drag and drop, file picker, or paste with Ctrl+V)
- Output: JPG, PNG, WebP, AVIF and SVG; results update as soon as any setting changes
- Quality, lossless mode (WebP, AVIF), encoding effort, chroma subsampling (4:2:0 or 4:4:4 for JPG and AVIF)
- Resizing with locked aspect ratio, grayscale, background colour for removed transparency
- Vector processing: SVG input is rasterised at any size; raster images are traced into SVG paths

**Find the smallest file.** Set a goal (SSIM ≥ 0.95, 0.98 or 0.99, or a file-size budget) and a binary search over the quality setting finds the answer in about seven test encodes, showing each step.

**Analysis** of every conversion (scroll down below the converter)

| Section | What it shows |
|---|---|
| Summary | New size, space saved, compression ratio, PSNR, SSIM, efficiency score, quality verdict |
| File size | Uncompressed vs original vs converted, bits per pixel |
| Quality | PSNR (overall and per channel), SSIM, MS-SSIM, MSE, max error, changed pixels, colour shift (ΔE) |
| Where it changed | Pixel-difference heatmap, SSIM map, and an 8× pixel inspector with Y / Cb / Cr channels and the JPEG 8×8 block grid |
| Colour | Brightness and RGB histograms before and after |
| Properties | Dimensions, transparency, unique colours, EXIF metadata, encode/decode time |
| Every format | The same image in all formats, with a recommendation |
| Quality curve | Rate–distortion curves for JPG, WebP and AVIF, and BD-rate between them |

**Batch mode.** Drop several images to convert them all with the same settings on parallel workers, then download a zip or export the measurements as CSV.

**Benchmark.** The Kodak study above, with saved results, average rate–distortion curves, per-image BD-rate and CSV/JSON export. It can be re-run in any browser.

**Bilingual interface**: English and Arabic, with a full right-to-left layout.

| Find the smallest file | Pixel inspector: Cb channel and 8×8 blocks |
|---|---|
| ![Binary search for the quality setting](docs/screenshots/search.png) | ![Pixel inspector](docs/screenshots/changes.jpg) |

![Benchmark results](docs/screenshots/benchmark.png)

![Average rate-distortion curves](docs/screenshots/benchmark-curves.png)

| Batch mode | Arabic interface |
|---|---|
| ![Batch mode](docs/screenshots/batch.jpg) | ![Arabic interface](docs/screenshots/arabic.jpg) |

| Format comparison | Quality versus size, with BD-rate |
|---|---|
| ![Every format compared](docs/screenshots/formats.png) | ![Quality versus size](docs/screenshots/curve.png) |

![Quality metrics](docs/screenshots/quality.png)

## Architecture

```mermaid
flowchart LR
  subgraph Main["Main thread (React UI)"]
    UI[Converter, batch and benchmark views] --> Lab[useLab / useBatch state]
    Lab --> Pipe[pipeline.ts]
  end
  subgraph Workers["Worker pool (up to 4 Web Workers)"]
    W1[codec.worker.ts] --> Codecs["WebAssembly codecs<br/>MozJPEG · OxiPNG · libwebp · libavif"]
    W1 --> Trace[ImageTracer]
    W1 --> Metrics["metrics.ts<br/>PSNR · SSIM · MS-SSIM · ΔE"]
  end
  Pipe <-- "Comlink messages,<br/>transferred pixel buffers" --> W1
  Lab --> BD["bd.ts<br/>BD-rate (PCHIP)"]
```

- **Pipeline** (`src/lib/pipeline.ts`): decode → prepare (resize, grayscale) → encode → decode → measure. The worker keeps the prepared reference image, so it is not copied for every encode.
- **Cancellation:** every conversion has a job id; a newer request terminates the running worker instead of queueing behind it.
- **Worker pool** (`src/worker/pool.ts`): the format comparison, quality curve, batch mode and benchmark spread independent encodes over parallel workers.

## How the measurements work

All metrics are implemented in TypeScript in [`src/lib/metrics.ts`](src/lib/metrics.ts) and [`src/lib/bd.ts`](src/lib/bd.ts), with unit tests.

Measuring against the *prepared* reference means the numbers reflect compression loss only, not resizing. Transparent images are composited over the same background before comparison.

- **MSE**: mean of the squared differences of all R, G, B values.
- **PSNR** = 10 · log₁₀(255² / MSE), in dB. Identical images give ∞.
- **SSIM**: structural similarity (Wang et al., 2004) on Rec. 601 luma, with an 11×11 Gaussian window (σ = 1.5), K₁ = 0.01, K₂ = 0.03, and the automatic downsampling step of the authors' reference implementation.
- **MS-SSIM**: multi-scale SSIM (Wang, Simoncelli and Bovik, 2003) over five scales with the published weights.
- **ΔE (CIE76)**: colour difference in CIELAB (sRGB → linear → XYZ D65 → Lab), mean and 95th percentile.
- **BD-rate** (Bjøntegaard, VCEG-M33): log bitrate is interpolated against quality (PSNR, or SSIM in dB as −10·log₁₀(1 − SSIM)) with monotone piecewise-cubic (PCHIP) interpolation, and the average gap is taken over the quality range both curves cover.
- **YCbCr**: the JFIF (ITU-T T.871) conversion that JPEG uses, for the channel view.
- **Compression ratio** = original size / new size. **Bits per pixel** = size in bits / pixel count.
- **Efficiency score** = space saved × SSIM × 100 (0 if the file got bigger).
- **Recommendation**: the smallest file whose SSIM is at least 0.95; if none reaches it, the one with the highest SSIM.

**Quality verdict** (from SSIM): identical (MSE = 0), ≥ 0.99 visually identical, ≥ 0.95 excellent, ≥ 0.90 good, ≥ 0.80 noticeable loss, below that poor.

## Performance

Time to run the benchmark on 4 images (136 encodes), measured with the `workers` URL parameter on a laptop with an Intel Core i5-1235U (2 performance cores, 8 efficiency cores, 15 W):

| Workers | 1 | 2 | 3 | 4 | 6 | 8 |
|---|---|---|---|---|---|---|
| Time | 47.6 s | 33.7 s | 25.3 s | 21.2 s | 18.2 s | 16.7 s |
| Speed-up | 1.0× | 1.4× | 1.9× | 2.2× | 2.6× | 2.8× |

Background jobs measure only size, PSNR and SSIM, and skip the colour statistics they don't use; that alone cut the single-worker time from 80.6 s to 47.6 s. The idle worker pool is also kept between conversions instead of restarted, which shortens the background analysis after each settings change by about 20%.

Scaling stops short of linear because only two of the CPU's cores are full-speed cores and the chip shares a 15 W power limit. The app uses up to four workers by default to keep memory use reasonable.

To repeat it: open `?view=benchmark&workers=1&images=4` and press "Run in this browser".

## Testing

- **49 unit tests** (Vitest) for the metrics, BD-rate, MS-SSIM, YCbCr, the binary search, the benchmark summaries, CSV export, EXIF detection and format detection.
- **8 end-to-end tests** (Playwright) that drive the real app in Chromium: format switching (including rapid clicks and the keyboard), the analysis sections, the quality search, batch mode with zip download, the benchmark page and the Arabic layout.
- **GitHub Actions** runs lint, type checking, unit tests, the build and the end-to-end tests on every push, then deploys `main` to GitHub Pages.

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
npm run dev           # http://localhost:5173
npm test              # unit tests
npm run test:e2e      # end-to-end tests (first time: npx playwright install chromium)
npm run build         # production build in dist/
npm run benchmark     # re-run the Kodak benchmark headlessly (needs npm run dev)
npm run screenshots   # regenerate the README screenshots (needs npm run dev)
```

## Project structure

```
src/
  lib/
    metrics.ts          MSE, PSNR, SSIM, MS-SSIM, ΔE, YCbCr, histograms, heatmaps
    bd.ts               BD-rate with PCHIP interpolation
    search.ts           binary search over the quality setting
    benchmark.ts        benchmark data model and summaries
    pipeline.ts         decode → prepare → encode → decode → measure
    analysis.ts         verdicts, efficiency score, recommendation
    imageio.ts          file reading, SVG rasterisation
    formats.ts          format definitions and detection (magic bytes)
    *.test.ts           unit tests
  worker/
    codec.worker.ts     WebAssembly codecs, resizing, tracing, metrics
    pool.ts             worker pool
  lab/useLab.ts         converter state, cancellation, background analysis
  batch/                batch mode
  benchmark/            benchmark runner and page
  sections/             the analysis sections
  components/           viewer, settings, search panel, shared UI
  i18n/                 English and Arabic text
e2e/                    Playwright tests
scripts/                headless benchmark and screenshot scripts
public/benchmark/       Kodak images and saved benchmark results
```

## Limitations

- Very large images (over 50 megapixels) are rejected to stay within browser memory.
- AVIF encoding is much slower than the other formats, especially at the "Smallest" effort level.
- Vector tracing suits logos and flat graphics. Photos produce very large SVG files, so the format comparison skips SVG for images with many colours.
- The per-image quality curve uses a copy of at most 640 px so it finishes quickly; the benchmark uses the full 768 × 512 images.
- SSIM is computed on brightness only; colour errors show up in PSNR and ΔE instead.
- Metrics treat images as sRGB and ignore embedded colour profiles.

## Credits

- Codecs: [jSquash](https://github.com/jamsinclair/jSquash) (MozJPEG, OxiPNG, libwebp, libavif, from Google's Squoosh); tracing: [ImageTracer](https://github.com/jankovicsandras/imagetracerjs).
- Benchmark images: Kodak Lossless True Color Image Suite, released by the Eastman Kodak Company for unrestricted use (copy from [r0k.us/graphics/kodak](https://r0k.us/graphics/kodak/)).
