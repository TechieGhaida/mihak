import { MARK } from "../brand";

/** A ring with one gap, and a case passing through it. */
export const Mark = () => (
  <svg className="mark" viewBox={MARK.box} aria-hidden="true">
    <path d={MARK.ring} fill="none" stroke="currentColor" strokeWidth="5" />
    <circle {...MARK.dot} fill="var(--dot, #ff4a1c)" />
  </svg>
);
