import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";

import { CloseModal } from "./modalContext";

/** A small centred modal built on <dialog>: focus trap, Escape and backdrop for free. */
export function Modal({
  title,
  role = "dialog",
  onClose,
  children,
}: {
  title: string;
  role?: "dialog" | "alertdialog";
  onClose(): void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useCallback(() => ref.current?.close(), []);

  useEffect(() => {
    const node = ref.current;
    // Open once. No close() in a cleanup: unmounting removes the dialog from
    // the top layer anyway, and close() would fire onClose and unmount it
    // again under StrictMode's double-run effects.
    if (node && !node.open) node.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      role={role}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-3xl bg-paper p-7 text-ink shadow-2xl"
    >
      <h2 id={titleId} className="semi-wide text-2xl font-bold">
        {title}
      </h2>
      <CloseModal.Provider value={close}>{children}</CloseModal.Provider>
    </dialog>
  );
}
