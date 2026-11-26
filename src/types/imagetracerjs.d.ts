declare module 'imagetracerjs' {
  interface TraceOptions {
    ltres?: number
    qtres?: number
    pathomit?: number
    rightangleenhance?: boolean
    colorsampling?: 0 | 1 | 2
    numberofcolors?: number
    mincolorratio?: number
    colorquantcycles?: number
    layering?: 0 | 1
    strokewidth?: number
    linefilter?: boolean
    scale?: number
    roundcoords?: number
    viewbox?: boolean
    desc?: boolean
    blurradius?: number
    blurdelta?: number
  }
  const ImageTracer: {
    imagedataToSVG(imageData: ImageData, options?: TraceOptions): string
  }
  export default ImageTracer
}
