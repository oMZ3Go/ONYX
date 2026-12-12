import { releaseOriginal } from "../editor/decoded-image";

// Only the installed Studio controller owns these object URLs. Offscreen jobs
// receive their own Blob map and never switch the resources of the live editor.
let active: ReadonlyMap<string, Blob> = new Map();
const urls = new Map<string, string>();

export function installResources(next: ReadonlyMap<string, Blob>) {
  for (const url of urls.values()) {
    releaseOriginal(url);
    URL.revokeObjectURL(url);
  }
  urls.clear();
  active = next;
}
export function activeResources() {
  return active;
}
export function embeddedURL(path: string) {
  const file = active.get(path);
  if (!file) return undefined;
  let url = urls.get(path);
  if (!url) {
    url = URL.createObjectURL(file);
    urls.set(path, url);
  }
  return url;
}
