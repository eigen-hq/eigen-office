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
import { paragraphText } from '../text';
import { lengthToCm } from '../units';
import { attr, childrenOf, firstChild, tagOf, type XmlNode, type XmlPart } from '../xml';
import {
  ChartStyles,
  colorOf,
  lookOf,
  points,
  round,
  share,
  type ChartProps,
} from './chart-styles';
import { cellsOf, readChartTable, type ChartCell } from './chart-table';

/*
 * A chart object (`chart:chart` in `Object 1/content.xml`) read into what the browser draws
 * (`Chart`, `ChartView`): its kind, its series with the values of its own table, axes, titles,
 * legend and every look its styles give – LibreOffice's defaults where they give none.
 */

/** LibreOffice's default series colours, in order. */
export const CHART_PALETTE = [
  '#004586',
  '#ff420e',
  '#ffd320',
  '#579d1c',
  '#7e0021',
  '#83caff',
  '#314004',
  '#aecf00',
  '#4b1f6f',
  '#ff950e',
  '#c5000b',
  '#0084d1',
] as const;

const KINDS: Readonly<Record<string, Chart['kind']>> = {
  'chart:bar': 'bar',
  'chart:line': 'line',
  'chart:area': 'area',
  'chart:circle': 'pie',
  'chart:ring': 'pie',
  'chart:scatter': 'scatter',
};
const SERIES_KINDS: Readonly<Record<string, NonNullable<ChartSeries['kind']>>> = {
  'chart:bar': 'bar',
  'chart:line': 'line',
  'chart:area': 'area',
  'chart:scatter': 'scatter',
};
const LEGEND_POSITIONS = new Set([
  'top',
  'bottom',
  'start',
  'end',
  'top-start',
  'top-end',
  'bottom-start',
  'bottom-end',
]);
/** LibreOffice's symbols for `chart:symbol-type="automatic"`, series by series. */
const AUTOMATIC_MARKERS: readonly ChartMarker['shape'][] = [
  'square',
  'diamond',
  'triangle-down',
  'triangle-up',
  'circle',
  'star',
  'x',
];
const MARKER_NAMES: Readonly<Record<string, ChartMarker['shape']>> = {
  square: 'square',
  diamond: 'diamond',
  'arrow-down': 'triangle-down',
  'arrow-up': 'triangle-up',
  circle: 'circle',
  star: 'star',
  x: 'x',
};
const MAX_SERIES = 64;
const MAX_POINTS = 1000;
const PT_PER_CM = 72 / 2.54;

const DEFAULT_TEXT: ChartTextStyle = { size: 10, color: '#000000' };
const AXIS_COLOR = '#b3b3b3';

/** The chart of an object's parts, `null` when they hold none the browser draws. */
export function readChart(content: XmlPart, styles?: XmlPart): Chart | null {
  const chart = chartNode(content);
  if (!chart) return null;
  const kind = KINDS[attr(chart, 'chart:class') ?? ''];
  const plotArea = firstChild(chart, 'chart:plot-area');
  const table = firstChild(chart, 'table:table');
  const width = points(attr(chart, 'svg:width'));
  const height = points(attr(chart, 'svg:height'));
  if (!kind || !plotArea || !table || !width || !height || width <= 0 || height <= 0) return null;
  const sheet = new ChartStyles(styles ? [content, styles] : [content]);
  const rows = readChartTable(table);
  const tableName = attr(table, 'table:name') ?? 'local-table';
  const plotProps = sheet.of(plotArea);
  const chartProps = sheet.of(chart);
  const baseText = sheet.text(chartProps, DEFAULT_TEXT);

  const axes = childrenOf(plotArea).filter((child) => tagOf(child) === 'chart:axis');
  const axisNamed = (dimension: string, name: string) =>
    axes.find(
      (axis) =>
        attr(axis, 'chart:dimension') === dimension &&
        (attr(axis, 'chart:name') ?? `primary-${dimension}`) === name,
    );
  const xAxis = axisNamed('x', 'primary-x');
  const categoryCells = cellsOf(
    rows,
    tableName,
    attr(firstChild(xAxis ?? {}, 'chart:categories') ?? {}, 'table:cell-range-address'),
  );

  const series = readSeries(plotArea, sheet, plotProps, rows, tableName, kind, baseText);
  if (series.length === 0) return null;
  const longest = Math.max(...series.map((one) => one.values.length));
  const categories = (categoryCells ?? []).slice(0, MAX_POINTS).map(cellText);
  while (categories.length < longest) categories.push(String(categories.length + 1));

  const stacked = plotProps['chart:stacked'] === 'true';
  const percent = plotProps['chart:percentage'] === 'true';
  const barSeries = childrenOf(plotArea).find(
    (child) =>
      tagOf(child) === 'chart:series' &&
      (attr(child, 'chart:class') ?? attr(chart, 'chart:class')) === 'chart:bar',
  );
  const barProps = { ...plotProps, ...sheet.of(barSeries) };
  const gap = Number(barProps['chart:gap-width']);
  const overlap = Number(barProps['chart:overlap']);
  const wall = firstChild(plotArea, 'chart:wall');
  const legend = firstChild(chart, 'chart:legend');
  const coordinates = firstChild(plotArea, 'chart:coordinate-region');
  const yAxis = axisNamed('y', 'primary-y');
  const secondaryY = axisNamed('y', 'secondary-y');
  const interpolation = plotProps['chart:interpolation'];
  const locale = localeOf(chartProps, sheet.of(xAxis), sheet.of(yAxis));

  const out: Chart = {
    kind,
    width,
    height,
    grouping: percent ? 'percent' : stacked ? 'stacked' : 'standard',
    categories,
    series,
    ...(plotProps['chart:vertical'] === 'true' && { horizontal: true }),
    ...(attr(chart, 'chart:class') === 'chart:ring' && { hole: 0.5 }),
    ...(interpolation &&
      interpolation !== 'none' &&
      !interpolation.startsWith('step') && { smooth: true }),
    ...(Number.isFinite(gap) &&
      barProps['chart:gap-width'] !== undefined && { gap: clamp(gap / 100, 0, 6) }),
    ...(Number.isFinite(overlap) &&
      barProps['chart:overlap'] !== undefined && { overlap: clamp(overlap / 100, -1, 1) }),
    ...(locale && { locale }),
  };
  const background = lookOf(chartProps, { fill: null, stroke: null });
  if (background.fill || background.stroke) out.background = background;
  if (wall) {
    const look = lookOf(sheet.of(wall), { fill: null, stroke: null });
    if (look.fill || look.stroke) out.wall = look;
  }
  const plot = rectOf(coordinates);
  const area = rectOf(plotArea);
  if (plot) out.plot = plot;
  else if (area) out.plotArea = area;
  const title = titleOf(firstChild(chart, 'chart:title'), sheet, { ...baseText, size: 13 });
  const subtitle = titleOf(firstChild(chart, 'chart:subtitle'), sheet, { ...baseText, size: 11 });
  if (title) out.title = title;
  if (subtitle) out.subtitle = subtitle;
  if (legend) {
    const position = attr(legend, 'chart:legend-position') ?? 'end';
    const props = sheet.of(legend);
    const look = lookOf(props, { fill: null, stroke: null });
    const at = pointOf(legend);
    out.legend = {
      position: LEGEND_POSITIONS.has(position) ? (position as 'end') : 'end',
      style: sheet.text(props, baseText),
      ...(at && { at }),
      ...((look.fill || look.stroke) && { look }),
    };
  }
  if (kind !== 'pie') {
    const valueAxis = (axis: XmlNode | undefined) =>
      axis && axisOf(axis, sheet, baseText, kind === 'scatter' || axis !== xAxis);
    const x = valueAxis(xAxis);
    const y = valueAxis(yAxis);
    const secondary = valueAxis(secondaryY);
    if (x) out.x = x;
    if (y) out.y = y;
    if (secondary) out.secondaryY = secondary;
  }
  return out;
}

/** The `chart:chart` of an object's content, if it is a chart. */
function chartNode(content: XmlPart): XmlNode | undefined {
  const root = content.nodes.find((node) => tagOf(node) === 'office:document-content');
  const body = root && firstChild(root, 'office:body');
  const office = body && firstChild(body, 'office:chart');
  return office && firstChild(office, 'chart:chart');
}

function readSeries(
  plotArea: XmlNode,
  sheet: ChartStyles,
  plotProps: ChartProps,
  rows: ChartCell[][],
  tableName: string,
  kind: Chart['kind'],
  baseText: ChartTextStyle,
): ChartSeries[] {
  const nodes = childrenOf(plotArea)
    .filter((child) => tagOf(child) === 'chart:series')
    .slice(0, MAX_SERIES);
  const out: ChartSeries[] = [];
  for (const [index, node] of nodes.entries()) {
    const cells = cellsOf(rows, tableName, attr(node, 'chart:values-cell-range-address'));
    if (!cells) continue;
    const values = cells.slice(0, MAX_POINTS).map((cell) => cell.value);
    const own = attr(node, 'chart:class');
    const seriesKind = own ? SERIES_KINDS[own] : undefined;
    const drawnAs = seriesKind ?? (kind === 'pie' ? undefined : kind);
    const props = { ...plotProps, ...sheet.of(node) };
    const color = CHART_PALETTE[index % CHART_PALETTE.length] as string;
    const lined = drawnAs === 'line' || drawnAs === 'scatter';
    const look = seriesLook(props, color, lined);
    const label = labelOf(props);
    const marker = lined ? markerOf(props, index) : undefined;
    const nameCells = cellsOf(rows, tableName, attr(node, 'chart:label-cell-address'));
    const name = nameCells?.map(cellText).join(' ').trim() || `Series${index + 1}`;
    const domain = firstChild(node, 'chart:domain');
    const x = domain
      ? cellsOf(rows, tableName, attr(domain, 'table:cell-range-address'))
          ?.slice(0, MAX_POINTS)
          .map((cell) => cell.value)
      : undefined;
    const series: ChartSeries = {
      name: name.slice(0, 200),
      values,
      look,
      ...(seriesKind && seriesKind !== kind && { kind: seriesKind }),
      ...(x && { x }),
      ...(marker && { marker }),
      ...(label && { label, labelStyle: sheet.text(props, baseText) }),
      ...(attr(node, 'chart:attached-axis') === 'secondary-y' && { secondary: true }),
    };
    const pointList = pointsOf(node, sheet, props, look, label, kind === 'pie', values.length);
    if (pointList) series.points = pointList;
    if (!series.labelStyle && pointList?.some((point) => point?.label))
      series.labelStyle = sheet.text(props, baseText);
    out.push(series);
  }
  return out;
}

/** A series' area and line; a line series' line in its own colour (`svg:stroke-color`). */
function seriesLook(props: ChartProps, color: string, lined: boolean): ChartLook {
  if (!lined) return lookOf(props, { fill: color, stroke: null });
  const look = lookOf(props, { fill: color, stroke: color, strokeWidth: 0.75 });
  return {
    ...look,
    fill: colorOf(props['draw:fill-color']) ?? look.stroke ?? color,
    strokeWidth: Math.max(look.strokeWidth, 0.75),
  };
}

/**
 * The points of a series' own look or label (`chart:data-point`, each `chart:repeated` times),
 * by index; a pie's slices each in a colour of their own where the file gives none.
 */
function pointsOf(
  series: XmlNode,
  sheet: ChartStyles,
  props: ChartProps,
  look: ChartLook,
  label: ChartLabel | undefined,
  pie: boolean,
  length: number,
): ChartSeries['points'] | undefined {
  const out: NonNullable<ChartSeries['points']> = [];
  for (const node of childrenOf(series)) {
    if (tagOf(node) !== 'chart:data-point') continue;
    const repeated = Math.min(
      Math.max(1, Math.floor(Number(attr(node, 'chart:repeated') ?? 1)) || 1),
      MAX_POINTS,
    );
    const own = attr(node, 'chart:style-name');
    const pointProps = own ? { ...props, ...sheet.props(own) } : null;
    for (let i = 0; i < repeated && out.length < length; i++) {
      if (!pointProps) {
        out.push(null);
        continue;
      }
      const pointLook = lookOf(pointProps, {
        fill: look.fill,
        stroke: look.stroke,
        strokeWidth: look.strokeWidth,
      });
      const pointLabel = labelOf(pointProps);
      const sameLabel = JSON.stringify(pointLabel) === JSON.stringify(label);
      out.push({
        ...(JSON.stringify(pointLook) !== JSON.stringify(look) && { look: pointLook }),
        ...(!sameLabel && {
          label: pointLabel ?? { value: false, percent: false, category: false },
        }),
      });
    }
  }
  if (pie) {
    // Slices without a colour of their own: LibreOffice's colours one after another.
    for (let i = 0; i < length; i++) {
      if (out[i]?.look) continue;
      const fill = CHART_PALETTE[i % CHART_PALETTE.length] as string;
      out[i] = { ...out[i], look: { ...look, fill } };
    }
  }
  const used = out
    .slice(0, length)
    .map((point) => (point && Object.keys(point).length > 0 ? point : null));
  return used.some(Boolean) ? used : undefined;
}

/** What a series' or point's data labels show, `undefined` for none. */
function labelOf(props: ChartProps): ChartLabel | undefined {
  const number = props['chart:data-label-number'] ?? 'none';
  const label = {
    value: number === 'value' || number === 'value-and-percentage',
    percent: number === 'percentage' || number === 'value-and-percentage',
    category: props['chart:data-label-text'] === 'true',
  };
  return label.value || label.percent || label.category ? label : undefined;
}

/** A line series' symbol, `undefined` for none. */
function markerOf(props: ChartProps, index: number): ChartMarker | undefined {
  const type = props['chart:symbol-type'] ?? 'none';
  if (type === 'none' || type === 'image') return undefined;
  const shape =
    type === 'named-symbol'
      ? (MARKER_NAMES[props['chart:symbol-name'] ?? ''] ?? 'square')
      : (AUTOMATIC_MARKERS[index % AUTOMATIC_MARKERS.length] as ChartMarker['shape']);
  const size = points(props['chart:symbol-width']) ?? 0.25 * PT_PER_CM;
  return { shape, size: clamp(size, 0.5, 100) };
}

/** An axis: its labels, line, grids, title and the scale the file sets. */
function axisOf(
  axis: XmlNode,
  sheet: ChartStyles,
  baseText: ChartTextStyle,
  values: boolean,
): ChartAxis {
  const props = sheet.of(axis);
  const stroked = props['draw:stroke'] !== 'none';
  const out: ChartAxis = {
    labels: props['chart:display-label'] !== 'false',
    style: sheet.text(props, baseText),
    line: stroked
      ? {
          color: colorOf(props['svg:stroke-color']) ?? AXIS_COLOR,
          width: points(props['svg:stroke-width']) ?? 0,
        }
      : null,
  };
  for (const grid of childrenOf(axis)) {
    if (tagOf(grid) !== 'chart:grid') continue;
    const gridProps = sheet.of(grid);
    if (gridProps['draw:stroke'] === 'none') continue;
    const opacity = share(gridProps['svg:stroke-opacity']);
    const line = {
      color: colorOf(gridProps['svg:stroke-color']) ?? AXIS_COLOR,
      width: points(gridProps['svg:stroke-width']) ?? 0,
      ...(opacity !== undefined && { opacity }),
    };
    if ((attr(grid, 'chart:class') ?? 'major') === 'minor') out.minorGrid = line;
    else out.grid = line;
  }
  const title = titleOf(firstChild(axis, 'chart:title'), sheet, { ...baseText, size: 10 });
  if (title) out.title = title;
  if (values) {
    const number = (key: string) => {
      const value = Number(props[key]);
      return props[key] !== undefined && Number.isFinite(value) ? value : undefined;
    };
    const min = number('chart:minimum');
    const max = number('chart:maximum');
    const step = number('chart:interval-major');
    const divisor = number('chart:interval-minor-divisor');
    if (min !== undefined) out.min = min;
    if (max !== undefined && (min === undefined || max > min)) out.max = max;
    if (step !== undefined && step > 0) out.step = step;
    if (divisor !== undefined && divisor >= 1)
      out.minorDivisor = clamp(Math.round(divisor), 1, 100);
  }
  if (props['chart:logarithmic'] === 'true') out.logarithmic = true;
  if (props['chart:reverse-direction'] === 'true') out.reverse = true;
  return out;
}

function titleOf(
  node: XmlNode | undefined,
  sheet: ChartStyles,
  base: ChartTextStyle,
): ChartTitle | undefined {
  if (!node) return undefined;
  const text = childrenOf(node)
    .filter((child) => tagOf(child) === 'text:p')
    .map(paragraphText)
    .join('\n')
    .trim();
  if (!text) return undefined;
  const at = pointOf(node);
  return { text: text.slice(0, 500), style: sheet.text(sheet.of(node), base), ...(at && { at }) };
}

function pointOf(node: XmlNode): { x: number; y: number } | undefined {
  const x = lengthToCm(attr(node, 'svg:x'));
  const y = lengthToCm(attr(node, 'svg:y'));
  return x === null || y === null
    ? undefined
    : { x: round(x * PT_PER_CM), y: round(y * PT_PER_CM) };
}

function rectOf(node: XmlNode | undefined) {
  if (!node) return undefined;
  const at = pointOf(node);
  const w = points(attr(node, 'svg:width'));
  const h = points(attr(node, 'svg:height'));
  return at && w && h && w > 0 && h > 0 ? { ...at, w, h } : undefined;
}

/** `de-DE` from the first style that names a language. */
function localeOf(...styles: ChartProps[]): string | undefined {
  for (const props of styles) {
    const language = props['fo:language']?.toLowerCase();
    if (!language || !/^[a-z]{2,3}$/.test(language)) continue;
    const country = props['fo:country']?.toUpperCase();
    return country && /^[A-Z]{2}$/.test(country) ? `${language}-${country}` : language;
  }
  return undefined;
}

const cellText = (cell: ChartCell): string =>
  (cell.text || (cell.value === null ? '' : String(cell.value))).slice(0, 200);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
