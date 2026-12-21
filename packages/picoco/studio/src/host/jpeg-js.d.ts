declare module 'jpeg-js' {
  export interface RawImageData<T = Buffer> {
    width: number
    height: number
    data: T
  }

  export function decode(
    jpegData: Buffer | Uint8Array,
    opts?: {
      useTArray?: boolean
      colorTransform?: boolean
      formatAsRGBA?: boolean
      tolerantDecoding?: boolean
      maxMemoryUsageInMB?: number
      maxResolutionInMP?: number
    },
  ): RawImageData<Uint8Array>

  export function encode(
    imgData: RawImageData<Uint8Array | Buffer>,
    quality?: number,
  ): { data: Buffer; width: number; height: number }
}
