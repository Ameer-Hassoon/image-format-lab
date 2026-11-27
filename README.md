# Image Format Lab

**Convert images between JPG, PNG, WebP, AVIF and SVG in the browser, then measure exactly what each conversion cost in file size, visual quality and time.**

Image processing project by Ameer Safaa Hassoon (امير صفاء حسون).

![Converter with before/after slider](docs/screenshots/converter.jpg)

The project answers one question: *which image format gives the best balance of size and quality for a specific image?* Instead of guessing, the app encodes your image, decodes the result back to pixels, and compares it with the original using standard image-quality metrics.

Everything runs locally in the browser. Images are never uploaded.

## Features

**Conversion**
- Input: JPG, PNG, WebP, AVIF, SVG, GIF, BMP (drag and drop, file picker, or paste with Ctrl+V)
- Output: JPG, PNG, WebP, AVIF and SVG
- Live results: picking a format or changing any setting converts the image again straight away
- Quality slider, lossless mode (WebP, AVIF), encoding effort (speed vs size)
- Resizing with locked aspect ratio, grayscale conversion
- Transparency handling: a chosen background colour fills transparent areas for JPG
- Vector processing: SVG input is rasterised at any size; raster images are traced into SVG paths (vectorisation)

**Analysis** (scroll down below the converter)
| Section | What it shows |
|---|---|
| Summary | New size, space saved, compression ratio, PSNR, SSIM, efficiency score, quality verdict |
| File size | Uncompressed vs original vs converted, bits per pixel |
| Quality | PSNR (overall and per channel), SSIM, MSE, max error, changed pixels, colour shift (ΔE) |
| Where it changed | Pixel-difference heatmap, SSIM map, and an 8× pixel inspector |
| Colour | Brightness and RGB histograms before and after |
| Properties | Dimensions, bit depth, transparency, unique colours, EXIF metadata, encode/decode time |
| Every format | The same image in all formats, with a recommendation |
| Quality curve | Rate–distortion curve (bits per pixel vs SSIM) for JPG, WebP and AVIF |

**Bilingual interface**: English and Arabic, with a full right-to-left layout.

| Format comparison | Rate–distortion curve |
|---|---|
| ![Every format compared](docs/screenshots/formats.png) | ![Quality versus size](docs/screenshots/curve.png) |

![Quality metrics](docs/screenshots/quality.png)

![Arabic interface](docs/screenshots/arabic.jpg)

## How the measurements work

All metrics are implemented from scratch in TypeScript in [`src/lib/metrics.ts`](src/lib/metrics.ts) and covered by unit tests.

**Pipeline**

1. **Decode** the source file into RGBA pixels.
2. **Prepare** the reference image (resize, grayscale).
3. **Encode** the reference into the target format with a WebAssembly codec.
4. **Decode** the new file back into pixels.
5. **Measure** the decoded output against the reference.

Measuring against the *prepared* reference means the numbers reflect compression loss only, not resizing. Transparent images are composited over the same background before comparison.

**Metrics**

- **MSE**: mean of the squared differences of all R, G, B values.
- **PSNR** = 10 · log₁₀(255² / MSE), in dB. Identical images give ∞.
- **SSIM**: structural similarity (Wang et al., 2004) on Rec. 601 luma, using an 11×11 Gaussian window (σ = 1.5), K₁ = 0.01, K₂ = 0.03, and the automatic downsampling step of the authors' reference implementation for large images.
- **ΔE (CIE76)**: colour difference in CIELAB (sRGB → linear → XYZ D65 → Lab), mean and 95th percentile.
- **Compression ratio** = original size / new size. **Bits per pixel** = size in bits / pixel count.
- **Efficiency score** = space saved × SSIM × 100 (0 if the file got bigger).
- **Recommendation**: the smallest file whose SSIM is at least 0.95; if none reaches it, the one with the highest SSIM.

**Quality verdict** (from SSIM): identical (MSE = 0), ≥ 0.99 visually identical, ≥ 0.95 excellent, ≥ 0.90 good, ≥ 0.80 noticeable loss, below that poor.

## Tech stack

- **React 19 + TypeScript**, built with **Vite**
- **Tailwind CSS v4**
- **WebAssembly codecs** via [jSquash](https://github.com/jamsinclair/jSquash): MozJPEG, OxiPNG, libwebp, libavif (the encoders behind Google's Squoosh)
- **ImageTracer** for raster-to-vector tracing
- **Web Worker + Comlink**: all encoding and measuring runs off the main thread, so the page never freezes
- **Recharts** for the quality curves
- **Vitest** for unit tests

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # metric unit tests
npm run build    # production build in dist/
```

## Project structure

```
src/
  lib/
    metrics.ts         MSE, PSNR, SSIM, ΔE, histograms, heatmaps
    metrics.test.ts    unit tests
    analysis.ts        verdicts, efficiency score, format recommendation
    pipeline.ts        decode → prepare → encode → decode → measure
    imageio.ts         file reading, SVG rasterisation
    formats.ts         format definitions and detection (magic bytes)
  worker/
    codec.worker.ts    WebAssembly encoders/decoders, resizing, tracing, metrics
  lab/useLab.ts        app state, cancellation, background analysis
  sections/            the analysis sections of the page
  components/          viewer, settings panel, shared UI
  i18n/                English and Arabic text
```

## Limitations

- Very large images (over 50 megapixels) are rejected to stay within browser memory.
- AVIF encoding is slower than the other formats, especially at the "Smallest" effort level.
- Vector tracing suits logos and flat graphics. Photos produce very large SVG files, so the format comparison skips SVG for images with many colours.
- Large images are traced at up to 1000 px and scaled up, which limits fine detail in SVG output.
- The quality curve is measured on a copy of at most 640 px so it finishes quickly; bits per pixel keeps it comparable.
- Metrics treat images as sRGB and ignore embedded colour profiles.
