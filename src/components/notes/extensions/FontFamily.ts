// Custom FontFamily extension — fixes CSS quoting for multi-word font names
// The stock @tiptap/extension-font-family renders:  font-family: Alex Brush  (BROKEN)
// This version renders:                             font-family: 'Alex Brush' (CORRECT)

import { Extension } from '@tiptap/core';

export const FontFamily = Extension.create({
  name: 'fontFamily',

  addOptions() {
    return {
      types: ['textStyle'],
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.style.fontFamily?.replace(/['"]+/g, '') || null,
            renderHTML: (attributes: Record<string, string>) => {
              if (!attributes.fontFamily) return {};
              // CRITICAL: wrap font name in quotes for multi-word CSS font-family
              return {
                style: `font-family: '${attributes.fontFamily}'`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontFamily:
        (fontFamily: string) =>
        ({ chain }: { chain: () => any }) => {
          return chain().setMark('textStyle', { fontFamily }).run();
        },
      unsetFontFamily:
        () =>
        ({ chain }: { chain: () => any }) => {
          return chain()
            .setMark('textStyle', { fontFamily: null })
            .removeEmptyTextStyle()
            .run();
        },
    };
  },
});
