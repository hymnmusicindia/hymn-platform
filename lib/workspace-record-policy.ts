/** Export only explicitly supplied display values; spreadsheet formulas remain text. */
export function csvCell(value: unknown) {
  const text = String(value ?? '');
  return '"' + (/^[\s\u0000-\u001f]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
}

export function workspaceKey(path: string, noun: string, columns: string[]) {
  const text = path + ':' + noun + ':' + columns.join('|');
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return 'records-' + (hash >>> 0).toString(36);
}
