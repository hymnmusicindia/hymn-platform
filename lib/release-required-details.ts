export type RequiredReleaseDetail = { key: string; step: number; message: string; trackIndex?: number; artistName?: string };
export function serverRequiredDetail(issue: { field?: string; message?: string; artistName?: string }): RequiredReleaseDetail {
  const field = issue.field || '';
  const message = issue.message || 'Review the required release information.';
  if (issue.artistName) return { key: 'artist-instagram', step: 1, artistName: issue.artistName, message };
  if (/platform|store/i.test(field)) return { key: 'store-selection', step: 5, message };
  if (/territor|countr/i.test(field)) return { key: 'country-selector', step: 5, message };
  if (/term|legal|consent/i.test(field)) return { key: 'legal-checks', step: 5, message };
  if (/label/i.test(field)) return { key: 'record-label', step: 2, message };
  if (/upc/i.test(field)) return { key: 'existing-upc', step: 3, message };
  if (/original.*date/i.test(field)) return { key: 'original-release-date', step: 2, message };
  const track = field.match(/^tracks\.(\d+)\./);
  if (track) {
    const index = Number(track[1]);
    const suffix = /audio/i.test(field) ? 'audio' : /isrc/i.test(field) ? 'isrc' : /language/i.test(field) ? 'title-language' : /songwriter/i.test(field) ? 'songwriters' : /composer/i.test(field) ? 'composers' : /producer/i.test(field) ? 'producers' : /licen[cs]e/i.test(field) ? 'cover-license' : 'title';
    return { key: `track-${index}-${suffix}`, step: 3, trackIndex: index, message };
  }
  const [key, step] = /cover|artwork/i.test(field) ? ['artwork-upload', 4] : /date/i.test(field) ? ['release-date', 2] : /genre/i.test(field) ? ['genre-picker', 2] : /language/i.test(field) ? ['language', 2] : /cLine|copyright/i.test(field) ? ['copyright-owner', 5] : /pLine|publishing/i.test(field) ? ['publishing-rights', 5] : /licen[cs]e|receipt/i.test(field) ? ['rights-document', 5] : /contenttype|ownership/i.test(field) ? ['content-type', 5] : ['release-title', 2];
  return { key: String(key), step: Number(step), message };
}
