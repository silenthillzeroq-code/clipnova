// Store logic tests for dragClipStore
import { describe, it, expect, beforeEach } from 'vitest';
import { useDragClipStore } from '../../store/dragClipStore';

describe('dragClipStore', () => {
  beforeEach(() => {
    useDragClipStore.setState({
      draggedClips: [],
      isDragging: false,
      wasDropped: false,
      mouseX: 0,
      mouseY: 0,
    });
  });

  describe('startDrag', () => {
    it('sets clips, isDragging, and mouse position', () => {
      const clips = [{ id: 'c1', content: 'test', content_type: 'text' }];
      useDragClipStore.getState().startDrag(clips, 100, 200);

      const state = useDragClipStore.getState();
      expect(state.isDragging).toBe(true);
      expect(state.draggedClips).toHaveLength(1);
      expect(state.mouseX).toBe(100);
      expect(state.mouseY).toBe(200);
    });
  });

  describe('updatePosition', () => {
    it('updates mouse coordinates', () => {
      useDragClipStore.getState().startDrag([{ id: '1', content: '', content_type: 'text' }], 0, 0);
      useDragClipStore.getState().updatePosition(50, 75);

      expect(useDragClipStore.getState().mouseX).toBe(50);
      expect(useDragClipStore.getState().mouseY).toBe(75);
    });
  });

  describe('endDrag', () => {
    it('returns dragged clips, clears state, sets wasDropped', () => {
      const clips = [{ id: 'c1', content: 'data', content_type: 'text' }];
      useDragClipStore.getState().startDrag(clips, 10, 20);

      const returned = useDragClipStore.getState().endDrag();

      expect(returned).toHaveLength(1);
      expect(returned[0].id).toBe('c1');

      const state = useDragClipStore.getState();
      expect(state.isDragging).toBe(false);
      expect(state.draggedClips).toHaveLength(0);
      expect(state.wasDropped).toBe(true);
    });
  });

  describe('cancelDrag', () => {
    it('clears state without wasDropped', () => {
      useDragClipStore.getState().startDrag(
        [{ id: '1', content: 'x', content_type: 'text' }],
        0,
        0,
      );
      useDragClipStore.getState().cancelDrag();

      const state = useDragClipStore.getState();
      expect(state.isDragging).toBe(false);
      expect(state.draggedClips).toHaveLength(0);
      expect(state.wasDropped).toBe(false);
    });
  });

  describe('clearDropFlag', () => {
    it('resets wasDropped to false', () => {
      useDragClipStore.getState().startDrag(
        [{ id: '1', content: '', content_type: 'text' }],
        0,
        0,
      );
      useDragClipStore.getState().endDrag();
      expect(useDragClipStore.getState().wasDropped).toBe(true);

      useDragClipStore.getState().clearDropFlag();
      expect(useDragClipStore.getState().wasDropped).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('endDrag with no active drag returns empty', () => {
      const returned = useDragClipStore.getState().endDrag();
      expect(returned).toHaveLength(0);
    });

    it('multiple clips in drag', () => {
      const clips = [
        { id: 'c1', content: 'a', content_type: 'text' },
        { id: 'c2', content: 'b', content_type: 'code' },
        { id: 'c3', content: 'c', content_type: 'link' },
      ];
      useDragClipStore.getState().startDrag(clips, 0, 0);
      expect(useDragClipStore.getState().draggedClips).toHaveLength(3);
    });
  });
});
