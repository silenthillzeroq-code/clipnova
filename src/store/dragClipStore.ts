// useDragClip.ts — Custom mouse-based drag system (Tauri blocks HTML5 DnD)
import { create } from 'zustand';

interface DraggedClip {
  id: string;
  content: string;
  content_type: string;
}

interface DragClipStore {
  /** The clip(s) currently being dragged */
  draggedClips: DraggedClip[];
  /** Whether a drag is in progress */
  isDragging: boolean;
  /** Set to true after a successful drop (reset by consumers) */
  wasDropped: boolean;
  /** Current mouse position (for ghost) */
  mouseX: number;
  mouseY: number;

  startDrag: (clips: DraggedClip[], x: number, y: number) => void;
  updatePosition: (x: number, y: number) => void;
  endDrag: () => DraggedClip[];
  cancelDrag: () => void;
  clearDropFlag: () => void;
}

export const useDragClipStore = create<DragClipStore>((set, get) => ({
  draggedClips: [],
  isDragging: false,
  wasDropped: false,
  mouseX: 0,
  mouseY: 0,

  startDrag: (clips, x, y) =>
    set({ draggedClips: clips, isDragging: true, mouseX: x, mouseY: y }),

  updatePosition: (x, y) =>
    set({ mouseX: x, mouseY: y }),

  endDrag: () => {
    const clips = get().draggedClips;
    set({ draggedClips: [], isDragging: false, wasDropped: true });
    return clips;
  },

  cancelDrag: () =>
    set({ draggedClips: [], isDragging: false, wasDropped: false }),

  clearDropFlag: () =>
    set({ wasDropped: false }),
}));
