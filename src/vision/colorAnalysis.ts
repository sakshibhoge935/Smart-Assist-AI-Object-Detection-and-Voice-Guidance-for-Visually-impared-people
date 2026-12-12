const SUPPORTED_COLORS = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'brown',
  'black',
  'white',
  'grey',
] as const;

export type RecognizedColor = (typeof SUPPORTED_COLORS)[number];

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta > 0.0001) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max <= 0.0001 ? 0 : delta / max;
  const v = max;
  return [h, s, v];
}

function classifyPixelColor(h: number, s: number, v: number): RecognizedColor | null {
  if (v < 0.14) return 'black';
  if (v > 0.84 && s < 0.16) return 'white';
  if (s < 0.17) {
    if (v < 0.28) return 'black';
    if (v > 0.78) return 'white';
    return 'grey';
  }

  // Warm dark low-value oranges/reds map to brown
  if (h >= 12 && h <= 45 && v < 0.52 && s >= 0.25) {
    return 'brown';
  }

  if (h < 14 || h >= 342) return 'red';
  if (h >= 14 && h < 40) return v < 0.48 ? 'brown' : 'orange';
  if (h >= 40 && h < 72) return 'yellow';
  if (h >= 72 && h < 168) return 'green';
  if (h >= 168 && h < 268) return 'blue';
  if (h >= 268 && h < 342) return 'red'; // magenta/burgundy closest supported group

  return null;
}

/**
 * Extracts dominant color from the central 50% crop of a detected bounding box.
 * Applies simple gray-world exposure/channel normalization and suppresses uncertain
 * results in poor lighting or noisy multi-colored regions.
 */
export function extractDominantColor(
  ctx: CanvasRenderingContext2D,
  bbox: [number, number, number, number],
  frameWidth: number,
  frameHeight: number,
): RecognizedColor | null {
  const [x, y, w, h] = bbox;
  if (w < 20 || h < 20) return null;

  // Inner 50% crop to minimize background contamination
  const cropX = Math.max(0, Math.floor(x + w * 0.25));
  const cropY = Math.max(0, Math.floor(y + h * 0.25));
  const cropW = Math.min(frameWidth - cropX, Math.max(8, Math.floor(w * 0.5)));
  const cropH = Math.min(frameHeight - cropY, Math.max(8, Math.floor(h * 0.5)));

  if (cropW < 8 || cropH < 8) return null;

  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(cropX, cropY, cropW, cropH);
  } catch {
    return null;
  }

  const data = imageData.data;
  const totalPixels = cropW * cropH;
  const stride = Math.max(1, Math.floor(totalPixels / 250));

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sampleCount = 0;

  for (let i = 0; i < totalPixels; i += stride) {
    const idx = i * 4;
    sumR += data[idx] ?? 0;
    sumG += data[idx + 1] ?? 0;
    sumB += data[idx + 2] ?? 0;
    sampleCount++;
  }

  if (sampleCount < 12) return null;

  const avgR = sumR / sampleCount;
  const avgG = sumG / sampleCount;
  const avgB = sumB / sampleCount;
  const avgLuma = 0.299 * avgR + 0.587 * avgG + 0.114 * avgB;

  // Reject very dark or blown-out overexposed regions where color is unreliable
  if (avgLuma < 24 || avgLuma > 246) {
    return null;
  }

  // Mild gray-world white balance clamp so warm indoor bulbs don't skew every color yellow
  const gray = (avgR + avgG + avgB) / 3;
  const gainR = Math.max(0.85, Math.min(1.18, gray / Math.max(1, avgR)));
  const gainG = Math.max(0.85, Math.min(1.18, gray / Math.max(1, avgG)));
  const gainB = Math.max(0.85, Math.min(1.18, gray / Math.max(1, avgB)));

  const counts: Record<RecognizedColor, number> = {
    red: 0,
    orange: 0,
    yellow: 0,
    green: 0,
    blue: 0,
    brown: 0,
    black: 0,
    white: 0,
    grey: 0,
  };

  let validVotes = 0;
  for (let i = 0; i < totalPixels; i += stride) {
    const idx = i * 4;
    const r = Math.min(255, (data[idx] ?? 0) * gainR);
    const g = Math.min(255, (data[idx + 1] ?? 0) * gainG);
    const b = Math.min(255, (data[idx + 2] ?? 0) * gainB);
    const [hue, sat, val] = rgbToHsv(r, g, b);
    const label = classifyPixelColor(hue, sat, val);
    if (label) {
      counts[label] += 1;
      validVotes++;
    }
  }

  if (validVotes < 10) return null;

  let bestColor: RecognizedColor | null = null;
  let bestCount = 0;
  for (const color of SUPPORTED_COLORS) {
    if (counts[color] > bestCount) {
      bestCount = counts[color];
      bestColor = color;
    }
  }

  // Require >= 42% dominance to avoid noisy/ambiguous reporting
  if (!bestColor || bestCount / validVotes < 0.42) {
    return null;
  }

  return bestColor;
}
