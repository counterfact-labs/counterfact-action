export function toInertText(text) {
  return String(text)
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n ]|[\p{C}\p{Zl}\p{Zp}]/gu, char => char === '\n' ? '\n' : char === '\t' ? ' ' : '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replace(/[\\*_[\]()#|~`]/g, '\\$&')
    .replace(/^(\s*)([-+])|^(\s*\d+)\./gm, (_, space, mark, number) => number ? `${number}\\.` : `${space}\\${mark}`)
    .replaceAll('@', '@\u2060').replace(/#(?=\d)/g, '#\u2060')
    .replaceAll('://', ':\u2060//').replace(/www(?=\.)/gi, '$&\u2060')
    .replace(/\b(GH)(?=-\d)/gi, '$1\u2060')
    .replace(/\b[0-9a-f]{7,40}\b/gi, hex => /[a-f]/i.test(hex) && /\d/.test(hex) ? `${hex.slice(0, 6)}\u2060${hex.slice(6)}` : hex)
    .replace(/\n+/g, '\n\n');
}
