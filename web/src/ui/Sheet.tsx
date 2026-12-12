import { XIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";

import { CloseModal } from "./modalContext";

/** A panel that slides in from the right, over a dimmed page. Used for editing. */
export function Sheet({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useCallback(() => ref.current?.close(), []);

  useEffect(() => {
    // Open once; see Modal for why there is no close() in a cleanup.
    const node = ref.current;
    if (node && !node.open) node.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="sheet-in m-0 ml-auto h-dvh max-h-none w-full max-w-xl overflow-y-auto border-l border-seam bg-stalls p-0 text-cream shadow-2xl"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-seam bg-stalls/90 px-6 py-5 backdrop-blur sm:px-8">
        <h2 id={titleId} className="display text-3xl">
          {title}
        </h2>
        <button type="button" onClick={close} aria-label="Close" className="press grid size-11 cursor-pointer place-items-center rounded-full border border-seam hover:border-cream/60">
          <XIcon className="size-5" aria-hidden />
        </button>
      </header>
      <div className="px-6 py-7 sm:px-8">
        <CloseModal.Provider value={close}>{children}</CloseModal.Provider>
      </div>
    </dialog>
  );
}
