import type { EditorController } from "../editor/controller";
import { vectorRegistration } from "../editor/garment-parts";
import { loadTextFont } from "../editor/text-fonts";
import { defaultTextSettings } from "../editor/text-model";
import { createStudioBridge, type Host } from "./bridge";

export function studioBridge(controller: EditorController, busy: () => boolean) {
  const frame = () => {
    const { project, selection, activeSide, editingText, vectorPreview, textAppearance } =
      controller.getSnapshot();
    return {
      activeSide,
      token: JSON.stringify([
        project.id,
        project.revision,
        activeSide,
        selection[activeSide],
        controller.actionEpoch,
      ]),
      busy: !!(busy() || controller.getGesture() || editingText || vectorPreview || textAppearance),
    };
  };
  const host: Host = {
    frame,
    supports(intent) {
      const s = controller.getSnapshot();
      if (intent.kind === "view") return s.view !== intent.view;
      if (intent.kind === "history")
        return intent.action === "undo"
          ? s.undoCount > 0
          : intent.action === "redo" && s.redoCount > 0;
      if (intent.kind !== "edit") return false;
      const e = intent.changes;
      return (
        (!e.color || s.project.garment.registration === vectorRegistration) &&
        (!e.art || e.art === "crown" || e.art === "dragon") &&
        (!e.artSide || !e.textSide || e.artSide === e.textSide) &&
        !e.size &&
        e.bold === undefined &&
        !e.view
      );
    },
    async run(intent, expected) {
      const valid = () => frame().token === expected.token && !frame().busy;
      if (!valid()) return false;
      if (intent.kind === "history" && (intent.action === "undo" || intent.action === "redo")) {
        const previous = controller.getSnapshot().project;
        controller.history(intent.action);
        return controller.getSnapshot().project.revision === previous.revision + 1;
      }
      if (intent.kind === "view") {
        controller.setView(intent.view);
        return controller.getSnapshot().view === intent.view;
      }
      if (intent.kind !== "edit") return false;
      const e = intent.changes;
      const text = e.text
        ? {
            ...defaultTextSettings(/[\u0621-\u064a]/.test(e.text) ? "ar" : "en"),
            text: e.text,
            fill:
              (e.color ?? controller.getSnapshot().project.garment.color) === "white"
                ? "#192d40"
                : "#ffffff",
          }
        : undefined;
      if (text) await loadTextFont(text.fontId, text.style, text.text);
      if (!valid()) return false;
      return controller.applyComposition(e.textSide ?? e.artSide ?? expected.activeSide, {
        text,
        color: e.color,
        art: e.art,
      });
    },
  };
  return createStudioBridge(host);
}
