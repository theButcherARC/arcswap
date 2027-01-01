// Motion tokens, Haroon order 2027-01-01: 9 animation libraries apply.
// Bezier Easing (gre, MIT) se settle curve ek jagah, Motion spring scale
// ek jagah, taake har page ka feel ek jaisa ho. DESIGN.md section 8:
// feedback pointer-down par, settle curve, overshoot nahi.
import BezierEasing from "bezier-easing";

export const SETTLE_POINTS: [number, number, number, number] = [0.32, 0.72, 0, 1];
export const settleEase = BezierEasing(...SETTLE_POINTS);
export const PRESS_POINTS: [number, number, number, number] = [0.23, 1, 0.32, 1];
export const pressEase = BezierEasing(...PRESS_POINTS);

export const springSnappy = { type: "spring", stiffness: 500, damping: 32, mass: 0.6 } as const;
export const springGentle = { type: "spring", stiffness: 260, damping: 26, mass: 0.8 } as const;
export const DUR = { small: 0.15, medium: 0.25, large: 0.4 } as const;
