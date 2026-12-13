/** Guidance text split into parts that can be shown as cards: a title and intro, then titled sections of numbered steps. */
/** `sub` marks a sub-heading inside a section ("Sanitation"): shown as a small title, not numbered. */
export type GuidanceStep = { label?: string; text: string; sub?: true };
export type GuidanceTable = { headers: string[]; rows: string[][] };
export type GuidanceSection = { title: string; steps: GuidanceStep[]; text: string; tables: GuidanceTable[] };
export type GuidanceParts = { title: string; intro: string; sections: GuidanceSection[] };

// Emoji written as surrogate ranges (not \p{…}) so it works on every phone's JavaScript engine.
const EMOJI = /^(?:[☀-➿⬀-⯿]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uD83E[\uDC00-\uDFFF]|[️‍⃣])+\s*/;

/** Removes Markdown marks (**bold**, *italic*, `code`, [links](…)) so only the words are shown. */
export const clean = (text: string) => text
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/\*\*|__/g, '')
  .replace(/(^|[\s(])[*_]([^*_\n]+?)[*_](?=$|[\s.,;:!?)])/g, '$1$2')
  .replace(/`/g, '')
  .replace(/^>\s*/, '')
  .replace(/\s{2,}/g, ' ')
  .trim();

/** "1️⃣ Immediate care", "2. Spray", "Step 3: Feed", "🌱 Soil" → the words only. */
export const cleanHeading = (text: string) => clean(text)
  .replace(/^\d+️?⃣\s*/, '')
  .replace(EMOJI, '')
  .replace(/^(?:step\s+)?\d+\s*[.):–—-]?\s+/i, '')
  .replace(/[:：]$/, '')
  .trim();

const dropLeadingDash = (text: string) => text.replace(/^[-–—:：]\s*/, '');

/** "**Water:** at the base", "*Note:* use a mist" or "Soil: add compost" → { label, text }. */
export function splitStep(raw: string): GuidanceStep {
  const m = raw.match(/^(\*\*|__|\*|_)([^*_]{1,40}?)[:：]?\1[:：]?\s*(.+)$/) ?? raw.match(/^([A-Z][\w\s/&()'-]{1,30})[:：]\s+(.+)$/);
  if (!m) return { text: dropLeadingDash(clean(raw)) };
  const [label, text] = m.length === 4 ? [m[2], m[3]] : [m[1], m[2]];
  return { label: clean(label).replace(/[:：]$/, ''), text: dropLeadingDash(clean(text)) };
}

const cells = (line: string) => line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => clean(cell));
const isTableLine = (line: string) => line.startsWith('|') && line.indexOf('|', 1) > 0;
const isSeparator = (line: string) => /^\|?[\s:|-]+\|?$/.test(line) && line.includes('-');

/**
 * Reads the Markdown the care services return. Headings start sections, bullet or numbered lines become steps,
 * tables become rows, lines like --- are dropped and other lines stay as text. Returns no sections when the text has
 * no structure, so the caller can show it plainly.
 */
export function parseGuidance(markdown: string): GuidanceParts {
  const sections: GuidanceSection[] = [];
  let title = '';
  let intro = '';
  let current: GuidanceSection | null = null;
  let table: string[] = [];
  const open = (name: string) => { current = { title: name || 'Steps', steps: [], text: '', tables: [] }; sections.push(current); return current; };
  const addText = (text: string) => {
    if (!text) return;
    if (current) current.text += `${current.text && !current.text.endsWith('\n') ? '\n' : ''}${text}`;
    else intro += `${intro && !intro.endsWith('\n') ? ' ' : ''}${text}`;
  };
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter((line) => !isSeparator(line)).map(cells);
    table = [];
    if (!rows.length) return;
    const [headers, ...body] = rows.length > 1 ? rows : [[], ...rows];
    (current ?? open('Quick reference')).tables.push({ headers, rows: body.filter((row) => row.some(Boolean)) });
  };
  const lines = markdown.split('\n');
  const indent = (raw: string) => raw.length - raw.trimStart().length;
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index];
    const line = rawLine.trim();
    if (isTableLine(line)) { table.push(line); continue; }
    flushTable();
    if (!line || /^([-*_=]\s*){3,}$/.test(line)) continue;
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      // The first big heading, before anything else, is the plan's title.
      if (heading[1].length === 1 && !title && !sections.length && !intro) { title = cleanHeading(heading[2]); continue; }
      open(cleanHeading(heading[2])); continue;
    }
    // A bold-only line ("**Watering**") reads as a heading; the first one, before any section, is the title.
    const boldTitle = line.match(/^(?:\*\*|__)(.{2,140}?)(?:\*\*|__)\s*[:：]?(?:\s*[-–—]+)?$/);
    if (boldTitle && !boldTitle[1].includes('**')) {
      if (!title && !sections.length && !intro) title = cleanHeading(boldTitle[1]);
      else open(cleanHeading(boldTitle[1]));
      continue;
    }
    const item = line.match(/^(?:[-*•–—+]|\d+[.)])\s+(.+)$/);
    if (item) {
      if (isSubHeading(item[1], rawLine, lines.slice(index + 1), indent)) { (current ?? open('Steps')).steps.push({ text: cleanHeading(item[1]), sub: true }); continue; }
      (current ?? open('Steps')).steps.push(splitStep(item[1])); continue;
    }
    const text = dropLeadingDash(clean(line));
    if (isFormatNote(text)) continue;
    addText(text);
  }
  flushTable();
  return {
    title,
    intro: intro.trim(),
    sections: (sections as GuidanceSection[]).map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.steps.length || s.text || s.tables.length),
  };
}

/**
 * A list item that is only a name ("1. **Sanitation**", "- Water & Humidity Control:"), or a short name with its own
 * indented points under it, is a sub-heading of the plan, not a step to number.
 */
function isSubHeading(text: string, raw: string, rest: string[], indent: (raw: string) => number): boolean {
  const t = text.trim();
  if (/^(\*\*|__)[^*_]{2,80}?[:：]?(\*\*|__)\s*[:：]?$/.test(t)) return true;
  const next = rest.find((line) => line.trim());
  const hasChildren = !!next && /^\s*(?:[-*•+]|\d+[.)])\s+/.test(next) && indent(next) > indent(raw);
  const words = clean(t).replace(/[:：]$/, '').split(/\s+/);
  return hasChildren && words.length <= 6 && !/[.!?]$/.test(clean(t)) && !/[:：]\s+\S/.test(clean(t));
}

/** Lines where the AI talks about its own layout ("Short paragraphs, bullet-style for quick reference.") rather than the plant. */
const isFormatNote = (text: string) => text.length < 100
  && /\b(bullet[- ]?(style|points?|format)|short paragraphs|mobile[- ](friendly|screen|phone)|easy to (read|scan)|for quick reference|formatted for)\b/i.test(text);

/** Icon for a section title. */
export function sectionIcon(title: string): string {
  const t = title.toLowerCase();
  if (/reference|summary|table|at a glance|overview/.test(t)) return 'grid-outline';
  if (/prevent|avoid|protect/.test(t)) return 'shield-checkmark-outline';
  if (/quick|fix|treat|cure|control|spray|fungicide|contain|sanit|immediate/.test(t)) return 'medkit-outline';
  if (/water|irrigat/.test(t)) return 'water-outline';
  if (/follow|monitor|check|next|schedule|week/.test(t)) return 'calendar-outline';
  if (/cause|symptom|about|what|diagnos/.test(t)) return 'information-circle-outline';
  if (/soil|fertil|nutri|boost|compost|microb/.test(t)) return 'leaf-outline';
  return 'list-outline';
}
