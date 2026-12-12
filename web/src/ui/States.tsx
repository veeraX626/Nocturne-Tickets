import { WarningCircleIcon } from "@phosphor-icons/react";

import { Button } from "./Button";

export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-2xl bg-rule/60 motion-reduce:animate-none" />
      ))}
    </div>
  );
}

export function ErrorPanel({ error, onRetry }: { error: Error; onRetry(): void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-4 rounded-3xl bg-bad/8 p-6 sm:flex-row sm:items-center">
      <WarningCircleIcon className="size-8 shrink-0 text-bad" aria-hidden />
      <p className="flex-1 font-medium">{error.message}</p>
      <Button variant="quiet" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
