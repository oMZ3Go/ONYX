import { useSyncExternalStore } from "react";
const event = "onyx-entrance-change";
const read = () => document.documentElement.classList.contains("onyx-entering");
function subscribe(update: () => void) {
  document.addEventListener(event, update);
  return () => document.removeEventListener(event, update);
}
export function setEntering(active: boolean) {
  document.documentElement.classList.toggle("onyx-entering", active);
  document.dispatchEvent(new Event(event));
}
export function useEntering() {
  return useSyncExternalStore(subscribe, read, () => false);
}
