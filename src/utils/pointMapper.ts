/** World <-> screen mapping for the 2D front view (POC `w2s` / `s2w` + view state). */
export class PointMapper {
  constructor(
    public s = 70, // pixels per metre
    public ox = 0, // screen x of world origin
    public oy = 0, // screen y of world origin
    public init = false, // view initialised for current canvas size
  ) {}

  w2s = (x: number, y: number): [number, number] => [this.ox + x * this.s, this.oy - y * this.s];

  s2w = (x: number, y: number): [number, number] => [(x - this.ox) / this.s, (this.oy - y) / this.s];

  /** Zoom around a screen point by factor f. */
  zoomAt = (px: number, py: number, f: number): void => {
    this.ox = px - (px - this.ox) * f;
    this.oy = py - (py - this.oy) * f;
    this.s *= f;
  };

  /** Fit the front view to a canvas (POC ED init). */
  fit = (w: number, h: number): void => {
    this.ox = w / 2;
    this.oy = h - 50;
    this.s = Math.min(70, (h - 90) / 5.2);
    this.init = true;
  };
}
