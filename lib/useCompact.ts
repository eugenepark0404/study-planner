import { useSyncExternalStore } from "react";
import { inApp } from "./app";

const query = window.matchMedia("(max-width: 760px)");
const subscribe = (listener: () => void) => {
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/** The phone, which only shows the timer and the statistics. */
export const useCompact = () => useSyncExternalStore(subscribe, () => inApp || query.matches);
