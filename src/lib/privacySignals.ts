import type { Clip } from './types';

export function getComposeReferencedClipIds(
  sourceClipId?: string | null,
  pinnedClipIds?: string | null,
): string[] {
  const ids: string[] = [];

  if (sourceClipId) {
    ids.push(sourceClipId);
  }

  if (pinnedClipIds) {
    try {
      const parsed = JSON.parse(pinnedClipIds);
      if (Array.isArray(parsed)) {
        for (const value of parsed) {
          if (typeof value === 'string' && value.trim()) {
            ids.push(value);
          }
        }
      }
    } catch {
      // Ignore malformed pinned clip ids and fall back to source clip only.
    }
  }

  return Array.from(new Set(ids));
}

export function isComposeBlockPrivacySensitive(
  sourceClipId: string | null | undefined,
  pinnedClipIds: string | null | undefined,
  clips: Array<Pick<Clip, 'id' | 'privacy_flag'>>,
): boolean {
  const referencedIds = getComposeReferencedClipIds(sourceClipId, pinnedClipIds);
  if (referencedIds.length === 0) {
    return false;
  }

  const clipMap = new Map(clips.map((clip) => [clip.id, clip.privacy_flag]));

  for (const clipId of referencedIds) {
    if (!clipMap.has(clipId)) {
      return true;
    }

    if (clipMap.get(clipId)) {
      return true;
    }
  }

  return false;
}
