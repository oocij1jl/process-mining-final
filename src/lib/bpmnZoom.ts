/** Presentation-only zoom helpers shared by the BPMN viewer and modeler. */
export interface Box { x: number; y: number; width: number; height: number }
export interface Canvas {
  zoom(level?: number | 'fit-viewport', center?: 'auto'): number;
  viewbox(box?: Box): Box & { inner: Box; outer: Box };
}

/** Below this zoom BPMN task labels are hard to read. */
const READABLE = 0.72;

/**
 * Fit the whole model when it stays legible; otherwise zoom to a readable level
 * (fitting the model height when possible) and start at the left edge, where
 * the process begins. The user pans to the right or presses "Fit".
 */
export function readableFit(canvas: Canvas) {
  const z = canvas.zoom('fit-viewport', 'auto');
  if (z >= READABLE) return;
  const vb = canvas.viewbox();
  const { inner, outer } = vb;
  const zr = Math.max(READABLE, Math.min(0.85, (outer.height - 24) / Math.max(1, inner.height)));
  canvas.viewbox({ x: inner.x - 12, y: inner.y - 12, width: outer.width / zr, height: outer.height / zr });
}

