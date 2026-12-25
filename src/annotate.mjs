export function annotate(kind, message, write = text => process.stdout.write(text)) {
  const escaped = String(message).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  write(`::${kind}::${escaped}\n`);
}
const CODE = /^[A-Za-z0-9_.:-]{1,64}$/;
/** For a debug annotation: where the Action stopped, as step, error class, codes, and source line, never an error's message. */
export function failureDetail(step, error, extra = {}) {
  const at = /\/src\/([a-z]+\.mjs:\d+):\d+\)?$/m.exec(error instanceof Error ? error.stack ?? '' : '')?.[1];
  const fields = { step, name: error instanceof Error ? error.name : undefined, status: error?.status, code: error?.code, at, ...extra };
  return `Counterfact failure detail: ${Object.entries(fields).filter(([, value]) => Number.isFinite(value) || (typeof value === 'string' && CODE.test(value))).map(([key, value]) => `${key}=${value}`).join(' ')}`;
}
