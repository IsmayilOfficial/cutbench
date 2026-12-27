/**
 * Pure TypeScript GIF89a + LZW encoder for client-side animated GIF export.
 * Uses a 256-color palette (6x6x6 RGB web cube + 40-step grayscale ramp) for fast
 * O(1) color quantization with zero external dependencies.
 */

function buildPaletteAndLut(): { palette: Uint8Array; rgbToIndex: (r: number, g: number, b: number) => number } {
  const palette = new Uint8Array(256 * 3);
  let idx = 0;

  // 216-color 6x6x6 RGB cube
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx * 3] = Math.round((r / 5) * 255);
        palette[idx * 3 + 1] = Math.round((g / 5) * 255);
        palette[idx * 3 + 2] = Math.round((b / 5) * 255);
        idx++;
      }
    }
  }

  // 40-step grayscale ramp for smooth neutral tones & skin/sky gradients
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i / 39) * 255);
    palette[idx * 3] = v;
    palette[idx * 3 + 1] = v;
    palette[idx * 3 + 2] = v;
    idx++;
  }

  const rgbToIndex = (r: number, g: number, b: number): number => {
    const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    if (maxDiff < 12) {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      return 216 + Math.min(39, Math.max(0, Math.round((luma / 255) * 39)));
    }
    const ri = Math.min(5, Math.max(0, Math.round((r / 255) * 5)));
    const gi = Math.min(5, Math.max(0, Math.round((g / 255) * 5)));
    const bi = Math.min(5, Math.max(0, Math.round((b / 255) * 5)));
    return ri * 36 + gi * 6 + bi;
  };

  return { palette, rgbToIndex };
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const output: number[] = [];

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map<string, number>();

  const resetDict = () => {
    dict = new Map<string, number>();
    for (let i = 0; i < clearCode; i++) {
      dict.set(String.fromCharCode(i), i);
    }
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  let bitBuf = 0;
  let bitCount = 0;
  const streamBytes: number[] = [];

  const emit = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      streamBytes.push(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  resetDict();
  emit(clearCode);

  if (indices.length > 0) {
    let prefix = String.fromCharCode(indices[0]);
    for (let i = 1; i < indices.length; i++) {
      const ch = String.fromCharCode(indices[i]);
      const combined = prefix + ch;
      if (dict.has(combined)) {
        prefix = combined;
      } else {
        emit(dict.get(prefix)!);
        if (nextCode < 4096) {
          dict.set(combined, nextCode++);
          if (nextCode > 1 << codeSize && codeSize < 12) {
            codeSize++;
          }
        } else {
          emit(clearCode);
          resetDict();
        }
        prefix = ch;
      }
    }
    emit(dict.get(prefix)!);
  }

  emit(eoiCode);
  if (bitCount > 0) {
    streamBytes.push(bitBuf & 0xff);
  }

  output.push(minCodeSize);
  for (let i = 0; i < streamBytes.length; i += 255) {
    const chunk = streamBytes.slice(i, i + 255);
    output.push(chunk.length, ...chunk);
  }
  output.push(0); // Block terminator
  return output;
}

export interface GifFrameInput {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * Encodes an array of RGBA ImageData-compatible frames into a looping GIF89a binary buffer.
 */
export function encodeGif89a(
  frames: GifFrameInput[],
  delayCs = 8,
  loop = true
): Uint8Array {
  if (frames.length === 0) {
    throw new Error('Cannot encode GIF with zero frames.');
  }

  const width = Math.max(1, Math.min(4096, Math.round(frames[0].width)));
  const height = Math.max(1, Math.min(4096, Math.round(frames[0].height)));
  const safeDelay = Math.max(2, Math.min(65535, Math.round(delayCs)));
  const { palette, rgbToIndex } = buildPaletteAndLut();
  const bytes: number[] = [];

  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const pushU16 = (v: number) => {
    bytes.push(v & 0xff, (v >> 8) & 0xff);
  };

  // Header + Logical Screen Descriptor (Global Color Table, 8-bit = 256 colors)
  pushStr('GIF89a');
  pushU16(width);
  pushU16(height);
  bytes.push(0xf7, 0x00, 0x00); // GCT flag=1, color res=7, sort=0, size=7 (256 entries)

  for (let i = 0; i < palette.length; i++) {
    bytes.push(palette[i]);
  }

  // Netscape 2.0 Application Extension for infinite looping
  if (loop) {
    bytes.push(0x21, 0xff, 0x0b);
    pushStr('NETSCAPE2.0');
    bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);
  }

  const pixelCount = width * height;
  const indices = new Uint8Array(pixelCount);

  for (const frame of frames) {
    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x00);
    pushU16(safeDelay);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    bytes.push(0x00); // No local color table

    const rgba = frame.data;
    for (let p = 0; p < pixelCount; p++) {
      const off = p * 4;
      indices[p] = rgbToIndex(rgba[off], rgba[off + 1], rgba[off + 2]);
    }

    const lzwBlocks = lzwEncode(indices, 8);
    for (const b of lzwBlocks) {
      bytes.push(b);
    }
  }

  bytes.push(0x3b); // GIF Trailer
  return new Uint8Array(bytes);
}
