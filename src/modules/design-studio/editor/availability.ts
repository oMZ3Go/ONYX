// Independent of the stored mapping and the seam renderer.
export const wrapToolsAvailable =
  typeof window !== "undefined" && Reflect.get(window, "ONYX_ENABLE_WRAP_TOOLS") === true;
