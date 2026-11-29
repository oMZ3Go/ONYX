import { createRoot } from "react-dom/client";
import en from "../../messages/en.json";
import { fixtureStudioCatalog as catalog } from "../../src/modules/design-studio/catalog/fixtures";
import { createProject } from "../../src/modules/design-studio/state";
import { EditorController } from "../../src/modules/design-studio/editor/controller";
import EditorSurface from "../../src/modules/design-studio/editor/editor-surface";
import { migrateProject } from "../../src/modules/design-studio/editor/migration";
import { parseEditorProject } from "../../src/modules/design-studio/editor/validation";
import { loadTextFont } from "../../src/modules/design-studio/editor/text-fonts";
import { defaultTextSettings } from "../../src/modules/design-studio/editor/text-model";
import { sampleTextRendering } from "./text-rendering-samples";

const seed = document.getElementById("seed")!.textContent;
const controller = new EditorController(
  seed
    ? parseEditorProject(JSON.parse(seed))
    : migrateProject(createProject(catalog.revision, "onyx-hoodie", "hoodie-black"), catalog, {
        id: "reconstruction",
        now: new Date().toISOString(),
      }),
  catalog,
);
const textFixture = new URLSearchParams(location.search).has("text");
async function initialize() {
  if (new URLSearchParams(location.search).has("text-benchmark")) {
    document.getElementById("result")!.textContent = JSON.stringify(await sampleTextRendering());
    return;
  }
  if (!seed && textFixture) {
    const s = {
      ...defaultTextSettings("ar"),
      text: "مُحَمَّد لا ONYX ١٢٣\nطبعة 2026",
      stroke: { color: "#112233", width: 2 },
      shadow: { color: "#114488", opacity: 0.65, offsetX: 7, offsetY: 6, blur: 2 },
    };
    await loadTextFont(s.fontId, s.style, s.text);
    controller.addText("back", s);
    controller.numeric("width", 350);
    controller.numeric("rotationDeg", 16);
    controller.flip("x");
    controller.setOpacity(0.42);
  } else if (!seed) {
    controller.add("back", "crown");
    controller.numeric("width", 162.5);
    controller.numeric("rotationDeg", 17);
  }
  const root = createRoot(document.getElementById("root")!);
  function render() {
    const state = controller.getSnapshot();
    document.getElementById("result")!.textContent = JSON.stringify(state.project);
    root.render(
      <>
        {textFixture && (
          <button
            type="button"
            onClick={() => {
              const id = state.project.sides.back.layerOrder[0]!;
              controller.select("back", [id]);
              controller.beginTextEdit(id);
            }}
          >
            Edit restored text
          </button>
        )}
        <EditorSurface
          editor={{ controller, catalog, state }}
          side="back"
          interactive
          zoom={100}
          maskSrc={catalog.products[0]!.variants[0]!.mockups.back!.originalSrc}
          copy={en.designStudio}
          locale="en"
        />
      </>,
    );
  }
  controller.subscribe(render);
  render();
}
void initialize();
