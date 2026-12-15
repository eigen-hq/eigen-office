import type { WriterBlock, WriterContent, WriterParagraphBlock, WriterStep } from '@slider/shared';
import { alignBlocks, splitUnits, type Line, type Unit } from '@slider/shared/page';
import type { Node as PMNode } from '@tiptap/pm/model';
import { applySteps } from '@/features/writer';

/*
 * The page's file as the server has it – its lines and their ids, the names the AI and comments
 * use for a place on the page (`look.ts`). Read as the page opens, kept up to date by the file's
 * steps over its live stream (the page's own writes come there too), read anew when it is
 * restored. Which block of the page is which lines is found by what they say (`alignBlocks`):
 * a block typed since the file was last written has none yet.
 */

const paragraphs = (blocks: readonly WriterBlock[]) =>
  blocks.filter((block): block is WriterParagraphBlock => block.type === 'paragraph');

const linesOf = (blocks: readonly WriterParagraphBlock[]): Line[] =>
  blocks.map((block) => ({ id: block.id, text: block.runs.map((run) => run.text).join('') }));

export class PageLines {
  private raw: WriterParagraphBlock[];
  private readonly formats: WriterContent['formats'];
  private floor: number;
  private readonly applied = new Set<number>();
  private units: Unit[] | null = null;

  constructor(content: WriterContent) {
    this.raw = paragraphs(content.blocks);
    this.formats = content.formats;
    this.floor = content.seq;
  }

  /** A step of the file (anyone's – the page's own writes included). */
  step(step: WriterStep) {
    if (step.seq <= this.floor || this.applied.has(step.seq)) return;
    this.applied.add(step.seq);
    this.raw = paragraphs(applySteps(this.raw, step.operations, this.formats).blocks);
    this.units = null;
  }

  /** The file read anew (restored to a version). */
  reset(content: WriterContent) {
    this.raw = paragraphs(content.blocks);
    this.floor = content.seq;
    this.applied.clear();
    this.units = null;
  }

  /** The front matter's lines, `---` and all; none: `[]`. */
  front(): string[] {
    // It closes within its first lines (`splitUnits`): only those read.
    const { units } = splitUnits(linesOf(this.raw.slice(0, 61)));
    return units[0]?.kind === 'front' ? units[0].lines.map((line) => line.text) : [];
  }

  /** The file's blocks, its front matter left out (as the page shows them, `readPage`). */
  private blocks(): Unit[] {
    if (!this.units) {
      const { units } = splitUnits(linesOf(this.raw));
      if (units[0]?.kind === 'front') units.shift();
      this.units = units;
    }
    return this.units;
  }

  /** The lines each page-level block of `doc` stands for, in its order (none: typed since). */
  of(doc: PMNode): (readonly Line[])[] {
    const units = this.blocks();
    const nodes: PMNode[] = [];
    doc.forEach((node) => nodes.push(node));
    return alignBlocks(units, nodes).map((index) => (index >= 0 ? units[index]!.lines : []));
  }
}
