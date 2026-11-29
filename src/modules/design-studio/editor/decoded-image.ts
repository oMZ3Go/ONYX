const originals = new Map<string, Promise<HTMLImageElement>>();
export function releaseOriginal(src: string) {
  originals.delete(src);
}
/** Cache decoded originals only, never an object-sized or transformed bitmap. */
export function decodeOriginal(src: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  let promise = originals.get(src);
  if (!promise) {
    const image = new window.Image();
    image.decoding = "async";
    const abort = () => image.removeAttribute("src");
    signal?.throwIfAborted();
    signal?.addEventListener("abort", abort, { once: true });
    image.src = src;
    promise = image
      .decode()
      .then(() => image)
      .catch((error: unknown) => {
        originals.delete(src);
        throw error;
      })
      .finally(() => signal?.removeEventListener("abort", abort));
    originals.set(src, promise);
  }
  return promise;
}
