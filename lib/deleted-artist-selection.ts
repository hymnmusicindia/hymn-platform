/** Remove only explicit saved-card selections; credited names remain intact. */
export function withoutDeletedArtist(metadata: unknown, artistId: number): Record<string, unknown> | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const next = { ...metadata as Record<string, unknown> };
  let changed = false;
  for (const key of ['artistProfileIds', 'featuredArtistProfileIds', 'remixerProfileIds']) {
    const ids = next[key];
    if (Array.isArray(ids) && ids.some(id => Number(id) === artistId)) {
      next[key] = ids.filter(id => Number(id) !== artistId);
      changed = true;
    }
  }
  const nested = withoutDeletedArtist(next.metadata, artistId);
  if (nested) { next.metadata = nested; changed = true; }
  return changed ? next : null;
}
