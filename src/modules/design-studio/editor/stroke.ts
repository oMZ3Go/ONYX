export const alignments = ["inner", "center", "outer"] as const;
export type StrokeAlignment = (typeof alignments)[number];
export function isAlignment(value: unknown): value is StrokeAlignment {
  return alignments.some((item) => item === value);
}
