import { copy, failureMessage } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { httpsUrl } from './url.mjs';
import { isAnalysisComplete, analysisIncompleteMessage } from './analysis.mjs';
export const MARKER = copy.marker;
export const LATEST_START = '<!-- counterfact-action:latest -->';
export const LATEST_END = '<!-- /counterfact-action:latest -->';
export const MAX_BODY_CHARS = 60_000;
export const codeText = text => String(text ?? '').replaceAll('`', "'").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replaceAll('@', '@\u2060');

export function renderFailure(name, outcome, unreadableMessage = undefined) {
  if (outcome.kind === 'ok' && !isAnalysisComplete(outcome.result)) return failureMessage(analysisIncompleteMessage(outcome.result), toInertText);
  if (outcome.capacityNotice) return outcome.capacityNotice;
  if (outcome.unreadableField) return failureMessage(unreadableMessage ?? copy.resultUnreadable(name, outcome.unreadableField), text => [toInertText(text), outcome.diagnostics ? toInertText(outcome.diagnostics) : null].filter(Boolean).join('\n\n'));
  const cause = outcome.cause ?? (outcome.budgetExhausted ? 'budget' : outcome.kind === 'input' ? 'input' : 'service');
  const prefix = copy.failureCause(toInertText(name), cause);
  const messages = [outcome.message, outcome.diagnostics].filter((text, index, all) => text && all.indexOf(text) === index);
  return [prefix, failureMessage(messages.join('\n\n'), toInertText)].join('\n\n');
}

// Drop file lists first, then finding explanations from the end, then whole findings.
// The omitted count counts affected findings once, even if both parts are removed.
function fit(parts, limit, findingsOnly = false) {
  let input = parts.join('\n\n');
  if (input.length <= limit) return { text: input, omitted: 0 };
  if (!findingsOnly) {
    const files = [...input.matchAll(/(?:\n\n)?<details><summary>Files analyzed \(\d+\)<\/summary>\n[\s\S]*?^<\/details>$|(?:\n\n)?Not analyzed:\n\n(?:`[^\n]*`: [^\n]*(?:\n(?=`)|$))+/gm)];
    for (const block of files.reverse()) {
      input = input.slice(0, block.index) + input.slice(block.index + block[0].length);
      if (input.length <= limit) return { text: input, omitted: 0 };
    }
  }
  const entries = [];
  // Publishing can pass a complete report as one part. Find every list, and
  // preserve the headings, markers, and other prose between those lists.
  const headings = new Set([copy.findingsHeading, copy.newHeading, copy.fixedHeading]);
  const starts = findingsOnly ? [0] : [...input.matchAll(/^(\*\*[^*\n]+\*\*)\n\n?/gm)]
    .filter(match => headings.has(match[1])).map(match => match.index + match[0].length);
  let offset = 0;
  const sections = starts.map(start => {
    // Explanation text can contain blank lines. Accept the old summary too,
    // since an unchanged issue section can still contain the previous layout.
    // New titles contain only inert text and an optional priority label. Raw
    // headings, HTML markers, and prose with code spans end a findings list.
    const re = /(- [^\n]*|(?:\*\*(?:High|Medium|Low)\*\* · )?(?:\\[^\n]|[^\n\\`*<#])*(?:\\\n[^\n]*)*)(\n\n<details><summary>(?:Why|Explanation)<\/summary>[\s\S]*?<\/details>)?(?=\n\n|\n<!--|$)/gy;
    const findings = [];
    const before = input.slice(offset, start);
    let end = start, match;
    re.lastIndex = start;
    while ((match = re.exec(input)) && match[0]) {
      const entry = { block: match[1], explanation: match[2] ?? '', omitted: false, removed: false };
      findings.push(entry); entries.push(entry);
      end = re.lastIndex;
      if (input.slice(end, end + 2) !== '\n\n') break;
      re.lastIndex += 2;
    }
    offset = end;
    return { before, findings };
  });
  const tail = input.slice(offset);
  const omitted = () => entries.filter(e => e.omitted).length;
  const buildBody = () => sections.map(section => {
    const blocks = section.findings.filter(e => !e.removed).map(e => e.block + e.explanation);
    return blocks.length ? section.before + blocks.join('\n\n') : section.before.trimEnd();
  }).join('') + tail;
  const withNotice = body => body + (omitted() ? (body ? '\n\n' : '') + copy.omittedExplanations(omitted()) : '');
  const build = () => withNotice(buildBody());
  let text = build();
  for (let i = entries.length - 1; text.length > limit && i >= 0; i--) {
    if (entries[i].explanation) { entries[i].explanation = ''; entries[i].omitted = true; text = build(); }
  }
  for (let i = entries.length - 1; text.length > limit && i >= 0; i--) {
    entries[i].removed = true; entries[i].omitted = true; text = build();
  }
  // Extremely many agent sections can exceed the cap even without findings.
  // Remove complete trailing sections so the issue's hidden markers stay paired.
  let body = buildBody();
  while (text.length > limit) {
    const last = body.lastIndexOf('<!-- counterfact-agent:');
    if (last >= 0) body = body.slice(0, last).trimEnd();
    else {
      const split = body.lastIndexOf('\n\n');
      if (split < 0) { text = withNotice(body).slice(0, limit); break; }
      body = body.slice(0, split);
    }
    text = withNotice(body);
  }
  return { text, omitted: omitted() };
}
export function fitToLimit(parts, limit = MAX_BODY_CHARS) { return fit(parts, limit).text; }
const PRIORITIES = new Map([['critical', 0], ['high', 0], ['medium', 1], ['low', 2]]);
const priorityOf = finding => PRIORITIES.get(finding.severity) ?? 3;
const PRIORITY_LABELS = [copy.priorityHigh, copy.priorityMedium, copy.priorityLow];
export function renderFindings(findings, budget = MAX_BODY_CHARS) {
  const parts = [...findings].sort((a, b) => priorityOf(a) - priorityOf(b)).map(finding => {
    const lines = [copy.findingLine(toInertText(finding.title).replaceAll('\n', ' '), PRIORITY_LABELS[priorityOf(finding)])];
    if (finding.file) lines.push(copy.findingLocation(codeText(finding.file), finding.line));
    if (typeof finding.ifLeft === 'string' && finding.ifLeft.length) lines.push(copy.findingIfLeft(toInertText(finding.ifLeft).replaceAll('\n', ' ')));
    return lines.join('\\\n') + (finding.explanation == null ? '' : `\n\n${copy.explanationSummary}\n\n${toInertText(finding.explanation)}\n\n</details>`);
  });
  return fit(parts, budget, true);
}
export function renderFiles(result) {
  const parts = [];
  if (result.analyzedFiles !== undefined) {
    parts.push(copy.filesAnalyzedSummary(result.analyzedFiles.length));
    if (result.analyzedFiles.length) parts.push(result.analyzedFiles.map(file => `\`${codeText(file)}\``).join('\n'));
  }
  if (result.omittedFiles?.length) {
    const reasons = new Map([
      ['too-large', copy.fileTooLarge], ['secret', copy.fileSecret], ['not-part-of-agent', copy.fileNotPartOfAgent],
      ['over-budget', copy.fileOverBudget], ['unavailable', copy.fileUnavailable],
    ]);
    parts.push(copy.notAnalyzedHeading, result.omittedFiles.map(file => `\`${codeText(file.path)}\`: ${reasons.get(file.reason) ?? copy.fileUnavailable}`).join('\n'));
  }
  if (result.analyzedFiles !== undefined) parts.push('</details>');
  return parts.join('\n\n');
}
// Remove every copy of the plan URL, with any label or delimiters that only carried it.
function withoutPlanUrl(message, url) {
  // Compare complete, normalized URLs so a different path or query stays intact.
  message = message.replace(/https:\/\/\S+/gi, candidate => {
    for (let end = candidate.length; end > 0; end--) {
      if (httpsUrl(candidate.slice(0, end)) === url) return '\uE000' + candidate.slice(end);
      // Try without prose delimiters, preserving parentheses inside the URL.
      if (!/[.,;!?:)\]}>"']/.test(candidate[end - 1])) break;
    }
    return candidate;
  });
  // Drop what only carried the removed URL: a Markdown label or brackets around it, and a label such as "Choose a plan:" or "at" before it.
  return message
    .replace(/\[[^\]\n]*\]\(\uE000\)/g, '\uE000')
    .replace(/[(<]\uE000[)>]/g, '\uE000')
    .replace(/(?:\s+at|(?:^|(?<=[.!?]))\s*[A-Z][\w ]{0,40}:)\s*\uE000/g, '\uE000')
    .replace(/\s*\uE000/g, '')
    .replace(/\.(?:\s*\.)+/g, '.')
    .replace(/^[\s.,;:!?]+$/, '')
    .trim();
}
/** Plain text for a job annotation, which shows no Markdown: the plan URL appears once. */
export function plainNotChecked(outcome) {
  const url = httpsUrl(outcome.planUrl);
  if (!url) return outcome.message;
  const message = withoutPlanUrl(outcome.message, url);
  const phrase = [...message.matchAll(/\b[Cc]hoose a plan\b\.?/g)].at(-1);
  if (!phrase) return (message ? `${message} ` : '') + copy.planLinkPlain(url);
  return message.slice(0, phrase.index) + phrase[0].replace(/\.$/, '') + `: ${url}` + message.slice(phrase.index + phrase[0].length);
}
export function renderNotChecked(outcome, prefix, legacy = false) {
  const url = httpsUrl(outcome.planUrl);
  let message = legacy ? outcome.legacyMessage : outcome.message;
  if (!url) return prefix + toInertText(message);
  message = withoutPlanUrl(message, url);
  const inert = toInertText(message);
  // Encode Markdown/HTML delimiters so a valid URL cannot inject another link.
  const link = url.replace(/[()<>"'\\]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  // When the message already says "choose a plan", link those words instead of repeating them.
  const phrase = [...inert.matchAll(/\b[Cc]hoose a plan\b/g)].at(-1);
  if (phrase) return prefix + inert.slice(0, phrase.index) + `[${phrase[0]}](${link})` + inert.slice(phrase.index + phrase[0].length);
  return prefix + inert + (message ? copy.planLink : (l => copy.planLink(l).trimStart()))(link);
}
function legacyFailure(name, outcome, comment = false) {
  const message = outcome.kind === 'input' ? copy.cliInputError(name, outcome.message)
    : outcome.unreadableField ? (comment ? copy.resultUnreadableComment : copy.resultUnreadable(name, outcome.unreadableField))
      : outcome.budgetExhausted ? outcome.message : comment ? copy.unavailable : copy.unavailableWarning(name, outcome.message);
  return failureMessage(message, toInertText);
}
export function renderComment({ shortSha, branch, agents, oncePerPeriod = true, failurePosts = true, hasResults = agents.some(agent => agent.outcome.kind === 'ok' || agent.outcome.kind === 'empty'), limit = MAX_BODY_CHARS }) {
  /** @type {string[]} */
  const parts = [MARKER, copy.title];
  const capacity = agents.find(agent => agent.outcome.capacityNotice)?.outcome.capacityNotice;
  if (capacity) parts.push(`${LATEST_START}\n${capacity}\n${LATEST_END}`);
  if (hasResults || !oncePerPeriod) parts.push(copy.checkedCommit(codeText(shortSha)));
  const refused = agents.filter(agent => agent.outcome.kind === 'out_of_runs');
  const linked = new Set();
  for (const agent of agents) {
    const { outcome } = agent;
    if (oncePerPeriod && outcome.kind === 'out_of_runs') continue;
    parts.push(copy.agentHeading(toInertText(agent.name)));
    // Say why an agent was not checked, so a rejected token cannot leave the reply empty.
    if (outcome.kind === 'input') parts.push(failurePosts ? renderFailure(agent.name, outcome) : legacyFailure(agent.name, outcome, true));
    if (outcome.kind === 'empty') parts.push(copy.noFilesToCheck);
    if (outcome.kind === 'service' && !outcome.capacityNotice) parts.push(failurePosts ? renderFailure(agent.name, outcome, copy.resultUnreadableComment) : legacyFailure(agent.name, outcome, true));
    if (!oncePerPeriod && outcome.kind === 'out_of_runs') {
      const planUrl = linked.has(outcome.planUrl) ? null : outcome.planUrl;
      if (planUrl) linked.add(planUrl);
      parts.push(renderNotChecked({ ...outcome, planUrl }, copy.prNotChecked, true));
    }
    if (outcome.kind !== 'ok') continue;
    const r = outcome.result;
    const complete = isAnalysisComplete(r);
    if (!complete) parts.push(renderFailure(agent.name, outcome));
    if (complete && r.analyzedFiles?.length === 0) parts.push(copy.noFilesToCheck);
    else if (r.comparison === 'no_baseline') {
      if (complete) parts.push(copy.noBaseline(codeText(branch)));
      if (r.findings.length || complete) parts.push(copy.findingsHeading + '\n\n' + renderFindings(r.findings, Infinity).text);
    } else if (r.comparison === 'compared') {
      if (r.newFindings.length) parts.push(copy.newHeading + '\n\n' + renderFindings(r.newFindings, Infinity).text);
      else if (complete) parts.push(copy.noNew);
      if (complete && r.fixedFindings.length) parts.push(copy.fixedHeading + '\n\n' + renderFindings(r.fixedFindings, Infinity).text);
      if (agent.staleBaseline) parts.push(copy.staleBaseline(codeText(branch), codeText(agent.staleBaseline.commit.slice(0, 7))));
      if (agent.comparisonUnavailable) parts.push(copy.comparisonUnavailable);
    }
    const files = renderFiles(r);
    if (files) parts.push(files);
  }
  if (oncePerPeriod && refused.length) {
    if (agents.some(agent => ['ok', 'empty', 'service', 'input'].includes(agent.outcome.kind))) for (const agent of refused) parts.push(copy.agentHeading(toInertText(agent.name)));
    parts.push(renderNotChecked(refused[0].outcome, copy.requestedNotChecked));
  }
  return fitToLimit(parts, limit);
}
// When a request checks nothing, the reply keeps the last results and puts this reason above them.
export function uncheckedNotice(agents, failurePosts = true) {
  const lines = [];
  for (const { name, outcome } of agents) {
    if (['service', 'input'].includes(outcome.kind) && !outcome.capacityNotice) lines.push(failurePosts ? renderFailure(name, outcome) : legacyFailure(name, outcome));
  }
  const capacity = agents.find(agent => agent.outcome.capacityNotice)?.outcome.capacityNotice;
  const parts = [...(capacity ? [capacity] : []), ...lines];
  const refused = agents.find(agent => agent.outcome.kind === 'out_of_runs');
  if (refused) parts.push(renderNotChecked(refused.outcome, copy.requestedNotChecked));
  return parts.length ? [...parts, copy.lastCheckNote.trim()].join('\n\n') : null;
}
export const renderNotChangedComment = shortSha => [MARKER, copy.title, copy.notChanged(codeText(shortSha))].join('\n\n');
const configErrorLine = message => copy.requestedNotChecked + toInertText(message.replace(/^[A-Z](?=[a-z])/, letter => letter.toLowerCase()));
export const renderConfigErrorComment = message => [MARKER, copy.title, configErrorLine(message)].join('\n\n');
// The same reason above a reply's earlier results, which the reply keeps.
export const configErrorNotice = message => [configErrorLine(message), copy.lastCheckNote.trim()].join('\n\n');
export const renderForkComment = () => [MARKER, copy.title, copy.fork].join('\n\n');
export const renderNotConnectedComment = connectUrl => [MARKER, copy.title, copy.notConnected(connectUrl)].join('\n\n');
