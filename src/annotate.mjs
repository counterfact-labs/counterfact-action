/** Writes a workflow annotation, or with kind 'log' a plain job log line that needs no step debug logging. */
export function annotate(kind, message, write = text => process.stdout.write(text)) {
  const escaped = String(message).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  write(kind === 'log' ? `${escaped.replaceAll('::', '%3A%3A')}\n` : `::${kind}::${escaped}\n`);
}
// Each field must have the shape of what it names, so a token, path, or message text cannot pass.
const SHAPE = {
  step: /^[a-z_]{1,32}$/,
  name: /^[A-Z][A-Za-z]{0,39}$/,
  code: /^(?:[A-Z][A-Z0-9_]{0,39}|[A-Z][A-Za-z]{0,39})$/,
  at: /^[a-z]+\.mjs:\d{1,6}$/,
};
/** For a plain log line: where the Action stopped, as step, error class, codes, and source line, never an error's message. */
export function failureDetail(step, error, extra = {}) {
  const at = /\/src\/([a-z]+\.mjs:\d+):\d+\)?$/m.exec(error instanceof Error ? error.stack ?? '' : '')?.[1];
  const fields = { step, name: error instanceof Error ? error.name : undefined, status: error?.status, code: error?.code, at, ...extra };
  return `Counterfact failure detail: ${Object.entries(fields).filter(([key, value]) => Number.isInteger(value) || (typeof value === 'string' && SHAPE[key]?.test(value))).map(([key, value]) => `${key}=${value}`).join(' ')}`;
}
