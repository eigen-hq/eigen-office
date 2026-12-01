import type {
  Chart,
  ChartAxis,
  ChartLabel,
  ChartLook,
  ChartMarker,
  ChartSeries,
  ChartTextStyle,
  ChartTitle,
} from '@slider/shared';
import type { ReactNode, SVGAttributes } from 'react';
import { fontCss } from '../fonts';
import { scaleOf, shareOf, type Scale } from './chart-scale';

/*
 * A chart drawn by the browser from its own data and styles (`Chart`, read by `readChart`) as one
 * SVG in the chart's own points, stretched over its frame as LibreOffice stretches the object.
 * Where the file laid it out (`chart:coordinate-region`, the legend's and titles' places) it lies
 * there; else it is laid out here – LibreOffice's look: axes and grids in its grey, ticks outside,
 * bars in bands with a gap of their width, lines through the category ticks.
 */

type Rect = { x: number; y: number; w: number; h: number };
type SeriesKind = NonNullable<ChartSeries['kind']>;

/** LibreOffice's default chart font. */
const CHART_FONT = 'Liberation Sans';
/** A tick mark's length (0.15 cm), outside the plot. */
const TICK = 4.25;
/** Room between a tick and its label, and around the chart's parts. */
const PAD = 3;
/** A character's average width in em, to make room for labels before they are laid out. */
const CHAR_EM = 0.55;

export function ChartView({ chart }: { chart: Chart }) {
  const layout = layoutOf(chart);
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${chart.width} ${chart.height}`}
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
    >
      {chart.background && (
        <rect
          x={0}
          y={0}
          width={chart.width}
          height={chart.height}
          {...lookProps(chart.background)}
        />
      )}
      {chart.kind === 'pie' ? (
        <Pie chart={chart} plot={layout.plot} />
      ) : (
        <Cartesian chart={chart} plot={layout.plot} />
      )}
      {layout.titles}
      {chart.legend && layout.legend && <Legend chart={chart} at={layout.legend} />}
    </svg>
  );
}

// ── Layout ─────────────────────────────────────────────────────────────────

type LegendEntry = {
  name: string;
  look: ChartLook;
  kind: SeriesKind | 'pie';
  marker?: ChartMarker;
};
type LegendPlace = { x: number; y: number; horizontal: boolean; entries: LegendEntry[] };

/** Where the plot, titles and legend lie: the file's places, else room made round the plot. */
function layoutOf(chart: Chart): { plot: Rect; legend?: LegendPlace; titles: ReactNode } {
  let top = PAD;
  let bottom = chart.height - PAD;
  let left = PAD;
  let right = chart.width - PAD;
  const titles: ReactNode[] = [];
  for (const [title, key] of [
    [chart.title, 'title'],
    [chart.subtitle, 'subtitle'],
  ] as const) {
    if (!title) continue;
    const lines = title.text.split('\n');
    const height = lines.length * title.style.size * 1.2;
    const at = title.at ?? { x: chart.width / 2, y: top };
    titles.push(
      <Text
        key={key}
        x={title.at ? at.x : at.x}
        y={at.y}
        style={title.style}
        anchor={title.at ? 'start' : 'middle'}
        baseline="hanging"
        lines={lines}
      />,
    );
    if (!title.at) top += height + PAD;
  }
  let legend: LegendPlace | undefined;
  if (chart.legend) {
    const entries = legendEntries(chart);
    const { position, at, style } = chart.legend;
    const horizontal = position.startsWith('top') || position.startsWith('bottom');
    const size = legendSize(entries, style, horizontal);
    if (at) {
      legend = { ...at, horizontal, entries };
    } else if (horizontal) {
      const y = position.startsWith('top') ? top : bottom - size.h;
      legend = { x: (chart.width - size.w) / 2, y, horizontal, entries };
      if (position.startsWith('top')) top += size.h + PAD;
      else bottom -= size.h + PAD;
    } else {
      const x = position === 'start' ? left : right - size.w;
      legend = { x, y: (chart.height - size.h) / 2, horizontal, entries };
      if (position === 'start') left += size.w + PAD;
      else right -= size.w + PAD;
    }
  }
  if (chart.plot) return { plot: chart.plot, legend, titles };
  const area = chart.plotArea ?? { x: left, y: top, w: right - left, h: bottom - top };
  if (chart.kind === 'pie') {
    const side = Math.max(0, Math.min(area.w, area.h) - 2 * PAD);
    return {
      plot: { x: area.x + (area.w - side) / 2, y: area.y + (area.h - side) / 2, w: side, h: side },
      legend,
      titles,
    };
  }
  // Room for the axes' labels and titles round the plot.
  const horizontal = !!chart.horizontal && chart.kind !== 'scatter';
  const valueAxis = horizontal ? chart.x : chart.y;
  const leftAxis = horizontal ? chart.x : chart.y;
  const bottomAxis = horizontal ? chart.y : chart.x;
  const leftLabels = leftAxis?.labels
    ? horizontal
      ? Math.max(0, ...chart.categories.map((name) => name.length))
      : valueLabelChars(chart, valueAxis)
    : 0;
  const inset = {
    left: (leftAxis ? TICK + PAD : 0) + leftLabels * CHAR_EM * (leftAxis?.style.size ?? 10),
    bottom: bottomAxis ? TICK + PAD + (bottomAxis.labels ? bottomAxis.style.size * 1.2 : 0) : 0,
    right: chart.secondaryY?.labels
      ? TICK + PAD + 4 * CHAR_EM * chart.secondaryY.style.size
      : PAD * 2,
  };
  if (leftAxis?.title) inset.left += leftAxis.title.style.size * 1.4;
  if (bottomAxis?.title) inset.bottom += bottomAxis.title.style.size * 1.4;
  return {
    plot: {
      x: area.x + inset.left,
      y: area.y + PAD,
      w: Math.max(1, area.w - inset.left - inset.right),
      h: Math.max(1, area.h - inset.bottom - PAD),
    },
    legend,
    titles,
  };
}

/** The characters of a value axis's longest label, roughly. */
function valueLabelChars(chart: Chart, axis: ChartAxis | undefined): number {
  const { primary } = valueScales(chart);
  const format = valueFormat(chart, primary);
  return Math.max(1, ...primary.ticks.map((tick) => format(tick).length), axis ? 1 : 0);
}

function legendEntries(chart: Chart): LegendEntry[] {
  if (chart.kind === 'pie') {
    const series = chart.series[0] as ChartSeries;
    return chart.categories.slice(0, series.values.length).map((name, i) => ({
      name,
      look: series.points?.[i]?.look ?? series.look,
      kind: 'pie' as const,
    }));
  }
  return chart.series.map((series) => ({
    name: series.name,
    look: series.look,
    kind: kindOf(chart, series),
    ...(series.marker && { marker: series.marker }),
  }));
}

function legendSize(entries: LegendEntry[], style: ChartTextStyle, horizontal: boolean) {
  const widths = entries.map(
    (entry) => symbolWidth(entry, style) + PAD + entry.name.length * CHAR_EM * style.size,
  );
  const line = style.size * 1.4;
  return horizontal
    ? {
        w: widths.reduce((sum, w) => sum + w, 0) + (entries.length - 1) * style.size * 1.5,
        h: line,
      }
    : { w: Math.max(0, ...widths), h: entries.length * line };
}

const symbolWidth = (entry: LegendEntry, style: ChartTextStyle) =>
  entry.kind === 'line' || entry.kind === 'scatter' ? style.size * 2.2 : style.size * 0.7;

// ── Axes, bars, lines, areas, points ───────────────────────────────────────

const kindOf = (chart: Chart, series: ChartSeries): SeriesKind =>
  series.kind ?? (chart.kind === 'pie' ? 'bar' : chart.kind);

/** Each series' points as stacked: their bottom and top in values (or percent of their sum). */
function stacked(chart: Chart): { base: number; top: number; value: number | null }[][] {
  const sums = new Map<string, { positive: number[]; negative: number[]; total: number[] }>();
  return chart.series.map((series) => {
    const kind = kindOf(chart, series);
    const stacks = chart.grouping !== 'standard' && kind !== 'scatter';
    const key = `${kind}:${series.secondary ? 2 : 1}`;
    const group = sums.get(key) ?? { positive: [], negative: [], total: [] };
    sums.set(key, group);
    return series.values.map((value, i) => {
      if (value === null || !stacks) return { base: 0, top: value ?? 0, value };
      const run = value >= 0 ? group.positive : group.negative;
      const base = run[i] ?? 0;
      run[i] = base + value;
      return { base, top: base + value, value };
    });
  });
}

/** The same in percent of each category's sum, for `percent` grouping. */
function inPercent(chart: Chart, stacks: ReturnType<typeof stacked>): ReturnType<typeof stacked> {
  if (chart.grouping !== 'percent') return stacks;
  const totals = new Map<string, number[]>();
  chart.series.forEach((series, s) => {
    const key = `${kindOf(chart, series)}:${series.secondary ? 2 : 1}`;
    const total = totals.get(key) ?? [];
    totals.set(key, total);
    stacks[s]?.forEach((point, i) => (total[i] = (total[i] ?? 0) + Math.abs(point.value ?? 0)));
  });
  return stacks.map((points, s) => {
    const series = chart.series[s] as ChartSeries;
    const total = totals.get(`${kindOf(chart, series)}:${series.secondary ? 2 : 1}`) ?? [];
    return points.map((point, i) => {
      const sum = total[i] || 1;
      return { ...point, base: (point.base / sum) * 100, top: (point.top / sum) * 100 };
    });
  });
}

function valueScales(chart: Chart) {
  const stacks = inPercent(chart, stacked(chart));
  const extent = (secondary: boolean) => {
    let low = Infinity;
    let high = -Infinity;
    chart.series.forEach((series, s) => {
      if (!!series.secondary !== secondary) return;
      for (const point of stacks[s] ?? []) {
        if (point.value === null) continue;
        low = Math.min(low, point.base, point.top);
        high = Math.max(high, point.base, point.top);
      }
    });
    return [low, high] as const;
  };
  const percent = chart.grouping === 'percent';
  const axisOf = (axis: ChartAxis | undefined): ChartAxis | undefined =>
    percent && axis ? { ...axis, max: axis.max ?? 100, step: axis.step ?? 20 } : axis;
  const [low, high] = extent(false);
  const primary = scaleOf(low, high, axisOf(chart.y));
  const secondary = chart.series.some((series) => series.secondary)
    ? scaleOf(...extent(true), axisOf(chart.secondaryY))
    : primary;
  return { stacks, primary, secondary };
}

/** How a value axis writes its numbers: in the chart's language, percent for `percent`. */
function valueFormat(chart: Chart, scale: Scale): (value: number) => string {
  const format = numberFormat(chart.locale, scale.decimals, scale.decimals);
  return chart.grouping === 'percent' ? (value) => `${format(value)}%` : format;
}

function numberFormat(locale: string | undefined, min: number, max: number) {
  let formatter: Intl.NumberFormat;
  try {
    formatter = new Intl.NumberFormat(locale ?? 'en-US', {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
      useGrouping: false,
    });
  } catch {
    formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: max, useGrouping: false });
  }
  return (value: number) => formatter.format(value);
}

function Cartesian({ chart, plot }: { chart: Chart; plot: Rect }) {
  const scatter = chart.kind === 'scatter';
  const horizontal = !!chart.horizontal && !scatter;
  const { stacks, primary, secondary } = valueScales(chart);
  const count = Math.max(1, chart.categories.length);
  const barSeries = chart.series.filter((series) => kindOf(chart, series) === 'bar');
  // Categories in bands where bars stand, else on the ticks.
  const shifted = barSeries.length > 0;
  const xValues = chart.series
    .flatMap((series) => series.values.map((_, i) => series.x?.[i] ?? i + 1))
    .filter((value): value is number => value !== null);
  const xScale = scatter ? scaleOf(Math.min(...xValues), Math.max(...xValues), chart.x) : undefined;
  const reverseCategories = !!chart.x?.reverse;

  /** Along the category (or scatter x) axis, 0…1. */
  const categoryShare = (i: number) => {
    const share = shifted ? (i + 0.5) / count : count > 1 ? i / (count - 1) : 0.5;
    return reverseCategories ? 1 - share : share;
  };
  const valueShare = (scale: Scale, value: number, axis: ChartAxis | undefined) => {
    const share = shareOf(scale, value);
    return axis?.reverse ? 1 - share : share;
  };
  /** A point on the plot from its share along the category axis and the value axis. */
  const at = (along: number, up: number) =>
    horizontal
      ? { x: plot.x + plot.w * up, y: plot.y + plot.h * (1 - along) }
      : { x: plot.x + plot.w * along, y: plot.y + plot.h * (1 - up) };

  const scaleFor = (series: ChartSeries) => (series.secondary ? secondary : primary);
  const axisFor = (series: ChartSeries) => (series.secondary ? chart.secondaryY : chart.y);
  const pointShare = (series: ChartSeries, i: number) =>
    scatter && xScale ? valueShare(xScale, series.x?.[i] ?? i + 1, chart.x) : categoryShare(i);

  const layers: ReactNode[] = [];
  // The wall, then grids under everything.
  if (chart.wall)
    layers.push(
      <rect
        key="wall"
        x={plot.x}
        y={plot.y}
        width={plot.w}
        height={plot.h}
        {...lookProps(chart.wall)}
      />,
    );
  const valueAxis = chart.y;
  const valueTicks = primary.ticks.map((tick) => valueShare(primary, tick, valueAxis));
  const categoryTicks =
    scatter && xScale
      ? xScale.ticks.map((tick) => valueShare(xScale, tick, chart.x))
      : shifted
        ? Array.from({ length: count + 1 }, (_, k) =>
            reverseCategories ? 1 - k / count : k / count,
          )
        : Array.from({ length: count }, (_, i) => categoryShare(i));
  const gridLines = (shares: number[], along: boolean, line: ChartAxis['grid'], key: string) =>
    line &&
    shares.map((share, i) => {
      const [a, b] = along ? [at(share, 0), at(share, 1)] : [at(0, share), at(1, share)];
      return <Line key={`${key}${i}`} from={a} to={b} line={line} />;
    });
  if (valueAxis?.minorGrid)
    layers.push(
      gridLines(
        primary.minor.map((tick) => valueShare(primary, tick, valueAxis)),
        false,
        valueAxis.minorGrid,
        'vm',
      ),
    );
  layers.push(gridLines(valueTicks, false, valueAxis?.grid, 'vg'));
  layers.push(gridLines(categoryTicks, true, chart.x?.grid, 'cg'));

  // Areas, then bars, then lines and points over them.
  const zero = (series: ChartSeries) => {
    const scale = scaleFor(series);
    return valueShare(scale, Math.min(Math.max(0, scale.min), scale.max), axisFor(series));
  };
  chart.series.forEach((series, s) => {
    if (kindOf(chart, series) !== 'area') return;
    const points = stacks[s] ?? [];
    const scale = scaleFor(series);
    const axis = axisFor(series);
    const tops = points.map((point, i) =>
      at(pointShare(series, i), valueShare(scale, point.top, axis)),
    );
    const bases = points
      .map((point, i) =>
        at(
          pointShare(series, i),
          point.base === 0 ? zero(series) : valueShare(scale, point.base, axis),
        ),
      )
      .reverse();
    const d = `${pathThrough(tops, !!chart.smooth)} L ${bases.map(xy).join(' L ')} Z`;
    layers.push(<path key={`a${s}`} d={d} {...lookProps(series.look)} />);
  });

  const band = 1 / count;
  const gap = chart.gap ?? 1;
  const overlap = chart.overlap ?? 0;
  const groupWidth = band / (1 + gap);
  const sideBySide = chart.grouping === 'standard' ? barSeries.length : 1;
  const barWidth = groupWidth / Math.max(1, sideBySide - (sideBySide - 1) * overlap);
  barSeries.forEach((series, b) => {
    const s = chart.series.indexOf(series);
    const scale = scaleFor(series);
    const axis = axisFor(series);
    const slot = chart.grouping === 'standard' ? b : 0;
    (stacks[s] ?? []).forEach((point, i) => {
      if (point.value === null) return;
      const start = categoryShare(i) - groupWidth / 2 + slot * barWidth * (1 - overlap);
      const low = point.base === 0 ? zero(series) : valueShare(scale, point.base, axis);
      const high = valueShare(scale, point.top, axis);
      const a = at(start, Math.min(low, high));
      const c = at(start + barWidth, Math.max(low, high));
      const look = series.points?.[i]?.look ?? series.look;
      layers.push(
        <rect
          key={`b${s}:${i}`}
          x={Math.min(a.x, c.x)}
          y={Math.min(a.y, c.y)}
          width={Math.abs(c.x - a.x)}
          height={Math.abs(c.y - a.y)}
          {...lookProps(look)}
        />,
      );
    });
  });

  // The axes' lines and ticks over the bars.
  const axisLines: ReactNode[] = [];
  const crossing = valueShare(primary, Math.min(Math.max(0, primary.min), primary.max), valueAxis);
  const tick = (
    share: number,
    along: boolean,
    side: -1 | 1,
    line: NonNullable<ChartAxis['line']>,
    key: string,
  ) => {
    const base = along ? at(share, crossing) : at(categoryStart(), share);
    const offset = TICK * side;
    const end =
      horizontal === along ? { x: base.x + offset, y: base.y } : { x: base.x, y: base.y - offset };
    return <Line key={key} from={base} to={end} line={line} />;
  };
  const categoryStart = () => (reverseCategories ? 1 : 0);
  if (chart.x?.line) {
    const line = chart.x.line;
    axisLines.push(<Line key="xl" from={at(0, crossing)} to={at(1, crossing)} line={line} />);
    categoryTicks.forEach((share, i) => axisLines.push(tick(share, true, -1, line, `xt${i}`)));
  }
  if (valueAxis?.line) {
    const line = valueAxis.line;
    axisLines.push(
      <Line key="yl" from={at(categoryStart(), 0)} to={at(categoryStart(), 1)} line={line} />,
    );
    valueTicks.forEach((share, i) => axisLines.push(tick(share, false, -1, line, `yt${i}`)));
  }
  if (chart.secondaryY?.line) {
    axisLines.push(<Line key="sl" from={at(1, 0)} to={at(1, 1)} line={chart.secondaryY.line} />);
  }

  const lines: ReactNode[] = [];
  const labels: ReactNode[] = [];
  chart.series.forEach((series, s) => {
    const kind = kindOf(chart, series);
    const points = stacks[s] ?? [];
    const scale = scaleFor(series);
    const axis = axisFor(series);
    const placed = points.map((point, i) =>
      point.value === null ? null : at(pointShare(series, i), valueShare(scale, point.top, axis)),
    );
    if ((kind === 'line' || kind === 'scatter') && series.look.stroke) {
      for (const run of runsOf(placed)) {
        if (run.length < 2) continue;
        lines.push(
          <path
            key={`l${s}:${lines.length}`}
            d={pathThrough(run, !!chart.smooth)}
            fill="none"
            stroke={series.look.stroke}
            strokeWidth={series.look.strokeWidth}
            strokeOpacity={series.look.strokeOpacity}
            strokeLinejoin="round"
            strokeLinecap="round"
          />,
        );
      }
    }
    if ((kind === 'line' || kind === 'scatter') && series.marker) {
      placed.forEach((point, i) => {
        if (!point) return;
        const look = series.points?.[i]?.look ?? series.look;
        lines.push(
          <Marker
            key={`m${s}:${i}`}
            at={point}
            marker={series.marker!}
            color={look.fill ?? look.stroke ?? '#000000'}
          />,
        );
      });
    }
    // Data labels: above a point or a bar's end, the value as the file writes it.
    points.forEach((point, i) => {
      const label = series.points?.[i]?.label ?? series.label;
      if (!label || point.value === null || !series.labelStyle) return;
      const text = labelText(chart, label, point.value, sumOf(series), chart.categories[i] ?? '');
      if (!text) return;
      const bar = kind === 'bar';
      const share = bar
        ? categoryShare(i) -
          groupWidth / 2 +
          (chart.grouping === 'standard' ? barSeries.indexOf(series) : 0) *
            barWidth *
            (1 - overlap) +
          barWidth / 2
        : pointShare(series, i);
      const end = at(share, valueShare(scale, point.top, axis));
      const outward = point.top >= point.base ? 1 : -1;
      labels.push(
        horizontal ? (
          <Text
            key={`d${s}:${i}`}
            x={end.x + PAD * outward}
            y={end.y}
            style={series.labelStyle}
            anchor={outward > 0 ? 'start' : 'end'}
            baseline="central"
            lines={[text]}
          />
        ) : (
          <Text
            key={`d${s}:${i}`}
            x={end.x}
            y={end.y - PAD * outward}
            style={series.labelStyle}
            anchor="middle"
            baseline={outward > 0 ? 'auto' : 'hanging'}
            lines={[text]}
          />
        ),
      );
    });
  });

  // Tick labels outside the plot.
  const tickLabels: ReactNode[] = [];
  if (chart.x?.labels) {
    const style = chart.x.style;
    const names =
      scatter && xScale
        ? xScale.ticks.map((value) => ({
            text: numberFormat(chart.locale, xScale.decimals, xScale.decimals)(value),
            share: valueShare(xScale, value, chart.x),
          }))
        : chart.categories.map((text, i) => ({ text, share: categoryShare(i) }));
    // Every n-th one where they would overlap (LibreOffice staggers or leaves some out).
    const room = horizontal ? plot.h : plot.w;
    const widest = Math.max(1, ...names.map((name) => name.text.length)) * CHAR_EM * style.size;
    const every = horizontal
      ? Math.max(1, Math.ceil((names.length * style.size * 1.2) / room))
      : Math.max(1, Math.ceil((names.length * widest) / room));
    names.forEach((name, i) => {
      if (i % every) return;
      const point = at(name.share, 0);
      tickLabels.push(
        horizontal ? (
          <Text
            key={`xn${i}`}
            x={plot.x - TICK - PAD}
            y={point.y}
            style={style}
            anchor="end"
            baseline="central"
            lines={[name.text]}
          />
        ) : (
          <Text
            key={`xn${i}`}
            x={point.x}
            y={plot.y + plot.h + TICK + PAD}
            style={style}
            anchor="middle"
            baseline="hanging"
            lines={[name.text]}
          />
        ),
      );
    });
  }
  const valueLabels = (
    axis: ChartAxis | undefined,
    scale: Scale,
    side: 'near' | 'far',
    key: string,
  ) => {
    if (!axis?.labels) return;
    const format = valueFormat(chart, scale);
    scale.ticks.forEach((value, i) => {
      const point = at(
        side === 'near' ? categoryStart() : 1 - categoryStart(),
        valueShare(scale, value, axis),
      );
      tickLabels.push(
        horizontal ? (
          <Text
            key={`${key}${i}`}
            x={point.x}
            y={side === 'near' ? plot.y + plot.h + TICK + PAD : plot.y - TICK - PAD}
            style={axis.style}
            anchor="middle"
            baseline={side === 'near' ? 'hanging' : 'auto'}
            lines={[format(value)]}
          />
        ) : (
          <Text
            key={`${key}${i}`}
            x={side === 'near' ? plot.x - TICK - PAD : plot.x + plot.w + TICK + PAD}
            y={point.y}
            style={axis.style}
            anchor={side === 'near' ? 'end' : 'start'}
            baseline="central"
            lines={[format(value)]}
          />
        ),
      );
    });
  };
  valueLabels(chart.y, primary, 'near', 'yn');
  if (chart.secondaryY) valueLabels(chart.secondaryY, secondary, 'far', 'sn');
  const axisTitles = [
    axisTitle(chart.x?.title, horizontal ? 'left' : 'bottom', plot, 'xt'),
    axisTitle(chart.y?.title, horizontal ? 'bottom' : 'left', plot, 'yt'),
    axisTitle(chart.secondaryY?.title, 'right', plot, 'st'),
  ];

  return (
    <g>
      {layers}
      {axisLines}
      {lines}
      {labels}
      {tickLabels}
      {axisTitles}
    </g>
  );
}

/** An axis title where the file put it, else centred beside the plot (turned on the left). */
function axisTitle(
  title: ChartTitle | undefined,
  side: 'left' | 'bottom' | 'right',
  plot: Rect,
  key: string,
) {
  if (!title) return null;
  if (title.at)
    return (
      <Text
        key={key}
        x={title.at.x}
        y={title.at.y}
        style={title.style}
        anchor="start"
        baseline="hanging"
        lines={title.text.split('\n')}
        turned={side !== 'bottom'}
      />
    );
  const size = title.style.size;
  if (side === 'bottom')
    return (
      <Text
        key={key}
        x={plot.x + plot.w / 2}
        y={plot.y + plot.h + TICK + PAD + size * 1.4}
        style={title.style}
        anchor="middle"
        baseline="hanging"
        lines={[title.text]}
      />
    );
  const x = side === 'left' ? Math.max(size, plot.x - size * 4) : plot.x + plot.w + size * 4;
  return (
    <Text
      key={key}
      x={x}
      y={plot.y + plot.h / 2}
      style={title.style}
      anchor="middle"
      baseline="central"
      lines={[title.text]}
      turned
    />
  );
}

const sumOf = (series: ChartSeries) =>
  series.values.reduce<number>((sum, value) => sum + Math.abs(value ?? 0), 0);

/** A data label's text: the category, the value, its percent of the series – as asked. */
function labelText(
  chart: Chart,
  label: ChartLabel,
  value: number,
  sum: number,
  category: string,
): string {
  const parts: string[] = [];
  if (label.category && category) parts.push(category);
  if (label.value) parts.push(numberFormat(chart.locale, 0, 4)(value));
  if (label.percent)
    parts.push(`${numberFormat(chart.locale, 0, 1)(sum ? (Math.abs(value) / sum) * 100 : 0)}%`);
  return parts.join(' ');
}

/** Runs of points without a gap (an empty cell breaks a line, as LibreOffice leaves it). */
function runsOf(points: ({ x: number; y: number } | null)[]): { x: number; y: number }[][] {
  const runs: { x: number; y: number }[][] = [[]];
  for (const point of points) {
    if (point) runs.at(-1)!.push(point);
    else if (runs.at(-1)!.length > 0) runs.push([]);
  }
  return runs;
}

const xy = (point: { x: number; y: number }) => `${round(point.x)} ${round(point.y)}`;

/** A path through points: straight, or a curve through each (Catmull-Rom as cubic Béziers). */
function pathThrough(points: { x: number; y: number }[], smooth: boolean): string {
  if (points.length === 0) return '';
  const [first] = points as [{ x: number; y: number }];
  if (!smooth || points.length < 3) return `M ${points.map(xy).join(' L ')}`;
  let d = `M ${xy(first)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${xy(c1)} ${xy(c2)} ${xy(p2)}`;
  }
  return d;
}

// ── Pie ────────────────────────────────────────────────────────────────────

/** A pie or ring of the first series: from the top on, against the clock (`chart:angle-offset` 90°). */
function Pie({ chart, plot }: { chart: Chart; plot: Rect }) {
  const series = chart.series[0] as ChartSeries;
  const values = series.values.map((value) => Math.abs(value ?? 0));
  const sum = values.reduce((total, value) => total + value, 0);
  if (!(sum > 0)) return null;
  const r = Math.min(plot.w, plot.h) / 2;
  const cx = plot.x + plot.w / 2;
  const cy = plot.y + plot.h / 2;
  const inner = r * (chart.hole ?? 0);
  const point = (angle: number, radius: number) => ({
    x: cx + radius * Math.cos((angle * Math.PI) / 180),
    y: cy - radius * Math.sin((angle * Math.PI) / 180),
  });
  let start = 90;
  const slices: ReactNode[] = [];
  const labels: ReactNode[] = [];
  values.forEach((value, i) => {
    if (value <= 0) return;
    const sweep = (value / sum) * 360;
    const end = start + sweep;
    const look = series.points?.[i]?.look ?? series.look;
    const large = sweep > 180 ? 1 : 0;
    const d =
      sweep >= 359.999
        ? ringPath(cx, cy, r, inner)
        : [
            `M ${xy(point(start, r))}`,
            `A ${round(r)} ${round(r)} 0 ${large} 0 ${xy(point(end, r))}`,
            inner > 0
              ? `L ${xy(point(end, inner))} A ${round(inner)} ${round(inner)} 0 ${large} 1 ${xy(point(start, inner))}`
              : `L ${xy({ x: cx, y: cy })}`,
            'Z',
          ].join(' ');
    slices.push(<path key={i} d={d} {...lookProps(look)} fillRule="evenodd" />);
    const label = series.points?.[i]?.label ?? series.label;
    if (label && series.labelStyle) {
      const text = labelText(chart, label, series.values[i] ?? 0, sum, chart.categories[i] ?? '');
      const at = point(start + sweep / 2, inner > 0 ? (r + inner) / 2 : r * 0.65);
      if (text)
        labels.push(
          <Text
            key={`l${i}`}
            x={at.x}
            y={at.y}
            style={series.labelStyle}
            anchor="middle"
            baseline="central"
            lines={[text]}
          />,
        );
    }
    start = end;
  });
  return (
    <g>
      {slices}
      {labels}
    </g>
  );
}

function ringPath(cx: number, cy: number, r: number, inner: number): string {
  const circle = (radius: number) =>
    `M ${round(cx - radius)} ${round(cy)} a ${round(radius)} ${round(radius)} 0 1 0 ${round(2 * radius)} 0 a ${round(radius)} ${round(radius)} 0 1 0 ${round(-2 * radius)} 0 Z`;
  return inner > 0 ? `${circle(r)} ${circle(inner)}` : circle(r);
}

// ── Legend ─────────────────────────────────────────────────────────────────

function Legend({ chart, at }: { chart: Chart; at: LegendPlace }) {
  const legend = chart.legend!;
  const { style } = legend;
  const line = style.size * 1.4;
  const size = legendSize(at.entries, style, at.horizontal);
  let x = at.x;
  let y = at.y;
  const items = at.entries.map((entry, i) => {
    const width = symbolWidth(entry, style);
    const middle = y + line / 2;
    const symbol =
      entry.kind === 'line' || entry.kind === 'scatter' ? (
        <g>
          {entry.look.stroke && (
            <line
              x1={x}
              y1={middle}
              x2={x + width}
              y2={middle}
              stroke={entry.look.stroke}
              strokeWidth={Math.min(Math.max(entry.look.strokeWidth, 0.75), 3)}
            />
          )}
          {entry.marker && (
            <Marker
              at={{ x: x + width / 2, y: middle }}
              marker={{ ...entry.marker, size: Math.min(entry.marker.size, style.size * 0.8) }}
              color={entry.look.fill ?? entry.look.stroke ?? '#000000'}
            />
          )}
        </g>
      ) : (
        <rect
          x={x}
          y={middle - width / 2}
          width={width}
          height={width}
          {...lookProps({ ...entry.look, fill: entry.look.fill ?? entry.look.stroke })}
        />
      );
    const item = (
      <g key={i}>
        {symbol}
        <Text
          x={x + width + PAD}
          y={middle}
          style={style}
          anchor="start"
          baseline="central"
          lines={[entry.name]}
        />
      </g>
    );
    if (at.horizontal)
      x += width + PAD + entry.name.length * CHAR_EM * style.size + style.size * 1.5;
    else y += line;
    return item;
  });
  return (
    <g>
      {legend.look && (
        <rect
          x={at.x - PAD}
          y={at.y - PAD / 2}
          width={size.w + 2 * PAD}
          height={size.h + PAD}
          {...lookProps(legend.look)}
        />
      )}
      {items}
    </g>
  );
}

// ── Pieces ─────────────────────────────────────────────────────────────────

function Text({
  x,
  y,
  style,
  anchor,
  baseline,
  lines,
  turned = false,
}: {
  x: number;
  y: number;
  style: ChartTextStyle;
  anchor: 'start' | 'middle' | 'end';
  baseline: 'auto' | 'hanging' | 'central';
  lines: string[];
  turned?: boolean;
}) {
  return (
    <text
      x={round(x)}
      y={round(y)}
      fontSize={style.size}
      fill={style.color}
      fontFamily={fontCss(style.family ?? CHART_FONT)}
      fontWeight={style.bold ? 700 : 400}
      fontStyle={style.italic ? 'italic' : 'normal'}
      textAnchor={anchor}
      dominantBaseline={baseline}
      transform={turned ? `rotate(-90 ${round(x)} ${round(y)})` : undefined}
    >
      {lines.length === 1
        ? lines[0]
        : lines.map((text, i) => (
            <tspan key={i} x={round(x)} dy={i === 0 ? 0 : style.size * 1.2}>
              {text}
            </tspan>
          ))}
    </text>
  );
}

function Line({
  from,
  to,
  line,
}: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  line: NonNullable<ChartAxis['line']> & { opacity?: number };
}) {
  return (
    <line
      x1={round(from.x)}
      y1={round(from.y)}
      x2={round(to.x)}
      y2={round(to.y)}
      stroke={line.color}
      strokeOpacity={line.opacity}
      {...strokeWidth(line.width)}
    />
  );
}

function Marker({
  at,
  marker,
  color,
}: {
  at: { x: number; y: number };
  marker: ChartMarker;
  color: string;
}) {
  const h = marker.size / 2;
  const { x, y } = at;
  const shape: Record<ChartMarker['shape'], string> = {
    square: `M ${x - h} ${y - h} h ${2 * h} v ${2 * h} h ${-2 * h} Z`,
    diamond: `M ${x} ${y - h} L ${x + h} ${y} L ${x} ${y + h} L ${x - h} ${y} Z`,
    'triangle-up': `M ${x} ${y - h} L ${x + h} ${y + h} L ${x - h} ${y + h} Z`,
    'triangle-down': `M ${x - h} ${y - h} L ${x + h} ${y - h} L ${x} ${y + h} Z`,
    circle: `M ${x - h} ${y} a ${h} ${h} 0 1 0 ${2 * h} 0 a ${h} ${h} 0 1 0 ${-2 * h} 0 Z`,
    star: starPath(x, y, h),
    x: `M ${x - h} ${y - h} L ${x + h} ${y + h} M ${x + h} ${y - h} L ${x - h} ${y + h}`,
  };
  return marker.shape === 'x' ? (
    <path d={shape.x} stroke={color} strokeWidth={h / 2} fill="none" />
  ) : (
    <path d={shape[marker.shape]} fill={color} />
  );
}

function starPath(x: number, y: number, r: number): string {
  const points = Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 ? r * 0.45 : r;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    return `${round(x + radius * Math.cos(angle))} ${round(y + radius * Math.sin(angle))}`;
  });
  return `M ${points.join(' L ')} Z`;
}

/** An area's fill and line as SVG presentation attributes. */
function lookProps(look: ChartLook): SVGAttributes<SVGElement> {
  return {
    fill: look.fill ?? 'none',
    ...(look.fillOpacity !== undefined && { fillOpacity: look.fillOpacity }),
    stroke: look.stroke ?? 'none',
    ...(look.stroke && strokeWidth(look.strokeWidth)),
    ...(look.strokeOpacity !== undefined && { strokeOpacity: look.strokeOpacity }),
  };
}

/** A line's width in points; a hairline (0) one device pixel, however the chart is stretched. */
const strokeWidth = (width: number): SVGAttributes<SVGElement> =>
  width > 0 ? { strokeWidth: width } : { strokeWidth: 1, vectorEffect: 'non-scaling-stroke' };

const round = (value: number) => Math.round(value * 100) / 100;
