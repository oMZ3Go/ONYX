import { useEffect } from "react";

// Prevent browser navigation even when the drop misses the panel or a modal is open.
// Leave text selections and the editor's pointer-driven gestures alone.
export function useStudioFileDrops() {
  useEffect(() => {
    function guard(event: DragEvent) {
      const transfer = event.dataTransfer;
      if (!transfer?.types.includes("Files")) return;
      event.preventDefault();
      if (event.type === "dragover") transfer.dropEffect = "none";
    }
    window.addEventListener("dragover", guard, true);
    window.addEventListener("drop", guard, true);
    return () => {
      window.removeEventListener("dragover", guard, true);
      window.removeEventListener("drop", guard, true);
    };
  }, []);
}
