export interface BackgroundRemoveOptions {
  tolerance?: number; // 10..110, default 36
  feather?: number; // 0..20, default 10
  trim?: boolean;
}

export interface RgbaImage {
  data: Uint8Array;
  width: number;
  height: number;
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Samples perimeter pixels and clusters up to 4 dominant background colors.
 */
export function sampleBorderColors(
  data: Uint8Array,
  width: number,
  height: number,
): Array<[number, number, number]> {
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));

  const pushPx = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (data[idx + 3] > 20) {
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  };

  for (let x = 0; x < width; x += stepX) {
    pushPx(x, 0);
    pushPx(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    pushPx(0, y);
    pushPx(width - 1, y);
  }

  if (samples.length === 0) return [];

  // Quantize into buckets of 16 to find up to 4 dominant perimeter colors
  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
  for (const [r, g, b] of samples) {
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  return [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map((b) => [
      Math.round(b.r / b.count),
      Math.round(b.g / b.count),
      Math.round(b.b / b.count),
    ]);
}

/**
 * Edge-connected flood-fill background removal with soft alpha feathering.
 * Preserves already-transparent pixels and never deletes isolated interior colors
 * that match the background unless connected to the perimeter.
 */
export function removeBackgroundRGBA(
  src: RgbaImage,
  options: BackgroundRemoveOptions = {},
): RgbaImage {
  const { width, height } = src;
  const out = new Uint8Array(src.data);
  const tolerance = Math.min(120, Math.max(8, options.tolerance ?? 38));
  const feather = Math.min(30, Math.max(0, options.feather ?? 12));

  // Check if image already has significant transparency
  let transparentCount = 0;
  const totalPixels = width * height;
  for (let i = 3; i < out.length; i += 4) {
    if (out[i] < 16) transparentCount++;
  }
  if (transparentCount > totalPixels * 0.08) {
    return options.trim ? trimTransparentRGBA({ data: out, width, height }) : { data: out, width, height };
  }

  const palette = sampleBorderColors(out, width, height);
  if (palette.length === 0) {
    return { data: out, width, height };
  }

  const minPaletteDist = (r: number, g: number, b: number): number => {
    let best = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const d = colorDist(r, g, b, palette[i][0], palette[i][1], palette[i][2]);
      if (d < best) best = d;
    }
    return best;
  };

  // BFS flood-fill starting from all perimeter pixels that match the border palette
  const visited = new Uint8Array(totalPixels);
  const removed = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const p = y * width + x;
    if (visited[p]) return;
    const idx = p * 4;
    if (out[idx + 3] < 16) {
      visited[p] = 1;
      removed[p] = 1;
      queue[tail++] = p;
      return;
    }
    const d = minPaletteDist(out[idx], out[idx + 1], out[idx + 2]);
    if (d <= tolerance + feather) {
      visited[p] = 1;
      removed[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  const maxWalkDist = tolerance + feather;

  while (head < tail) {
    const p = queue[head++];
    const px = p % width;
    const py = (p - px) / width;
    const pIdx = p * 4;
    const pr = out[pIdx];
    const pg = out[pIdx + 1];
    const pb = out[pIdx + 2];

    // Check 4-connected neighbors
    const neighbors: number[] = [];
    if (px > 0) neighbors.push(p - 1);
    if (px < width - 1) neighbors.push(p + 1);
    if (py > 0) neighbors.push(p - width);
    if (py < height - 1) neighbors.push(p + width);

    for (let i = 0; i < neighbors.length; i++) {
      const np = neighbors[i];
      if (visited[np]) continue;
      visited[np] = 1;
      const nIdx = np * 4;
      if (out[nIdx + 3] < 16) {
        removed[np] = 1;
        queue[tail++] = np;
        continue;
      }
      const dPalette = minPaletteDist(out[nIdx], out[nIdx + 1], out[nIdx + 2]);
      const dLocal = colorDist(out[nIdx], out[nIdx + 1], out[nIdx + 2], pr, pg, pb);

      if (dPalette <= maxWalkDist || (dPalette <= maxWalkDist * 1.4 && dLocal <= tolerance * 0.45)) {
        removed[np] = 1;
        queue[tail++] = np;
      }
    }
  }

  // Apply alpha values with soft transition near tolerance boundary
  for (let p = 0; p < totalPixels; p++) {
    if (!removed[p]) continue;
    const idx = p * 4;
    const d = minPaletteDist(out[idx], out[idx + 1], out[idx + 2]);
    if (d <= tolerance) {
      out[idx + 3] = 0;
    } else if (feather > 0 && d < tolerance + feather) {
      const ratio = (d - tolerance) / feather;
      out[idx + 3] = Math.round(out[idx + 3] * ratio);
    } else {
      out[idx + 3] = 0;
    }
  }

  // 1px edge cleanup: soften hard single-pixel jagged boundaries adjacent to removed pixels
  if (feather > 0) {
    const alphaCopy = new Uint8Array(totalPixels);
    for (let p = 0; p < totalPixels; p++) alphaCopy[p] = out[p * 4 + 3];

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
        if (alphaCopy[p] === 0) continue;
        let zeroNeighbors = 0;
        if (alphaCopy[p - 1] === 0) zeroNeighbors++;
        if (alphaCopy[p + 1] === 0) zeroNeighbors++;
        if (alphaCopy[p - width] === 0) zeroNeighbors++;
        if (alphaCopy[p + width] === 0) zeroNeighbors++;
        if (zeroNeighbors >= 3) {
          out[p * 4 + 3] = Math.round(alphaCopy[p] * 0.35);
        } else if (zeroNeighbors >= 2) {
          out[p * 4 + 3] = Math.round(alphaCopy[p] * 0.72);
        }
      }
    }
  }

  const result: RgbaImage = { data: out, width, height };
  return options.trim ? trimTransparentRGBA(result) : result;
}

export function trimTransparentRGBA(src: RgbaImage, pad = 2): RgbaImage {
  const { data, width, height } = src;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return src;
  }

  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);

  const newW = maxX - minX + 1;
  const newH = maxY - minY + 1;
  const out = new Uint8Array(newW * newH * 4);

  for (let y = 0; y < newH; y++) {
    const srcStart = ((minY + y) * width + minX) * 4;
    const dstStart = y * newW * 4;
    out.set(data.subarray(srcStart, srcStart + newW * 4), dstStart);
  }

  return { data: out, width: newW, height: newH };
}

/**
 * Adds a smooth circular morphological dilation outline around non-transparent pixels.
 */
export function addOutlineRGBA(
  src: RgbaImage,
  outlinePx: number,
  color: [number, number, number] = [255, 255, 255],
): RgbaImage {
  const px = Math.round(outlinePx);
  if (px <= 0) return src;

  const newW = src.width + px * 2;
  const newH = src.height + px * 2;
  const out = new Uint8Array(newW * newH * 4);

  // Build circular kernel offsets
  const offsets: Array<[number, number]> = [];
  const rSq = px * px + 0.5;
  for (let dy = -px; dy <= px; dy++) {
    for (let dx = -px; dx <= px; dx++) {
      if (dx * dx + dy * dy <= rSq) {
        offsets.push([dx, dy]);
      }
    }
  }

  // Dilated outline alpha buffer
  const outlineAlpha = new Uint8Array(newW * newH);
  for (let sy = 0; sy < src.height; sy++) {
    for (let sx = 0; sx < src.width; sx++) {
      const a = src.data[(sy * src.width + sx) * 4 + 3];
      if (a < 20) continue;
      const cx = sx + px;
      const cy = sy + px;
      for (let k = 0; k < offsets.length; k++) {
        const nx = cx + offsets[k][0];
        const ny = cy + offsets[k][1];
        const np = ny * newW + nx;
        if (a > outlineAlpha[np]) outlineAlpha[np] = a;
      }
    }
  }

  // Paint outline layer first
  for (let p = 0; p < newW * newH; p++) {
    const a = outlineAlpha[p];
    if (a > 0) {
      const idx = p * 4;
      out[idx] = color[0];
      out[idx + 1] = color[1];
      out[idx + 2] = color[2];
      out[idx + 3] = a;
    }
  }

  // Alpha-composite original padded image on top
  for (let sy = 0; sy < src.height; sy++) {
    for (let sx = 0; sx < src.width; sx++) {
      const sIdx = (sy * src.width + sx) * 4;
      const sa = src.data[sIdx + 3];
      if (sa === 0) continue;

      const dIdx = ((sy + px) * newW + (sx + px)) * 4;
      if (sa === 255) {
        out[dIdx] = src.data[sIdx];
        out[dIdx + 1] = src.data[sIdx + 1];
        out[dIdx + 2] = src.data[sIdx + 2];
        out[dIdx + 3] = 255;
      } else {
        const sAlpha = sa / 255;
        const dAlpha = out[dIdx + 3] / 255;
        const outAlpha = sAlpha + dAlpha * (1 - sAlpha);
        if (outAlpha > 0) {
          out[dIdx] = Math.round(
            (src.data[sIdx] * sAlpha + out[dIdx] * dAlpha * (1 - sAlpha)) / outAlpha,
          );
          out[dIdx + 1] = Math.round(
            (src.data[sIdx + 1] * sAlpha + out[dIdx + 1] * dAlpha * (1 - sAlpha)) / outAlpha,
          );
          out[dIdx + 2] = Math.round(
            (src.data[sIdx + 2] * sAlpha + out[dIdx + 2] * dAlpha * (1 - sAlpha)) / outAlpha,
          );
          out[dIdx + 3] = Math.round(outAlpha * 255);
        }
      }
    }
  }

  return { data: out, width: newW, height: newH };
}
