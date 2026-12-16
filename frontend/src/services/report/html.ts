import type { LocalData } from '../../types/models';
import { displayCondition } from '../../data/labels';
import { effective } from '../feedback/corrections';
import { dateLocale, t } from '../../i18n';

/**
 * The plant progress report as one self-contained HTML page (photos inlined as data URLs), which
 * expo-print turns into a PDF. Pure: give it the data and the photos already read, so it can be tested.
 */
export type ReportPhotos = Record<string, string>;

const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const day = (iso: string) => new Date(iso).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** The photos the report shows, so only those are read and shrunk. */
export function reportPhotoUris(data: LocalData, plantId: string): string[] {
  const scans = data.diagnoses.filter((d) => d.plantId === plantId && d.photoUri).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const journal = data.journal.filter((e) => e.plantId === plantId && e.photoUri).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const uris = [scans[0]?.photoUri, scans.at(-1)?.photoUri, journal.at(-1)?.photoUri, ...scans.map((d) => d.photoUri), ...journal.slice(-6).map((e) => e.photoUri)];
  return [...new Set(uris.filter((u): u is string => !!u && !u.startsWith('data:')))].slice(0, 16);
}

export function buildReportHtml(data: LocalData, plantId: string, photos: ReportPhotos, now = new Date()): string {
  const plant = data.plants.find((p) => p.id === plantId);
  if (!plant) throw new Error('Plant not found.');
  const img = (uri?: string) => (uri ? (uri.startsWith('data:image/') ? uri : photos[uri]) : undefined);
  const scans = data.diagnoses.filter((d) => d.plantId === plantId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const shown = scans.map((d) => ({ raw: d, eff: effective(d) }));
  const journal = data.journal.filter((e) => e.plantId === plantId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const plans = data.plans.filter((p) => p.plantId === plantId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const slots = plans.flatMap((p) => p.schedule?.slots ?? []);
  const doneSlots = slots.filter((s) => s.done).length;
  const tasks = plans.flatMap((p) => p.tasks);
  const doneTasks = tasks.filter((x) => x.done).length;

  const first = shown[0];
  const latest = shown.at(-1);
  const photoScans = shown.filter((s) => img(s.raw.photoUri));
  const before = photoScans[0];
  const lastJournalPhoto = journal.filter((e) => img(e.photoUri)).at(-1);
  const afterPhoto = lastJournalPhoto && (!photoScans.at(-1) || lastJournalPhoto.createdAt > photoScans.at(-1)!.raw.createdAt)
    ? { uri: lastJournalPhoto.photoUri!, date: lastJournalPhoto.createdAt, caption: t('Journal photo') }
    : photoScans.length > 1 ? { uri: photoScans.at(-1)!.raw.photoUri!, date: photoScans.at(-1)!.raw.createdAt, caption: t(displayCondition(photoScans.at(-1)!.eff.condition)) } : undefined;

  const status = (s: string) => `<span class="pill ${s === 'Healthy' ? 'ok' : s === 'Unhealthy' ? 'bad' : 'warn'}">${esc(t(s))}</span>`;
  const severity = (d: (typeof shown)[number]) => d.raw.severity && !d.raw.correction && d.eff.status !== 'Healthy' ? `${esc(t(d.raw.severity.level === 'mild' ? 'Mild' : d.raw.severity.level === 'moderate' ? 'Moderate' : 'Severe'))} · ${Math.round(d.raw.severity.affectedPercent)}%` : '–';
  const box = (value: string, label: string) => `<div class="box"><div class="value">${value}</div><div class="label">${esc(t(label))}</div></div>`;
  const figure = (uri: string | undefined, title: string, caption: string) => (img(uri) ? `<figure><img src="${img(uri)}"/><figcaption><b>${esc(title)}</b><br/>${esc(caption)}</figcaption></figure>` : '');

  const scanRows = shown.map((d) => `<tr><td>${esc(day(d.raw.createdAt))}</td><td>${esc(t(displayCondition(d.eff.condition)))}${d.raw.correction ? ` <i>(${esc(t('Corrected by you'))})</i>` : ''}</td><td>${status(d.eff.status)}</td><td>${d.raw.confidence !== undefined && !d.raw.correction ? pct(d.raw.confidence) : '–'}</td><td>${severity(d)}</td></tr>`).join('');
  const planBlocks = plans.map((p, i) => {
    const s = p.schedule?.slots ?? [];
    const done = s.filter((x) => x.done).length;
    const list = p.tasks.length ? `<ul>${p.tasks.map((x) => `<li class="${x.done ? 'done' : ''}">${x.done ? '✓' : '○'} ${esc(x.text)}</li>`).join('')}</ul>` : '';
    return `<div class="card"><b>${esc(t('Care plan {n}', { n: i + 1 }))}</b> · ${esc(day(p.createdAt))} · ${esc(t(p.source))}<br/>${s.length ? esc(t('{done} of {total} schedule steps done ({pct})', { done, total: s.length, pct: pct(done / s.length) })) : esc(t('No schedule yet'))}${list}</div>`;
  }).join('');
  const notes = journal.filter((e) => e.text.trim() && e.kind !== 'task').slice(-12).map((e) => `<tr><td>${esc(day(e.createdAt))}</td><td>${esc(e.text)}</td></tr>`).join('');
  const gallery = journal.filter((e) => img(e.photoUri)).slice(-6).map((e) => figure(e.photoUri, day(e.createdAt), e.text.trim() ? e.text.slice(0, 60) : t('Journal photo'))).join('');
  const mapped = [...shown].reverse().find((d) => d.raw.heatmap);
  const heat = mapped ? figure(mapped.raw.heatmap, `${t('Where the AI looked')} · ${day(mapped.raw.createdAt)}`, t('Red areas are where the AI looked hardest to decide (Grad-CAM).')) : '';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
  body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#1f2a1f;margin:28px;font-size:12px}
  h1{font-size:22px;margin:0;color:#2e5e34} h2{font-size:15px;margin:22px 0 8px;color:#2e5e34;border-bottom:2px solid #dfe9d8;padding-bottom:4px}
  .sub{color:#6b7a68;margin-top:4px} .boxes{display:flex;gap:8px;margin-top:14px} .box{flex:1;background:#f1f6ec;border-radius:10px;padding:10px;text-align:center}
  .value{font-size:18px;font-weight:700;color:#2e5e34} .label{color:#6b7a68;font-size:11px}
  table{width:100%;border-collapse:collapse} td,th{text-align:left;padding:6px;border-bottom:1px solid #e6ece2;vertical-align:top} th{color:#6b7a68;font-weight:600}
  .pill{padding:2px 8px;border-radius:10px;font-size:11px} .ok{background:#dcefd6;color:#2e6b2e} .bad{background:#f7dcd8;color:#a33a2c} .warn{background:#f6ebcf;color:#8a6a12}
  .pair,.grid{display:flex;gap:10px;flex-wrap:wrap} figure{margin:0;flex:1;min-width:30%;page-break-inside:avoid} img{width:100%;max-height:260px;object-fit:cover;border-radius:10px}
  figcaption{color:#6b7a68;font-size:11px;margin-top:4px} .card{background:#f7faf4;border-radius:10px;padding:10px;margin-bottom:8px;page-break-inside:avoid}
  ul{margin:6px 0 0 0;padding-left:4px;list-style:none} li.done{color:#6b7a68} .foot{margin-top:26px;color:#8a9686;font-size:10px}
  </style></head><body>
  <h1>${esc(t('Plant progress report'))}: ${esc(plant.name)}</h1>
  <div class="sub">${esc(t(plant.crop))} · ${first ? `${esc(day(first.raw.createdAt))} – ${esc(day(latest!.raw.createdAt))}` : esc(t('No scans yet'))} · ${esc(t('Made on {date}', { date: day(now.toISOString()) }))} · Urban Agri-Care</div>
  <div class="boxes">${box(String(scans.length), 'Scans')}${box(latest ? esc(t(displayCondition(latest.eff.condition))) : '–', 'Latest result')}${box(slots.length ? pct(doneSlots / slots.length) : tasks.length ? pct(doneTasks / tasks.length) : '–', 'Care steps done')}${box(String(journal.length), 'Journal entries')}</div>
  ${before && afterPhoto ? `<h2>${esc(t('Before and after'))}</h2><div class="pair">${figure(before.raw.photoUri, `${t('Before')} · ${day(before.raw.createdAt)}`, t(displayCondition(before.eff.condition)))}${figure(afterPhoto.uri, `${t('After')} · ${day(afterPhoto.date)}`, afterPhoto.caption)}</div>` : before ? `<h2>${esc(t('First scan'))}</h2><div class="pair">${figure(before.raw.photoUri, day(before.raw.createdAt), t(displayCondition(before.eff.condition)))}${heat}</div>` : ''}
  ${heat && afterPhoto ? `<div class="pair" style="margin-top:10px">${heat}<figure></figure></div>` : ''}
  <h2>${esc(t('Scan history'))}</h2>
  ${scanRows ? `<table><tr><th>${esc(t('Date'))}</th><th>${esc(t('Result'))}</th><th>${esc(t('Status'))}</th><th>${esc(t('Confidence'))}</th><th>${esc(t('Severity'))}</th></tr>${scanRows}</table>` : `<p>${esc(t('No scans yet'))}</p>`}
  <h2>${esc(t('Care history'))}</h2>
  ${planBlocks || `<p>${esc(t('No care plan yet'))}</p>`}
  ${notes ? `<h2>${esc(t('Journal notes'))}</h2><table>${notes}</table>` : ''}
  ${gallery ? `<h2>${esc(t('Journal photos'))}</h2><div class="grid">${gallery}</div>` : ''}
  <div class="foot">${esc(t('AI results are guidance for home growers, not a laboratory diagnosis. Follow product labels and local agriculture advice.'))}</div>
  </body></html>`;
}
