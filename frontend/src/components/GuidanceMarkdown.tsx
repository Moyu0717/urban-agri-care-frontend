import { Linking, StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';
import Markdown from 'react-native-markdown-display';
import { Icon, type IconName } from './Ui';
import { parseGuidance, sectionIcon, type GuidanceTable } from './guidanceSections';
import { font, theme, type, lineHeight, themed } from '../theme';

/** Plain Markdown, used for free text and when the guidance has no headings or steps. */
function PlainMarkdown({ markdown }: { markdown: string }) {
  return <Markdown
    style={{ body: styles.body, heading1: styles.h1, heading2: styles.h2, heading3: styles.h3, strong: styles.strong, bullet_list: styles.list, ordered_list: styles.list, paragraph: styles.paragraph, link: styles.link }}
    rules={{ image: () => null, html_inline: () => null, html_block: () => null }}
    onLinkPress={(url) => { if (/^https?:\/\//i.test(url)) void Linking.openURL(url); return false; }}
  >{markdown}</Markdown>;
}

/** Section text, one paragraph per line. "Note:" or "Tip:" lines get a small highlighted box. */
function Paragraphs({ text }: { text: string }) {
  return <View style={{ gap: 6 }}>{text.split('\n').filter(Boolean).map((line, i) => {
    const tip = line.match(/^(note|tip|warning|caution|important|safety)\s*[:：]\s*(.+)$/i);
    return tip
      ? <View key={i} style={styles.tip}><Icon name="bulb-outline" size={16} color={theme.warning} /><Text style={[styles.body, { flex: 1 }]}><Text style={styles.stepLabel}>{tip[1][0].toUpperCase() + tip[1].slice(1).toLowerCase()}: </Text>{tip[2]}</Text></View>
      : <Text key={i} style={styles.body}>{line}</Text>;
  })}</View>;
}

/** A Markdown table shown as one small card per row, so it fits a phone screen instead of a row of | signs. */
function TableRows({ table }: { table: GuidanceTable }) {
  return <View style={{ gap: 8 }}>{table.rows.map((row, r) => <View key={r} style={styles.tableRow}>
    <Text style={styles.tableTitle}>{/^\d+$/.test(row[0]) && table.headers[0] ? `${table.headers[0]} ${row[0]}` : row[0]}</Text>
    {row.slice(1).map((cell, c) => cell ? <Text key={c} style={styles.tableCell}>{table.headers[c + 1] ? <Text style={styles.tableHead}>{table.headers[c + 1]}: </Text> : null}{cell}</Text> : null)}
  </View>)}</View>;
}

/**
 * Care guidance as cards: a title, a short intro, then one card per section (Quick fixes, Prevention…) with numbered
 * steps, so it reads like a checklist. Falls back to plain text when the guidance has no structure.
 */
export default function GuidanceMarkdown({ markdown }: { markdown: string }) {
  if (!markdown.trim()) return <Text style={styles.body}>No guidance text was returned.</Text>;
  const { title, intro, sections } = parseGuidance(markdown);
  if (!sections.length && !title) return <PlainMarkdown markdown={markdown} />;
  return <View style={styles.wrap}>
    {title ? <Text style={styles.title}>{title}</Text> : null}
    {intro ? <View style={styles.intro}><Icon name="information-circle" size={18} color={theme.primary} /><Text style={[styles.body, { flex: 1 }]}>{intro}</Text></View> : null}
    {sections.map((section, index) => {
      // Sub-headings ("Sanitation") are small titles inside the card; only real steps are counted and numbered.
      const stepCount = section.steps.filter((step) => !step.sub).length;
      let number = 0;
      return <View key={`${section.title}-${index}`} style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headIcon}><Icon name={sectionIcon(section.title) as IconName} size={17} color="#fff" /></View>
        <Text style={styles.headTitle} numberOfLines={3}>{section.title}</Text>
        {stepCount ? <Text style={styles.count}>{t(stepCount === 1 ? '{n} step' : '{n} steps', { n: stepCount })}</Text> : null}
      </View>
      {section.steps.map((step, i) => step.sub
        ? <Text key={i} style={[styles.subHead, i > 0 && styles.stepDivider]}>{step.text}</Text>
        : <View key={i} style={[styles.step, i > 0 && !section.steps[i - 1].sub && styles.stepDivider]}>
          <View style={styles.num}><Text style={styles.numText}>{(number += 1)}</Text></View>
          <Text style={styles.stepText}>{step.label ? <Text style={styles.stepLabel}>{step.label}: </Text> : null}{step.text}</Text>
        </View>)}
      {section.tables.map((table, i) => <View key={`t${i}`} style={{ marginTop: section.steps.length || i ? 8 : 2 }}><TableRows table={table} /></View>)}
      {section.text ? <View style={section.steps.length || section.tables.length ? { marginTop: 8 } : null}><Paragraphs text={section.text} /></View> : null}
    </View>;
    })}
  </View>;
}
const styles = themed(() => StyleSheet.create({
  wrap: { gap: 10, marginBottom: 4 },
  title: { color: theme.primaryDark, fontFamily: font.bold, fontSize: type.title, lineHeight: lineHeight(type.title), letterSpacing: -0.3 },
  tip: { flexDirection: 'row', gap: 8, backgroundColor: theme.warningSoft, borderRadius: 12, padding: 10, alignItems: 'flex-start' },
  tableRow: { backgroundColor: theme.surfaceAlt, borderRadius: 12, padding: 10, gap: 3 },
  tableTitle: { color: theme.text, fontFamily: font.semibold, fontSize: type.body, lineHeight: lineHeight(type.body) },
  tableCell: { color: theme.text, fontFamily: font.regular, fontSize: type.caption + 1, lineHeight: lineHeight(type.caption + 1) },
  tableHead: { color: theme.muted, fontFamily: font.medium },
  intro: { flexDirection: 'row', gap: 8, backgroundColor: theme.primarySoft, borderRadius: 14, padding: 12 },
  card: { backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.border, padding: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  headIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' },
  headTitle: { flex: 1, color: theme.text, fontFamily: font.bold, fontSize: type.title, lineHeight: lineHeight(type.title) },
  count: { color: theme.muted, fontFamily: font.medium, fontSize: type.caption, backgroundColor: theme.surfaceAlt, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  step: { flexDirection: 'row', gap: 10, paddingVertical: 8, alignItems: 'flex-start' },
  stepDivider: { borderTopWidth: 1, borderTopColor: theme.border },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  numText: { color: theme.primary, fontFamily: font.bold, fontSize: type.caption },
  stepText: { flex: 1, color: theme.text, fontFamily: font.regular, fontSize: type.body, lineHeight: lineHeight(type.body) },
  stepLabel: { fontFamily: font.semibold, color: theme.text },
  subHead: { color: theme.primaryDark, fontFamily: font.semibold, fontSize: type.body, lineHeight: lineHeight(type.body), paddingTop: 10, paddingBottom: 2 },
  body: { color: theme.text, fontFamily: font.regular, fontSize: type.body, lineHeight: lineHeight(type.body), flexShrink: 1 },
  h1: { color: theme.primaryDark, fontFamily: font.bold, letterSpacing: -0.3, fontSize: type.title, lineHeight: lineHeight(type.title), marginTop: 12, marginBottom: 9 },
  h2: { color: theme.primaryDark, fontFamily: font.bold, letterSpacing: -0.3, fontSize: type.title, lineHeight: lineHeight(type.title), marginTop: 12, marginBottom: 7 },
  h3: { color: theme.text, fontSize: type.title, lineHeight: lineHeight(type.title), fontFamily: font.semibold, marginTop: 10 },
  strong: { fontFamily: font.semibold }, list: { marginTop: 5, marginBottom: 10 }, paragraph: { marginBottom: 10 },
  link: { color: theme.primary, textDecorationLine: 'underline' },
}));
