import { describe, expect, it } from 'vitest';
import {
  centreFree,
  clampCrop,
  coversFrame,
  pictureBox,
  startCrop,
  zoomCrop,
  zoomRange,
} from './image-crop';

describe('image crop', () => {
  it('starts filling the square, keeps the picture inside or covering it, zooms about a point', () => {
    // A wide picture, 2:1.
    const start = startCrop(200, 100);
    expect(start).toEqual({ zoom: 2, x: 0, y: 0 });
    expect(pictureBox(200, 100, start, 100)).toEqual({
      left: -50,
      top: 0,
      width: 200,
      height: 100,
    });
    expect(coversFrame(200, 100, start)).toBe(true);
    // Zoomed out to the whole picture (a wide logo): see-through above and below.
    expect(zoomRange(200, 100, false)).toEqual({ min: 1, max: 8 });
    expect(zoomRange(200, 100, true).min).toBe(2);
    const whole = clampCrop(200, 100, { zoom: 0.5, x: 0, y: 0 }, false);
    expect(whole.zoom).toBe(1);
    expect(coversFrame(200, 100, whole)).toBe(false);
    // Filling: moves only sideways, as far as the picture reaches.
    expect(clampCrop(200, 100, { zoom: 2, x: 3, y: 3 }, false)).toEqual({ zoom: 2, x: 0.5, y: 0 });
    // Smaller than the square: moves within it.
    expect(clampCrop(200, 100, { zoom: 1, x: 3, y: -3 }, false)).toEqual({
      zoom: 1,
      x: 0,
      y: -0.25,
    });
    // Filling, only sideways is free – no line to catch on up and down.
    expect(centreFree(200, 100, 2)).toEqual({ x: 0.5, y: 0 });
    // A round photo may not shrink below filling.
    expect(clampCrop(200, 100, { zoom: 1, x: 0, y: 0 }, true).zoom).toBe(2);
    // Zooming about the right edge keeps that edge's spot of the picture there.
    const zoomed = zoomCrop(200, 100, start, 4, false, { x: 0.5, y: 0 });
    expect(zoomed).toEqual({ zoom: 4, x: -0.5, y: 0 });
  });
});
