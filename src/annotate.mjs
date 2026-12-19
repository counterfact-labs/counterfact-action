export function annotate(kind, message, write = text => process.stdout.write(text)) {
  const escaped = String(message).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  write(`::${kind}::${escaped}\n`);
}
