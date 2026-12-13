import { createContext, useContext } from "react";

export const CloseModal = createContext<() => void>(() => {});

/** Inside a <Modal>: a function that closes it (and so calls its onClose). */
export const useCloseModal = () => useContext(CloseModal);
