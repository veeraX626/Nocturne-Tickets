export type Variant = "primary" | "quiet" | "danger";

export const buttonStyles: Record<Variant, string> = {
  primary: "glow bg-footlight text-on-footlight enabled:hover:bg-footlight-hot [a&]:hover:bg-footlight-hot",
  quiet: "border border-seam bg-stalls/60 text-cream enabled:hover:border-cream/60 enabled:hover:bg-box [a&]:hover:border-cream/60",
  danger: "bg-bad text-velvet enabled:hover:brightness-110",
};

export const buttonBase =
  "press inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-5 font-semibold disabled:cursor-not-allowed disabled:opacity-45";
