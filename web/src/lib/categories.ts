import type { Category } from "./types";

interface Line {
  label: string;
  /** Plural used in sentences: "concerts", "talks". */
  plural: string;
  /** Bright colour for drawing lines and dots. */
  line: string;
  /** Deeper shade that keeps 4.5:1 contrast as text on white. */
  ink: string;
}

/** Every category is a line on the night map, with its own colour. */
export const LINES: Record<Category, Line> = {
  concert: { label: "Concert", plural: "concerts", line: "var(--color-concert)", ink: "var(--color-concert-ink)" },
  conference: { label: "Conference", plural: "conferences", line: "var(--color-conference)", ink: "var(--color-conference-ink)" },
  sports: { label: "Sports", plural: "sports", line: "var(--color-sports)", ink: "var(--color-sports-ink)" },
  theatre: { label: "Theatre", plural: "plays", line: "var(--color-theatre)", ink: "var(--color-theatre-ink)" },
  workshop: { label: "Workshop", plural: "workshops", line: "var(--color-workshop)", ink: "var(--color-workshop-ink)" },
  festival: { label: "Festival", plural: "festivals", line: "var(--color-festival)", ink: "var(--color-festival-ink)" },
};
