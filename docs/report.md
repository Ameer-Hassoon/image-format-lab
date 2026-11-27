# Image Format Lab: Measuring the Cost of Image Compression

**Project report** · Ameer Safaa Hassoon (امير صفاء حسون)

Source code: <https://github.com/Ameer-Hassoon/image-format-lab> · Live application: <https://ameer-hassoon.github.io/image-format-lab/>

---

## Abstract

Image Format Lab is a browser application that converts images between JPG, PNG, WebP, AVIF and SVG and measures what each conversion costs in file size, visual quality and time. All encoding runs in WebAssembly builds of the reference codecs (MozJPEG, OxiPNG, libwebp and libavif), and all quality metrics (MSE, PSNR, SSIM, MS-SSIM, CIE ΔE and the Bjøntegaard delta rate) are implemented from scratch and unit-tested. Using the application's built-in benchmark on the 24 images of the Kodak test set (816 encodes), AVIF needs 42.8% fewer bits than JPG for the same PSNR and 15.6% fewer for the same SSIM. WebP needs 25.9% fewer bits than JPG at equal PSNR but 4.3% more at equal SSIM. The quality metric chosen can therefore reverse the conclusion of a format comparison.

## 1. Objectives

The project set out to:

1. Convert between JPG, PNG, WebP, AVIF and SVG, including vectorising raster images and rasterising SVG.
2. Give control over the parameters that matter: quality, lossless mode, encoding effort, chroma subsampling, size and colour.
3. Measure every conversion with standard metrics: compression ratio, bits per pixel, PSNR, SSIM and processing time.
4. Answer, with evidence, which format gives the best balance of size and quality.

All four are met. Beyond the original plan, the project adds MS-SSIM, BD-rate, a search for the smallest file that meets a quality goal, batch conversion, and a reproducible benchmark on a standard image set.

## 2. Background

### 2.1 The formats

| Format | Year | Compression | Transparency | Notes |
|---|---|---|---|---|
| JPG | 1992 | Lossy | No | 8×8 block DCT, quantisation, Huffman coding |
| PNG | 1996 | Lossless | Yes | Prediction filters + DEFLATE |
| WebP | 2010 | Lossy or lossless | Yes | Lossy mode from the VP8 video codec: block prediction + transform |
| AVIF | 2019 | Lossy or lossless | Yes | Intra frames of the AV1 video codec: large variable blocks, many prediction modes, in-loop filters |
| SVG | 2001 | Vector | Yes | Shapes and paths as XML text; scales without loss |

### 2.2 How lossy compression saves space

Lossy codecs share three ideas:

- **Colour transform and chroma subsampling.** RGB is converted to YCbCr: one brightness channel (Y) and two colour-difference channels (Cb, Cr). The eye resolves brightness detail much better than colour detail, so the colour channels are usually stored at half resolution in both directions (4:2:0), which removes half of all samples before any other compression.
- **Transform coding.** Blocks of pixels are transformed (the DCT in JPG) so that energy concentrates in a few low-frequency coefficients. Quantisation then rounds the coefficients, discarding fine detail; the quality setting controls how coarse the rounding is.
- **Prediction (WebP, AVIF).** Each block is predicted from already-decoded neighbours and only the difference is coded. AVIF has far more block sizes and prediction modes than WebP, and filters that smooth block edges, which is why it compresses better and encodes more slowly.

The application makes these ideas visible: the pixel inspector can show the Y, Cb and Cr channels of the original and the converted image, and overlay JPG's 8×8 block grid.

## 3. Quality metrics

All metrics compare the decoded output *y* with the reference *x* (the source after any resizing), both composited over the same background.

**MSE and PSNR.** MSE = (1/3N) Σ (x − y)² over all R, G, B values of N pixels. PSNR = 10 · log₁₀(255² / MSE) dB. PSNR is simple and widely reported, but it treats every error the same wherever it occurs.

**SSIM** (Wang et al., 2004) compares local brightness, contrast and structure in 11×11 Gaussian windows (σ = 1.5) on the luma channel:

SSIM(x, y) = [(2μₓμᵧ + C₁)(2σₓᵧ + C₂)] / [(μₓ² + μᵧ² + C₁)(σₓ² + σᵧ² + C₂)], with C₁ = (0.01·255)², C₂ = (0.03·255)²,

averaged over all windows. Like the authors' reference code, large images are first downsampled by a factor of round(min(w, h) / 256).

**MS-SSIM** (Wang, Simoncelli and Bovik, 2003) evaluates the contrast-structure term at five scales, halving the image each time, and the luminance term at the coarsest scale, combined with the weights 0.0448, 0.2856, 0.3001, 0.2363 and 0.1333.

**ΔE (CIE76)** is the Euclidean distance in CIELAB after converting sRGB → linear RGB → XYZ (D65) → Lab. A ΔE below about 2.3 is barely noticeable.

**BD-rate** (Bjøntegaard, ITU-T VCEG-M33, 2001) summarises two rate–distortion curves as one number: the average percentage difference in bitrate at equal quality. For each curve, log₁₀(bits per pixel) is interpolated as a function of quality; the two functions are integrated over the quality range both curves cover, and

BD-rate = 10^((∫ log R_test − ∫ log R_ref) / (q_high − q_low)) − 1.

The original method fits a cubic polynomial through four points. This implementation uses monotone piecewise-cubic (PCHIP) interpolation, as current codec-testing scripts do, because it handles eleven points without overshooting. For SSIM, quality is first expressed in decibels as −10 · log₁₀(1 − SSIM) so that differences near 1 are not compressed together.

Each metric is verified by unit tests against known cases: identical images (PSNR = ∞, SSIM = 1), a constant offset of 10 levels (MSE = 100, PSNR = 28.13 dB), the JFIF colour values of pure red, white and blue, and synthetic curves with a known 30% bitrate saving for BD-rate.

## 4. System design

### 4.1 Architecture

The application is written in TypeScript with React and runs entirely in the browser; no image is uploaded. It has three parts:

1. **The interface** (main thread): the converter, batch mode and benchmark views, in English and Arabic with a right-to-left layout.
2. **Codec workers** (Web Workers): each holds the WebAssembly encoders and decoders, the vector tracer and the metric code. Pixel buffers are transferred between threads rather than copied, and the prepared reference image stays inside the worker.
3. **A worker pool** that runs independent encodes in parallel: the comparison of all formats, the quality curve, batch conversion and the benchmark.

### 4.2 The measurement pipeline

For every conversion:

1. **Decode** the source file to RGBA pixels (SVG is rasterised at the requested size).
2. **Prepare** the reference: resize and optionally convert to grayscale.
3. **Encode** the reference into the target format.
4. **Decode** the new file back to pixels.
5. **Measure** the decoded pixels against the reference.

Measuring against the prepared reference isolates the loss caused by compression from the change caused by resizing.

### 4.3 Responsiveness

Changing any setting starts a new conversion after a 250 ms pause, so dragging a slider produces one conversion rather than dozens. Each conversion has a job number; when a newer one starts, the worker running the old one is terminated so the newest request never waits behind stale work.

### 4.4 Finding the smallest file

File size and SSIM both increase with the quality setting, so the lowest quality that reaches an SSIM goal (or the highest that fits a size budget) can be found by binary search over the range 1–100. That takes about seven encodes instead of a hundred. On the sample photograph, with JPG at 4:4:4, the goal SSIM ≥ 0.95 was met at quality 20 (13.6 KB, SSIM 0.954) after testing qualities 50, 25, 13, 19, 22, 21 and 20.

## 5. Experiments

### 5.1 Setup

- **Images:** the Kodak Lossless True Color Image Suite: 24 photographs of 768 × 512 pixels (some in portrait orientation), the standard test set of image-compression research.
- **Encoders:** MozJPEG (progressive, optimised Huffman tables), libwebp (method 4), libavif (speed 6), all with balanced effort and 4:2:0 chroma, at quality 10, 20, 30, 40, 50, 60, 70, 80, 90, 95 and 100. PNG (OxiPNG, lossless) once per image as a reference.
- **Measurements:** file size in bits per pixel, PSNR over RGB, SSIM on luma and encoding time: 816 encodes in total.
- **Environment:** Chromium 155 on Linux, Intel Core i5-1235U, 4 parallel workers; the full run took 139 s.

The raw data (one row per encode) can be exported from the Benchmark page as CSV or JSON, and the run can be repeated with `npm run benchmark`.

### 5.2 Bitrate savings (BD-rate)

BD-rate was computed per image and then averaged. Negative values mean the first format needs fewer bits for the same quality.

| | Mean at equal PSNR | Median | Better on | Mean at equal SSIM | Median | Better on |
|---|---|---|---|---|---|---|
| WebP vs JPG | −25.9% | −26.2% | 24 / 24 | +4.3% | +4.2% | 4 / 24 |
| AVIF vs JPG | −42.8% | −43.0% | 24 / 24 | −15.6% | −15.3% | 23 / 24 |
| AVIF vs WebP | −22.7% | −21.8% | 24 / 24 | −16.6% | −16.4% | 24 / 24 |

### 5.3 What one quality setting gives in each format

Averages over the 24 images (a 768 × 512 image is 1,152 KB uncompressed):

| Quality | Format | Average size | Bits per pixel | PSNR | SSIM | Encode time |
|---|---|---|---|---|---|---|
| 50 | JPG | 31.5 KB | 0.66 | 31.31 dB | 0.968 | 86 ms |
| 50 | WebP | 34.6 KB | 0.72 | 33.24 dB | 0.970 | 77 ms |
| 50 | AVIF | 32.3 KB | 0.67 | 34.26 dB | 0.975 | 1.10 s |
| 80 | JPG | 60.5 KB | 1.26 | 34.67 dB | 0.990 | 130 ms |
| 80 | WebP | 58.4 KB | 1.22 | 36.37 dB | 0.987 | 83 ms |
| 80 | AVIF | 79.6 KB | 1.66 | 39.58 dB | 0.994 | 1.10 s |
| 90 | JPG | 91.9 KB | 1.91 | 37.28 dB | 0.996 | 168 ms |
| 90 | WebP | 96.5 KB | 2.01 | 39.56 dB | 0.995 | 93 ms |
| 90 | AVIF | 127.2 KB | 2.65 | 42.18 dB | 0.998 | 1.31 s |
| – | PNG (lossless) | 600.9 KB | 12.52 | ∞ | 1.000 | 720 ms |

Across all quality settings, mean encode times were 146 ms for JPG, 83 ms for WebP and 1,061 ms for AVIF.

### 5.4 Image by image

AVIF beat JPG at equal SSIM on 23 of 24 photos. The largest savings were on kodim23 (−29.1%), kodim03 (−28.1%) and kodim07 (−26.2%); the first two have large smooth areas (the parrots' background, the hats). The only loss was kodim13 (+1.0%), a highly textured landscape full of fine detail, where all codecs struggle and AVIF's smoothing filters give no advantage. WebP beat JPG at equal SSIM on only four photos (kodim02, 03, 05 and 07); its worst cases were kodim16 (+13.6%) and kodim19 (+11.4%).

### 5.5 Chroma subsampling

On the sample photograph (1600 × 1000), JPG at quality 75 produced 52.2 KB with 4:2:0 chroma and 67.8 KB with 4:4:4, an increase of 30% for colour detail that is hard to see in a photograph. 4:4:4 is worth its cost mainly for sharp coloured edges such as text and user-interface screenshots.

### 5.6 Parallel speed-up

Running the benchmark on four images (136 encodes) with different numbers of workers:

| Workers | 1 | 2 | 3 | 4 | 6 | 8 |
|---|---|---|---|---|---|---|
| Time | 47.6 s | 33.7 s | 25.3 s | 21.2 s | 18.2 s | 16.7 s |
| Speed-up | 1.0× | 1.4× | 1.9× | 2.2× | 2.6× | 2.8× |

The speed-up is well below linear because the test laptop's processor has only two full-speed cores (with eight slower efficiency cores) and a 15 W power limit shared by all cores. A first version that waited for each image's slowest encode before starting the next image was replaced by one shared queue of all jobs; on this hardware that changed little, which shows the limit is the processor rather than scheduling.

Profiling showed a larger cost elsewhere: every background measurement also computed the CIELAB colour statistics, about 180 ms per 768 × 512 image in a timing test (converting each changed pixel to Lab and sorting the differences for the 95th percentile), although only size, PSNR and SSIM were used. Measuring only those cut the single-worker time from 80.6 s to 47.6 s and the full benchmark from 195 s to 139 s, with identical results for all 816 measurements. Sorting the colour differences in a typed array also made the colour statistics of the main conversion about three times faster (183 ms to 63 ms).

## 6. Discussion

**AVIF is the most efficient format for photographs.** It wins by both metrics and on almost every image, by 16% (SSIM) to 43% (PSNR) against JPG. The price is encoding time: on average about 7 times that of JPG and 13 times that of WebP at the same effort. For images encoded once and viewed many times, as on websites, that trade is usually worth it.

**The metric changes the answer for WebP.** At equal PSNR WebP saves 26% over JPG; at equal SSIM it costs 4% more. PSNR rewards low average error, while SSIM rewards preserved local structure and texture. A likely explanation is that libwebp's lossy mode smooths fine texture, which keeps the average error low but lowers SSIM, while MozJPEG's default tuning preserves more of the local detail that SSIM measures. A comparison reporting only one metric would reach a confident but one-sided conclusion; reporting both, as the application does, shows where the formats really differ.

**Quality settings are not comparable across formats.** "Quality 80" gives an AVIF file 32% larger than JPG, with PSNR 4.9 dB higher. Comparing formats at the same slider value, as many casual comparisons do, mixes up efficiency with the meaning of the scale. Rate–distortion curves and BD-rate avoid this by comparing size at equal measured quality.

**Lossless compression is far less effective on photographs.** PNG roughly halves the raw size (12.5 bits per pixel against 24), while lossy formats reach visually identical quality (SSIM ≥ 0.99) at about 1.3 bits per pixel (JPG at quality 80, AVIF at quality 70), roughly ten times less.

## 7. Limitations and future work

- SSIM and MS-SSIM are computed on brightness only, so colour distortion is reflected only in PSNR and ΔE. Perceptual metrics such as SSIMULACRA 2 or Butteraugli would give a closer match to human judgement.
- Encoding times come from WebAssembly in a browser with parallel workers; native, multi-threaded encoders are faster, especially for AVIF.
- The benchmark covers photographs. A second set of screenshots, illustrations and text would show where lossless formats, 4:4:4 chroma and SVG become competitive.
- Encoder settings beyond quality, effort and chroma (for example AVIF tuning modes or JPEG quantisation tables) were left at their defaults.

## 8. Conclusion

The project delivers a working converter for five formats together with a measurement laboratory: every conversion is decoded and compared with its source using metrics implemented from first principles, and a reproducible benchmark on a standard image set turns individual measurements into general conclusions. For photographs, AVIF gives the best balance of size and quality, JPG remains a fast and well-tuned baseline, and WebP's advantage over JPG depends on how quality is measured.

## References

1. Z. Wang, A. C. Bovik, H. R. Sheikh, E. P. Simoncelli, "Image quality assessment: from error visibility to structural similarity," *IEEE Transactions on Image Processing*, 13(4), 600–612, 2004.
2. Z. Wang, E. P. Simoncelli, A. C. Bovik, "Multiscale structural similarity for image quality assessment," *Proc. 37th Asilomar Conference on Signals, Systems and Computers*, 2003.
3. G. Bjøntegaard, "Calculation of average PSNR differences between RD-curves," ITU-T SG16 Q.6, document VCEG-M33, 2001.
4. F. N. Fritsch, R. E. Carlson, "Monotone piecewise cubic interpolation," *SIAM Journal on Numerical Analysis*, 17(2), 238–246, 1980.
5. ITU-T Recommendation T.81 (JPEG) and T.871 (JPEG File Interchange Format).
6. Kodak Lossless True Color Image Suite, <https://r0k.us/graphics/kodak/>.
7. jSquash: WebAssembly builds of MozJPEG, OxiPNG, libwebp and libavif, <https://github.com/jamsinclair/jSquash>.
