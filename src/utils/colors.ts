// Color gradient utilities ported from reference app.rs

export type RGB = [number, number, number];

function greenYellowRedFromT(t: number): RGB {
  const green: RGB = [0, 180, 0];
  const yellow: RGB = [220, 200, 0];
  const red: RGB = [220, 50, 50];

  if (t <= 0.5) {
    const s = t * 2;
    return [
      green[0] + (yellow[0] - green[0]) * s,
      green[1] + (yellow[1] - green[1]) * s,
      green[2] + (yellow[2] - green[2]) * s,
    ];
  } else {
    const s = (t - 0.5) * 2;
    return [
      yellow[0] + (red[0] - yellow[0]) * s,
      yellow[1] + (red[1] - yellow[1]) * s,
      yellow[2] + (red[2] - yellow[2]) * s,
    ];
  }
}

function greenYellowRedGradient(value: number, greenAt: number, redAt: number): RGB {
  let t: number;
  if (redAt <= greenAt) {
    t = value <= greenAt ? 0 : 1;
  } else if (value <= greenAt) {
    t = 0;
  } else if (value >= redAt) {
    t = 1;
  } else {
    t = (value - greenAt) / (redAt - greenAt);
  }
  return greenYellowRedFromT(t);
}

function ramp(value: number, low: number, high: number): number {
  const v = Math.min(1, Math.max(0, value));
  const lo = Math.min(1, Math.max(0, low));
  const hi = Math.min(1, Math.max(0, high));
  if (hi <= lo) {
    return v <= lo ? 0 : 1;
  }
  if (v <= lo) return 0;
  if (v >= hi) return 1;
  return (v - lo) / (hi - lo);
}

function rampUsize(value: number, low: number, high: number): number {
  if (high <= low) {
    return value <= low ? 0 : 1;
  }
  if (value <= low) return 0;
  if (value >= high) return 1;
  return (value - low) / (high - low);
}

function clampByte(v: number): number {
  return Math.round(Math.min(255, Math.max(0, v)));
}

export function positionColor(
  variantCount: number,
  noMatchFraction: number,
  greenAt: number,
  redAt: number,
  nomatchOk: number,
  nomatchBad: number,
): string {
  if (variantCount === 0) return 'rgb(40,40,40)';

  const [baseR, baseG, baseB] = greenYellowRedGradient(variantCount, greenAt, redAt);
  const darkRed: RGB = [100, 20, 20];
  const nmT = ramp(noMatchFraction, nomatchOk, nomatchBad);

  const r = clampByte(baseR * (1 - nmT) + darkRed[0] * nmT);
  const g = clampByte(baseG * (1 - nmT) + darkRed[1] * nmT);
  const b = clampByte(baseB * (1 - nmT) + darkRed[2] * nmT);
  return `rgb(${r},${g},${b})`;
}

export function differentialPositionColor(
  minMismatches: number | null,
  variantCount: number,
  noMatchFraction: number,
  diffGreenAt: number,
  diffRedAt: number,
  varGreenAt: number,
  varRedAt: number,
  nomatchOk: number,
  nomatchBad: number,
): string {
  const variantDark = rampUsize(variantCount, varGreenAt, varRedAt);
  const nomatchDark = ramp(noMatchFraction, nomatchOk, nomatchBad);
  const darkening = Math.max(variantDark, nomatchDark);

  if (variantCount === 0) return 'rgb(40,40,40)';

  let t: number;
  if (minMismatches === null) {
    t = 0;
  } else {
    if (diffGreenAt <= diffRedAt) {
      t = minMismatches <= diffGreenAt ? 0 : 1;
    } else if (minMismatches >= diffGreenAt) {
      t = 0;
    } else if (minMismatches <= diffRedAt) {
      t = 1;
    } else {
      t = (diffGreenAt - minMismatches) / (diffGreenAt - diffRedAt);
    }
  }

  const [baseR, baseG, baseB] = greenYellowRedFromT(t);
  const darkRed: RGB = [100, 20, 20];
  const r = clampByte(baseR * (1 - darkening) + darkRed[0] * darkening);
  const g = clampByte(baseG * (1 - darkening) + darkRed[1] * darkening);
  const b = clampByte(baseB * (1 - darkening) + darkRed[2] * darkening);
  return `rgb(${r},${g},${b})`;
}

export function baseColor(base: string): string {
  switch (base) {
    case 'A': return '#64c864'; // green
    case 'T': return '#dc5050'; // red
    case 'G': return '#ffc83c'; // yellow/gold
    case 'C': return '#6496ff'; // blue
    default: return '#888888';
  }
}

export function gradientLegendColors(greenAt: number, redAt: number, steps: number): { value: number; color: string }[] {
  const result: { value: number; color: string }[] = [];
  const min = Math.min(greenAt, redAt);
  const max = Math.max(greenAt, redAt);
  const range = max - min || 1;
  for (let i = 0; i <= steps; i++) {
    const value = min + (range * i) / steps;
    const [r, g, b] = greenYellowRedGradient(value, greenAt, redAt);
    result.push({ value: Math.round(value), color: `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})` });
  }
  return result;
}
