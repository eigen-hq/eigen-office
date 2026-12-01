import type { ChartAxis } from '@slider/shared';

/*
 * A value axis's scale as LibreOffice works it out where the file sets none (`ScaleAutomatism`):
 * zero included, a step of 1, 2 or 5 × 10ⁿ giving at most ten intervals, and the top a whole
 * step above the largest value when that lies on a step (40 → 0…45 by 5, 50 → 0…60 by 10).
 */

export type Scale = {
  min: number;
  max: number;
  /** The values ticked and labelled, bottom first. */
  ticks: number[];
  /** Minor ticks between them (for a minor grid). */
  minor: number[];
  logarithmic: boolean;
  /** Decimals a tick label needs. */
  decimals: number;
};

const MAX_INTERVALS = 10;
const NICE = [1, 2, 5];

/** The scale over values from `low` to `high`, the axis's own bounds and step where it sets them. */
export function scaleOf(low: number, high: number, axis: ChartAxis | undefined): Scale {
  if (axis?.logarithmic) return logScale(low, high, axis);
  let lo = Math.min(0, Number.isFinite(low) ? low : 0);
  let hi = Math.max(0, Number.isFinite(high) ? high : 1);
  if (axis?.min !== undefined) lo = axis.min;
  if (axis?.max !== undefined) hi = axis.max;
  if (hi <= lo) hi = lo + 1;
  const step = axis?.step ?? niceStep(lo, hi, axis);
  const min = axis?.min ?? (lo < 0 ? stepBelow(lo, step) : lo);
  const max = axis?.max ?? stepAbove(hi, step);
  const ticks: number[] = [];
  // At most a thousand ticks, whatever step the file gives.
  for (let i = 0, value = min; value <= max + step * 1e-9 && i < 1000; i++, value = min + i * step)
    ticks.push(roundTo(value, step));
  const divisor = axis?.minorDivisor ?? 2;
  const minor: number[] = [];
  if (axis?.minorGrid && divisor > 1)
    for (const tick of ticks.slice(0, -1))
      for (let j = 1; j < divisor; j++) minor.push(tick + (step * j) / divisor);
  return { min, max, ticks, minor, logarithmic: false, decimals: decimalsOf(step) };
}

/** The smallest of 1, 2, 5 × 10ⁿ that spans `lo`…`hi` in at most ten intervals. */
function niceStep(lo: number, hi: number, axis: ChartAxis | undefined): number {
  const span = hi - lo;
  let power = 10 ** Math.floor(Math.log10(span / MAX_INTERVALS));
  for (let round = 0; round < 40; round++, power *= 10) {
    for (const nice of NICE) {
      const step = nice * power;
      const min = axis?.min ?? (lo < 0 ? stepBelow(lo, step) : lo);
      const max = axis?.max ?? stepAbove(hi, step);
      if ((max - min) / step <= MAX_INTERVALS + 1e-9) return step;
    }
  }
  return span;
}

/** The first step strictly above `value` (a value on a step gets one more). */
const stepAbove = (value: number, step: number) =>
  roundTo((Math.floor(value / step + 1e-9) + 1) * step, step);

/** The first step strictly below a negative `value`. */
const stepBelow = (value: number, step: number) =>
  roundTo((Math.ceil(value / step - 1e-9) - 1) * step, step);

function logScale(low: number, high: number, axis: ChartAxis): Scale {
  const positive = (value: number) => (Number.isFinite(value) && value > 0 ? value : 1);
  const min = axis.min && axis.min > 0 ? axis.min : 10 ** Math.floor(Math.log10(positive(low)));
  const top = axis.max && axis.max > min ? axis.max : positive(high);
  const max = Math.max(min * 10, 10 ** Math.ceil(Math.log10(top) + 1e-9));
  const ticks: number[] = [];
  for (let value = min; value <= max * (1 + 1e-9) && ticks.length < 60; value *= 10)
    ticks.push(value);
  const decimals = Math.max(0, -Math.floor(Math.log10(min)));
  return { min, max, ticks, minor: [], logarithmic: true, decimals: Math.min(decimals, 10) };
}

/** Where `value` lies on the scale, 0 at its min and 1 at its max. */
export function shareOf(scale: Scale, value: number): number {
  if (scale.logarithmic) {
    const at = Math.log10(Math.max(value, scale.min / 1e6));
    return (at - Math.log10(scale.min)) / (Math.log10(scale.max) - Math.log10(scale.min));
  }
  return (value - scale.min) / (scale.max - scale.min);
}

const decimalsOf = (step: number) =>
  Math.min(10, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));

const roundTo = (value: number, step: number) => {
  const factor = 10 ** (decimalsOf(step) + 2);
  return Math.round(value * factor) / factor;
};
