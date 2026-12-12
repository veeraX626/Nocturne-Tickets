import clsx from "clsx";

import { coverFor } from "@/lib/covers";
import type { EventItem } from "@/lib/types";

/** The event's photograph, filling its frame. Decorative: the name is always written beside it. */
export function CoverImage({
  event,
  sizes = "(min-width: 1280px) 400px, (min-width: 640px) 50vw, 100vw",
  eager = false,
  className,
}: {
  event: Pick<EventItem, "code" | "category">;
  sizes?: string;
  eager?: boolean;
  className?: string;
}) {
  const cover = coverFor(event);
  return (
    <img
      src={cover.src}
      srcSet={cover.srcSet}
      sizes={sizes}
      alt=""
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={clsx("size-full object-cover", className)}
    />
  );
}
