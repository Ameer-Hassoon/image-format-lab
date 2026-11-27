import type { FormatId } from './formats'
import type { ColorStats, ErrorStats, Histogram, Pixels, Rgb } from './metrics'

export type Effort = 'fast' | 'balanced' | 'max'
export type SvgDetail = 'low' | 'medium' | 'high'
/** Chroma subsampling: colour stored at half resolution (4:2:0) or full resolution (4:4:4). */
export type Chroma = '420' | '444'

/** Everything the user can change before converting. */
export interface ConvertSettings {
  format: FormatId
  /** 1-100, used by JPG, WebP and AVIF in lossy mode. */
  quality: number
  /** WebP and AVIF only. PNG is always lossless, JPG never is. */
  lossless: boolean
  effort: Effort
  /** JPG and AVIF. WebP's lossy mode is always 4:2:0. */
  chroma: Chroma
  width: number
  height: number
  keepAspect: boolean
  grayscale: boolean
  /** Hex colour used where transparency has to be removed (JPG) and for measuring. */
  background: string
  svgColors: number
  svgDetail: SvgDetail
}

/** The subset of settings the encoder needs. */
export interface EncodeParams {
  format: FormatId
  quality: number
  lossless: boolean
  effort: Effort
  chroma: Chroma
  background: Rgb
  svgColors: number
  svgDetail: SvgDetail
}

export interface EncodeResult {
  bytes: ArrayBuffer
  ms: number
  /** Set when the image was traced at a smaller size (SVG only). */
  tracedAt?: { width: number; height: number }
}

/** The cheap subset of the analysis, used when only size and quality matter. */
export interface ScoreResult {
  psnr: number
  mse: number
  ssim: number
  ms: number
}

export interface PixelInfo {
  uniqueColors: number
  hasAlpha: boolean
}

export interface AnalysisResult {
  error: ErrorStats
  ssim: number
  ssimDownsample: number
  /** Multi-scale SSIM, computed for the main conversion only. */
  msSsim?: number
  color: ColorStats
  histRef: Histogram
  histOut: Histogram
  refInfo: PixelInfo
  outInfo: PixelInfo
  diffMap?: Pixels
  ssimMap?: Pixels
  ms: number
}
