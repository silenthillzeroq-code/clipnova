import type { Clip } from './types';

export interface CardSpan {
  colSpan: number;
  rowSpan: number;
  classes: string[];
}

export function getCardSpan(clip: Clip): CardSpan {
  const classes: string[] = [];
  let colSpan = 3;
  let rowSpan = 1;

  if (clip.content_type === 'image') {
    const w = clip.image_width ?? 1;
    const h = clip.image_height ?? 1;
    const aspect = w / h;

    if (aspect > 1.5) {
      colSpan = 6;
      classes.push('cn-clip-wrapper--wide');
    } else if (aspect < 0.7) {
      colSpan = 3;
      rowSpan = 2;
      classes.push('cn-clip-wrapper--half', 'cn-clip-wrapper--tall');
    } else {
      colSpan = 3;
      classes.push('cn-clip-wrapper--half');
    }
  } else if (clip.content_type === 'text') {
    const len = clip.content.length;
    if (len > 200) {
      colSpan = 6;
      classes.push('cn-clip-wrapper--wide');
    } else if (len > 30) {
      colSpan = 3;
      classes.push('cn-clip-wrapper--half');
    } else {
      colSpan = 2;
      classes.push('cn-clip-wrapper--narrow');
    }
  } else if (clip.content_type === 'code') {
    colSpan = 3;
    classes.push('cn-clip-wrapper--half');
  } else if (clip.content_type === 'link') {
    colSpan = 2;
    classes.push('cn-clip-wrapper--narrow');
  } else {
    colSpan = 3;
    classes.push('cn-clip-wrapper--half');
  }

  if (clip.content_type === 'text' && clip.content.length > 80) {
    classes.push('cn-clip-wrapper--long-text');
  }

  return { colSpan, rowSpan, classes };
}

export function getEstimatedHeight(clip: Clip): number {
  if (clip.content_type === 'image') return 200;
  if (clip.content_type === 'code') return 160;
  if (clip.content.length > 200) return 140;
  if (clip.content.length > 30) return 100;
  return 72;
}

export function groupByTimeWindow(clips: Clip[], windowMs: number): Clip[][] {
  if (clips.length === 0) return [];

  const groups: Clip[][] = [];
  let currentGroup: Clip[] = [clips[0]];
  let windowStart = new Date(clips[0].created_at).getTime();

  for (let i = 1; i < clips.length; i++) {
    const ts = new Date(clips[i].created_at).getTime();
    if (Math.abs(ts - windowStart) <= windowMs) {
      currentGroup.push(clips[i]);
    } else {
      groups.push(currentGroup);
      currentGroup = [clips[i]];
      windowStart = ts;
    }
  }
  groups.push(currentGroup);

  return groups;
}

export function layoutClips(clips: Clip[]): Clip[] {
  const groups = groupByTimeWindow(clips, 5 * 60 * 1000);

  return groups.flatMap((group) => {
    const images = group.filter((c) => c.content_type === 'image');
    const others = group.filter((c) => c.content_type !== 'image');
    return [...images, ...others];
  });
}

/**
 * Distribute clips into two columns (masonry style).
 * Each clip goes into whichever column is currently shorter.
 * Result: snake-like fill order, no vertical gaps.
 */
export function masonryColumns(clips: Clip[]): [Clip[], Clip[]] {
  const left: Clip[] = [];
  const right: Clip[] = [];
  let leftH = 0;
  let rightH = 0;

  for (const clip of clips) {
    const h = getEstimatedHeight(clip);
    if (leftH <= rightH) {
      left.push(clip);
      leftH += h;
    } else {
      right.push(clip);
      rightH += h;
    }
  }

  return [left, right];
}
