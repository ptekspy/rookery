import type { Square } from '../core/types';

export type DragResult =
  /** The pointer went down and up without travelling: treat as a click on the square. */
  | { readonly kind: 'click'; readonly square: Square }
  /** A piece was dragged and released over `to` (null when released off the board). */
  | { readonly kind: 'drop'; readonly from: Square; readonly to: Square | null };

/**
 * Distinguishes clicks from drags. The board view feeds it pointer events;
 * it holds no DOM references, so the interaction logic is unit-testable.
 */
export class DragTracker {
  private origin: { square: Square; x: number; y: number } | null = null;
  private moved = false;

  /** `threshold` is the distance in pixels the pointer must travel before a press becomes a drag. */
  constructor(private readonly threshold = 5) {}

  get active(): boolean {
    return this.origin !== null;
  }

  /** True once the press has turned into a drag. */
  get dragging(): boolean {
    return this.origin !== null && this.moved;
  }

  get source(): Square | null {
    return this.origin ? this.origin.square : null;
  }

  down(square: Square, x: number, y: number): void {
    this.origin = { square, x, y };
    this.moved = false;
  }

  /** Returns true on the event that turns the press into a drag. */
  move(x: number, y: number): boolean {
    if (!this.origin || this.moved) return false;
    if (Math.hypot(x - this.origin.x, y - this.origin.y) < this.threshold) return false;
    this.moved = true;
    return true;
  }

  /** Finish the gesture. `over` is the square under the pointer at release. */
  up(over: Square | null): DragResult | null {
    const origin = this.origin;
    if (!origin) return null;
    const wasDrag = this.moved;
    this.cancel();
    if (!wasDrag) return { kind: 'click', square: origin.square };
    return { kind: 'drop', from: origin.square, to: over };
  }

  cancel(): void {
    this.origin = null;
    this.moved = false;
  }
}
