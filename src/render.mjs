import { copy } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { httpsUrl } from './cli.mjs';
export const MARKER = copy.marker;
export const MAX_BODY_CHARS = 60_000;
export const codeText = text => String(text ?? '').replaceAll('`', "'").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replaceAll('@', '@\u2060');

// Each finding is a unit. Remove explanations from the end, then finding lines.
// The omitted count counts affected findings once, even if both parts are removed.
function fit(parts, limit) {
  const input = parts.join('\n\n');
  const entries = [];
  const re = /^- [^\n]*(?:\n\n<details><summary>Explanation<\/summary>[\s\S]*?<\/details>)?/gm;
  let offset = 0;
  for (const m of input.matchAll(re)) {
    const [line, ...rest] = m[0].split('\n\n<details>');
    entries.push({ before: input.slice(offset, m.index), line, explanation: rest.length ? '\n\n<details>' + rest.join('\n\n<details>') : '', omitted: false });
    offset = m.index + m[0].length;
  }
  const tail = input.slice(offset);
  const omitted = () => entries.filter(e => e.omitted).length;
  const build = () => entries.map(e => e.before + e.line + e.explanation).join('') + tail + (omitted() ? '\n\n' + copy.omittedExplanations(omitted()) : '');
  let text = build();
  for (let i = entries.length - 1; text.length > limit && i >= 0; i--) {
    if (entries[i].explanation) { entries[i].explanation = ''; entries[i].omitted = true; text = build(); }
  }
  for (let i = entries.length - 1; text.length > limit && i >= 0; i--) {
    entries[i].line = ''; entries[i].omitted = true; text = build();
  }
  // Extremely many agent sections can exceed the cap even without findings.
  // Remove complete trailing sections so the issue's hidden markers stay paired.
  while (text.length > limit) {
    const last = text.lastIndexOf('<!-- counterfact-agent:');
    if (last >= 0) { text = text.slice(0, last).trimEnd(); continue; }
    const split = text.lastIndexOf('\n\n');
    if (split < 0) { text = text.slice(0, limit); break; }
    text = text.slice(0, split);
  }
  return { text, omitted: omitted() };
}
export function fitToLimit(parts, limit = MAX_BODY_CHARS) { return fit(parts, limit).text; }
export function renderFindings(findings, budget = MAX_BODY_CHARS) {
  const parts = findings.map(finding => {
    const line = copy.findingLine(toInertText(finding.title).replaceAll('\n', ' '), finding.file == null ? null : codeText(finding.file), finding.line);
    return line + (finding.explanation == null ? '' : `\n\n${copy.explanationSummary}\n\n${toInertText(finding.explanation)}\n\n</details>`);
  });
  // Findings need contiguous list lines before their optional details block.
  return fit(parts, budget);
}
export function renderNotChecked(outcome, prefix, legacy = false) {
  const url = httpsUrl(outcome.planUrl);
  let message = legacy ? outcome.legacyMessage : outcome.message;
  // Compare complete, normalized URLs so a different path or query stays intact.
  if (url) message = message.replace(/https:\/\/\S+/gi, candidate => {
    for (let end = candidate.length; end > 0; end--) {
      if (httpsUrl(candidate.slice(0, end)) === url) return '\uE000' + candidate.slice(end);
      // Try without prose delimiters, preserving parentheses inside the URL.
      if (!/[.,;!?:)\]}>"']/.test(candidate[end - 1])) break;
    }
    return candidate;
  });
  // Drop what only carried the removed URL: a Markdown label or brackets around it, and a label such as "Choose a plan:" or "at" before it.
  if (url) message = message
    .replace(/\[[^\]\n]*\]\(\uE000\)/g, '\uE000')
    .replace(/[(<]\uE000[)>]/g, '\uE000')
    .replace(/(?:\s+at|(?:^|(?<=[.!?]))\s*[A-Z][\w ]{0,40}:)\s*\uE000/g, '\uE000')
    .replace(/\s*\uE000/g, '')
    .replace(/\.(?:\s*\.)+/g, '.')
    .replace(/^[\s.,;:!?]+$/, '')
    .trim();
  let text = prefix + toInertText(message);
  // Encode Markdown/HTML delimiters so a valid URL cannot inject another link.
  if (url) text += (message ? copy.planLink : (link => copy.planLink(link).trimStart()))(url.replace(/[()<>"'\\]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()));
  return text;
}
export function renderComment({ shortSha, branch, agents, oncePerPeriod = true, hasResults = agents.some(agent => agent.outcome.kind === 'ok'), limit = MAX_BODY_CHARS }) {
  /** @type {string[]} */
  const parts = [MARKER, copy.title];
  if (hasResults || !oncePerPeriod) parts.push(copy.checkedCommit(codeText(shortSha)));
  const refused = agents.filter(agent => agent.outcome.kind === 'out_of_runs');
  const linked = new Set();
  for (const agent of agents) {
    const { outcome } = agent;
    if (outcome.kind === 'input' || (oncePerPeriod && outcome.kind === 'out_of_runs')) continue;
    parts.push(copy.agentHeading(toInertText(agent.name)));
    if (outcome.kind === 'service') parts.push(copy.unavailable);
    if (!oncePerPeriod && outcome.kind === 'out_of_runs') {
      const planUrl = linked.has(outcome.planUrl) ? null : outcome.planUrl;
      if (planUrl) linked.add(planUrl);
      parts.push(renderNotChecked({ ...outcome, planUrl }, copy.prNotChecked, true));
    }
    if (outcome.kind !== 'ok') continue;
    const r = outcome.result;
    if (r.comparison === 'no_baseline') {
      parts.push(copy.noBaseline(codeText(branch)), copy.findingsHeading + '\n' + renderFindings(r.findings, Infinity).text);
    } else if (r.comparison === 'compared') {
      parts.push(r.newFindings.length ? copy.newHeading + '\n' + renderFindings(r.newFindings, Infinity).text : copy.noNew);
      if (r.fixedFindings.length) parts.push(copy.fixedHeading + '\n' + renderFindings(r.fixedFindings, Infinity).text);
      if (agent.staleBaseline) parts.push(copy.staleBaseline(codeText(branch), codeText(agent.staleBaseline.commit.slice(0, 7))));
    }
  }
  if (oncePerPeriod && refused.length) {
    if (agents.some(agent => agent.outcome.kind === 'ok' || agent.outcome.kind === 'service')) for (const agent of refused) parts.push(copy.agentHeading(toInertText(agent.name)));
    parts.push(renderNotChecked(refused[0].outcome, copy.requestedNotChecked));
  }
  return fitToLimit(parts, limit);
}
export const renderNotChangedComment = shortSha => [MARKER, copy.title, copy.notChanged(codeText(shortSha))].join('\n\n');
export const renderForkComment = () => [MARKER, copy.title, copy.fork].join('\n\n');
export const renderNotConnectedComment = connectUrl => [MARKER, copy.title, copy.notConnected(connectUrl)].join('\n\n');
