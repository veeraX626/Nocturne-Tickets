import { useEffect, useState } from "react";

/**
 * A scannable QR code for `value`, drawn locally (the token never leaves the
 * page). Dark modules on white with a quiet zone, so door scanners read it
 * even from a dimmed phone screen or a printout.
 */
export function QrCode({ value, label, size = 184, className }: { value: string; label: string; size?: number; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    // SVG: sharp at any size, on screen and on paper.
    // Loaded on first use, so the QR library stays out of the main bundle.
    import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toString(value, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#14090fff", light: "#ffffffff" } }),
      )
      .then((svg) => live && setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [value, size]);

  return (
    <div className={className} style={{ width: size, height: size }}>
      {src ? (
        <img src={src} alt={label} width={size} height={size} className="size-full rounded-xl bg-white" />
      ) : (
        <div role="img" aria-label={label} className="size-full animate-pulse rounded-xl bg-white/80" />
      )}
    </div>
  );
}
