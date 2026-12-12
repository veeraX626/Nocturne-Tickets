import type { Category } from "./types";

interface Line {
  label: string;
  /** Plural used in sentences: "concerts", "talks". */
  plural: string;
  /** The category's colour, readable on the velvet ground. */
  colour: string;
}

/** Every category has its own colour, used for its dot, chip and accents. */
export const LINES: Record<Category, Line> = {
  concert: { label: "Concert", plural: "concerts", colour: "var(--color-concert)" },
  conference: { label: "Conference", plural: "conferences", colour: "var(--color-conference)" },
  sports: { label: "Sports", plural: "sports", colour: "var(--color-sports)" },
  theatre: { label: "Theatre", plural: "plays", colour: "var(--color-theatre)" },
  workshop: { label: "Workshop", plural: "workshops", colour: "var(--color-workshop)" },
  festival: { label: "Festival", plural: "festivals", colour: "var(--color-festival)" },
};
