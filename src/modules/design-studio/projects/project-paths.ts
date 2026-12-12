/** Reversible on case-insensitive filesystems, including Windows device names and trailing periods. */
export function elementDirectory(id: string) {
  const encoded = id.replace(
    /[^a-z0-9_-]/g,
    (character) => "~" + character.charCodeAt(0).toString(16).padStart(2, "0"),
  );
  return (
    "elements/" +
    encoded
      .match(/.{1,96}/g)!
      .map((part) => "id-" + part)
      .join("/")
  );
}
export const archiveLimits = {
  entries: 1024,
  bytes: 192 * 1024 ** 2,
  entryBytes: 48 * 1024 ** 2,
  jsonBytes: 4 * 1024 ** 2,
};
