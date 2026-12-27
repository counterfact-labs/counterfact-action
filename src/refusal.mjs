import { copy, pacificDate, pacificResetTime } from './copy.mjs';

// Classify codes and choose fallback copy once, at the CLI boundary.
export function classifyRefusal(error = {}) {
  const code = error.code ?? 'runs_exhausted';
  const reasons = { daily_run_limit: copy.dailyRunLimit, beta_daily_limit: copy.legacyDailyLimit };
  const dailyLimit = Object.hasOwn(reasons, code);
  const reason = dailyLimit ? reasons[code] : copy.runsExhausted;
  const resetsAt = typeof error.resetsAt === 'string' && Number.isFinite(Date.parse(error.resetsAt)) ? error.resetsAt : null;
  const legacyMessage = reason + (resetsAt ? copy.runsResume(pacificResetTime(resetsAt)) : '');
  // Older servers append a plain URL. Keep their explanation and reset sentence,
  // but omit that suffix rather than posting an escaped, unusable link.
  const serverMessage = typeof error.message === 'string' ? error.message.trim().replace(/\s+See plans: \S+\s*$/, '').trim() : '';
  const message = serverMessage ? serverMessage.replace(/^(This|The)\b/, word => word.toLowerCase()) : legacyMessage;
  return { kind: 'out_of_runs', code, dailyLimit, runsExhausted: code === 'runs_exhausted', message, legacyMessage, legacyWarningMessage: error.message ?? copy.unreadableOutput, resetsAt, planUrl: error.planUrl ?? null };
}

const markerFor = key => `<!-- counterfact-action:refusal:${Buffer.from(key).toString('base64url')} -->`;
const keyOf = marker => Buffer.from(marker.match(/:refusal:([A-Za-z0-9_-]+)/)?.[1] ?? '', 'base64url').toString();
const monthOf = date => { const d = new Date(`${date} UTC`); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
// Nightly daily limits follow the Pacific date; PRs use the server reset when known.
// Missing resets fall back to a Pacific month or day so silence cannot last forever.
export function refusalMarker(outcome, date = null, now = Date.now()) {
  const day = date ?? pacificDate(new Date(now).toISOString());
  const key = outcome.dailyLimit && (date || !outcome.resetsAt) ? `daily:${day}`
    : outcome.resetsAt ? `period:${new Date(outcome.resetsAt).toISOString()}` : `month:${monthOf(day)}`;
  return markerFor(key);
}
export const refusalMarkers = body => [...new Set((body ?? '').match(/<!-- counterfact-action:refusal:[A-Za-z0-9_-]+ -->/g) ?? [])];
export const currentDailyMarkers = (body, date) => refusalMarkers(body).filter(marker => !keyOf(marker).startsWith('daily:') || keyOf(marker) === `daily:${date}`);

// The visible notice precedes agent sections; finding text cannot impersonate it.
export function currentRefusalNotice(body, date, now) {
  const header = (body ?? '').split('<!-- counterfact-agent:')[0];
  const paragraphs = header.split('\n\n');
  const carryNote = notice => notice + (paragraphs.includes(copy.lastCheckNote.trim()) && !notice.includes(copy.lastCheckNote.trim()) ? copy.lastCheckNote : '');
  const daily = paragraphs.find(part => part.startsWith(copy.dailyNotChecked(date)));
  if (daily) return carryNote(daily);
  const found = paragraphs.find(part => part.startsWith(copy.tonightNotChecked) || part.startsWith(copy.legacyTonightNotChecked));
  if (!found) return null;
  const notice = found.startsWith(copy.legacyTonightNotChecked) ? copy.tonightNotChecked + found.slice(copy.legacyTonightNotChecked.length) : found;
  const marker = refusalMarkers(header).filter(marker => !keyOf(marker).startsWith('daily:')).at(-1);
  const key = marker ? keyOf(marker) : '';
  const active = key.startsWith('period:') ? Date.parse(key.slice(7)) > now : key === `month:${monthOf(date)}`;
  return active ? carryNote(notice) : null;
}
