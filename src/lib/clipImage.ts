import { invoke } from '@tauri-apps/api/core';

export type ClipImageVersionPreference = 'auto' | 'original' | 'edited';

interface ClipImageCandidate {
  command: 'get_image_edited' | 'get_image_original' | 'get_image_thumbnail';
  isEdited: boolean;
}

export interface ResolvedClipImageSource {
  src: string | null;
  isEdited: boolean;
  hasEdited: boolean;
}

export function isImagePayloadUsable(value: string | null | undefined): value is string {
  if (!value) return false;
  if (!value.startsWith('data:image/')) return false;
  const marker = 'base64,';
  const markerIndex = value.indexOf(marker);
  return markerIndex !== -1 && value.length > markerIndex + marker.length;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Image decode failed'));
    image.src = src;
  });
}

async function inspectImagePayloadAlpha(src: string): Promise<{ allTransparent: boolean }> {
  const image = await loadImageElement(src);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (width <= 0 || height <= 0) {
    return { allTransparent: false };
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    return { allTransparent: false };
  }

  context.clearRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);

  const imageData = context.getImageData(0, 0, width, height);
  const pixelCount = imageData.data.length / 4;
  const stride = Math.max(1, Math.floor(pixelCount / 20000));

  for (let index = 0; index < pixelCount; index += stride) {
    if (imageData.data[(index * 4) + 3] !== 0) {
      return { allTransparent: false };
    }
  }

  return { allTransparent: true };
}

function buildClipImageCandidates(
  preference: ClipImageVersionPreference,
  hasEdited: boolean,
): ClipImageCandidate[] {
  if (preference === 'edited') {
    return hasEdited
      ? [
          { command: 'get_image_edited', isEdited: true },
          { command: 'get_image_original', isEdited: false },
          { command: 'get_image_thumbnail', isEdited: false },
        ]
      : [
          { command: 'get_image_original', isEdited: false },
          { command: 'get_image_thumbnail', isEdited: false },
        ];
  }

  if (preference === 'original') {
    return [
      { command: 'get_image_original', isEdited: false },
      { command: 'get_image_thumbnail', isEdited: false },
    ];
  }

  return hasEdited
    ? [
        { command: 'get_image_edited', isEdited: true },
        { command: 'get_image_original', isEdited: false },
        { command: 'get_image_thumbnail', isEdited: false },
      ]
    : [
        { command: 'get_image_original', isEdited: false },
        { command: 'get_image_thumbnail', isEdited: false },
      ];
}

export async function resolveClipImageSource(
  clipId: string,
  preference: ClipImageVersionPreference = 'auto',
): Promise<ResolvedClipImageSource> {
  let hasEdited = false;
  try {
    hasEdited = await invoke<boolean>('has_edited_image', { id: clipId });
  } catch {
    hasEdited = false;
  }

  const candidates = buildClipImageCandidates(preference, hasEdited);
  let transparentFallback: { src: string; isEdited: boolean } | null = null;

  for (const candidate of candidates) {
    try {
      const src = await invoke<string>(candidate.command, { id: clipId });
      if (!isImagePayloadUsable(src)) {
        continue;
      }

      let allTransparent = false;
      try {
        const inspection = await inspectImagePayloadAlpha(src);
        allTransparent = inspection.allTransparent;
      } catch {
        allTransparent = false;
      }

      if (!allTransparent) {
        return {
          src,
          isEdited: candidate.isEdited,
          hasEdited,
        };
      }

      transparentFallback ??= { src, isEdited: candidate.isEdited };
    } catch {
      continue;
    }
  }

  return {
    src: transparentFallback?.src ?? null,
    isEdited: transparentFallback?.isEdited ?? false,
    hasEdited,
  };
}
