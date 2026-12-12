import { WarningCircleIcon } from "@phosphor-icons/react";

import { Button } from "./Button";

export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-3">
          <div className="aspect-[16/10] animate-pulse rounded-2xl bg-stalls motion-reduce:animate-none" />
          <div className="h-6 w-3/4 animate-pulse rounded bg-stalls motion-reduce:animate-none" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-stalls motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

export function ErrorPanel({ error, onRetry }: { error: Error; onRetry(): void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-4 rounded-2xl border border-bad/40 bg-bad/10 p-6 sm:flex-row sm:items-center">
      <WarningCircleIcon className="size-8 shrink-0 text-bad" aria-hidden />
      <p className="flex-1 font-medium">{error.message}</p>
      <Button variant="quiet" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
