export const chapters = [
  ["الأساسيات", "Basics"],
  ["خيارات العناصر", "Element tools"],
  ["متقدّم", "Advanced"],
] as const;
type Panel =
  | "home"
  | "library"
  | "upload"
  | "text"
  | "shapes"
  | "layers"
  | "edit"
  | "saved"
  | "color"
  | "review";
function step<K extends string>(
  task: K,
  target: string,
  ar: string,
  en: string,
  panel?: Panel,
  touch?: readonly [string, string],
) {
  return { task, target, words: [ar, en] as const, panel, touch };
}
const object = ".ds-object-hit[aria-pressed=true]";
const edit = ".ds-context-toolbar [data-action=pencil],.ds-layer-edit";
const view = "#ds-view-menu",
  options = "#ds-model-options";
const place = [
  step(
    "move",
    object,
    "اسحب الصورة إلى منتصف الصدر ثم اتركها.",
    "Drag the print toward the center of the chest and release.",
    undefined,
    [
      "اسحب الصورة نحو وسط الصدر واتركها عند خط المحاذاة.",
      "Slide the print toward the center of the chest with one finger.",
    ],
  ),
  step(
    "resize",
    ".ds-transform-handle[data-handle=se],.ds-transform-handle[data-handle=ne]",
    "اسحب مقبض الزاوية لتغيير الحجم.",
    "Drag a corner handle to change the size.",
  ),
  step(
    "rotate",
    ".ds-transform-handle[data-handle=rotate]",
    "حرّك المقبض الدائري لتغيير زاوية العنصر.",
    "Drag the round handle to turn the print.",
  ),
];
const inspect = step(
  "edit",
  edit,
  "افتح «تعديل» من زر القلم لتظهر خصائص العنصر.",
  "Use the pencil to open Edit and reveal the properties.",
);
const opacity = step(
  "opacity",
  "[data-exercise=opacity]",
  "خفّف عتامة العنصر إلى ٦٠٪ ثم اضغط إدخال.",
  "Set opacity to 60% and press Enter.",
  "edit",
  [
    "اكتب ٦٠ في حقل العتامة ثم اضغط تم أو المس خارجه.",
    "Set opacity to 60%, then tap Done or outside the field.",
  ],
);
const undo = step(
  "undo",
  ".ds-history button:first-child",
  "تراجع لترى العتامة السابقة.",
  "Use Undo to restore the previous opacity.",
);
const redo = step(
  "redo",
  ".ds-history button:last-child",
  "أعد التعديل وتحقّق من عودة الشفافية.",
  "Use Redo to bring back the transparency.",
);
const duplicate = step(
  "duplicate",
  "[data-action=duplicate]",
  "أنشئ نسخة ثانية من العنصر.",
  "Duplicate the selected print.",
);
const remove = step(
  "remove",
  "[data-action=delete]",
  "احذف النسخة فقط. التصميم الأصلي آمن.",
  "Delete the copy. Your own design is safe.",
);
const addImage = step(
  "image",
  ".ds-upload-drop button,#ds-tool-upload",
  "من هون فيك تضيف صورة من جهازك. خلّينا نجرّب بصورة جاهزة.",
  "Add an image from your device or try our practice picture.",
  "home",
);
const model = step(
  "3d",
  view,
  "اختر 3D من العرض لتفقد القماش.",
  "Open View and choose 3D to inspect the fabric.",
);
const color = step(
  "color",
  "[data-hoodie-color]:not([aria-pressed=true])",
  "اختر لونًا جديدًا للهودي.",
  "Pick a different hoodie color.",
  "color",
);
function lesson<K extends string, S extends ReturnType<typeof step>[]>(
  chapter: number,
  id: K,
  ar: string,
  en: string,
  ...steps: S
) {
  return { chapter, id, title: [ar, en] as const, steps };
}
export const lessons = [
  lesson(
    0,
    "workspace",
    "مساحة التصميم",
    "Workspace",
    step(
      "intro",
      ".ds-garment-image",
      "كل درس على هودي تجريبي. تصميمك يبقى كما تركته.",
      "Try each lesson on a sample hoodie. Your design stays safe.",
    ),
    step(
      "pan",
      ".ds-hand,.ds-mode-toggle",
      "اختر اليد واسحب الهودي. ستتحرّك مساحة العرض فقط.",
      "Use Hand to pan the view without moving a print.",
      undefined,
      [
        "فعّل اليد ثم اسحب الهودي إلى الجانب.",
        "Switch to Hand, then slide the hoodie to one side.",
      ],
    ),
    step(
      "zoom",
      ".ds-zoom button:last-child,#ds-tools-menu",
      "كبّر بعجلة الماوس فوق تفصيل تحب تراه.",
      "Zoom in over a detail with the wheel.",
      undefined,
      ["باعد بين إصبعين لتكبير تفصيل من الهودي.", "Spread two fingers to zoom in on a detail."],
    ),
    step(
      "fit",
      ".ds-fit",
      "اضغط ملاءمة لإعادة الهودي إلى الوسط.",
      "Press Fit to bring the whole hoodie back.",
    ),
  ),
  lesson(
    0,
    "layout",
    "اللوحات واللون",
    "Panels & color",
    step(
      "panel",
      "#ds-desktop-library,#ds-toggle-library",
      "اطوِ مكتبة التصميم أو افتحها من عنوانها.",
      "Collapse or reopen the library from its header.",
      undefined,
      ["من مكتبة التصميم افتح أي أداة لتظهر اللوحة.", "Choose a library tool to open its sheet."],
    ),
    step(
      "layout",
      ".ds-panel-resizer,.ds-sheet-close",
      "اسحب حافة اللوحة لتوسيع مساحة التصميم.",
      "Drag the panel edge to make more room for the hoodie.",
      "home",
      [
        "أغلق اللوحة بلمسة. الدبوس يثبّتها عند الحاجة.",
        "Close the sheet. Use its pin when you want it to stay open.",
      ],
    ),
    color,
    step("back", view, "اختر الخلف من قائمة العرض.", "Choose Back from View."),
    step(
      "both",
      view,
      "اختر الوجهين لمقارنة الأمام والخلف.",
      "Choose Both to compare the two sides.",
    ),
    step("front", view, "ارجع للأمام لإضافة الرسومات.", "Return to Front to place artwork."),
  ),
  lesson(
    0,
    "library",
    "المكتبة والتحديد",
    "Library & selection",
    step(
      "artwork",
      ".ds-library-add",
      "أضف رسمة من المكتبة بعلامة الإضافة.",
      "Use the plus to add a graphic from the library.",
      "library",
    ),
    step(
      "deselect",
      ".ds-stage",
      "انقر على مساحة فارغة لإلغاء التحديد.",
      "Click a blank spot to deselect.",
      undefined,
      ["المس مكانًا فارغًا لإلغاء التحديد.", "Tap a blank spot to deselect."],
    ),
    step(
      "select",
      ".ds-object-hit",
      "حدّد الرسمة من جديد بالضغط عليها.",
      "Select the graphic again.",
    ),
    inspect,
    step(
      "angle",
      ".ds-element-rotation input",
      "اكتب 15 في خانة الزاوية ثم اضغط إدخال لتدوير الرسمة بدقّة.",
      "Set the angle to 15° and press Enter for a precise turn.",
      "edit",
      [
        "اكتب 15 في الزاوية ثم المس «تم» أو خارج الحقل.",
        "Enter 15 for the angle. Tap Done or outside the field.",
      ],
    ),
    step(
      "undo",
      undo.target,
      "تراجع لتعود الرسمة إلى زاويتها الأصلية.",
      "Undo the turn to see the original angle.",
    ),
    step(
      "redo",
      redo.target,
      "أعِد التدوير وتحقّق من ميل الرسمة.",
      "Redo the turn and check the tilt.",
    ),
  ),
  lesson(
    0,
    "save",
    "حفظ وفتح",
    "Save & reopen",
    step(
      "save",
      ".ds-save",
      "احفظ نسخة تدريبية في الذاكرة المؤقتة فقط.",
      "Save a practice copy in temporary memory.",
    ),
    step(
      "open",
      "[data-practice-open]",
      "افتح النسخة من المحفوظات لتكمل عليها.",
      "Reopen the practice copy in Saved.",
      "saved",
    ),
  ),
  lesson(
    1,
    "images",
    "الصور",
    "Images",
    addImage,
    ...place,
    step(
      "edit",
      edit,
      "افتح القلم لضبط ظهور الصورة على القماش.",
      "Open the pencil to adjust how much fabric shows through.",
    ),
    opacity,
    undo,
    redo,
    step(
      "imageTools",
      ".ds-image-edit",
      "غيّر قناع الصورة من «القص والتأثيرات» ثم طبّق التعديل.",
      "Try a crop or mask in Crop & Effects, then apply it.",
      "edit",
    ),
    step(
      "raster",
      ".ds-open-pixels,.ds-remove-background",
      "لتنقيح الصورة استخدم محرر البكسل أو إزالة الخلفية. الأصل يبقى متاحًا.",
      "Use pixel editing or background removal to refine an image. The original stays available.",
      "edit",
    ),
  ),
  lesson(
    1,
    "text",
    "النصوص",
    "Text",
    step(
      "text",
      ".ds-text-library textarea",
      "اكتب كلمة قصيرة وأضفها للهودي.",
      "Type a short word and add it to the hoodie.",
      "text",
    ),
    step("edit", edit, "افتح القلم لتنسيق الكلمة.", "Open the pencil to style the word."),
    step(
      "font",
      ".ds-font-browser",
      "غيّر الخط لتشاهد الفرق على القماش.",
      "Pick another font to see it on the cloth.",
      "edit",
    ),
    step(
      "outline",
      ".ds-no-fill input",
      "فعّل النص المفرّغ ليظهر الإطار فقط.",
      "Enable outline-only text to keep just the stroke.",
      "edit",
    ),
    step(
      "spacing",
      ".ds-draft-layout-fields .ds-type-grid input:not(:disabled),.ds-draft-layout",
      "جرّب تباعد الحروف اللاتينية أو ارتفاع السطر للعربية.",
      "Change tracking for Latin letters or line height for Arabic.",
      "edit",
    ),
    step(
      "stretch",
      ".ds-scale-sliders input,.ds-text-stretch button:nth-of-type(2)",
      "اختر التمدّد ثم غيّر العرض أو الارتفاع.",
      "Select Stretch, then change the width or height.",
      "edit",
    ),
    step(
      "typeTools",
      ".ds-text-emphasis button:nth-child(3)",
      "جرّب التسطير لإبراز الكلمة. ستجد بجواره أدوات السمك والميل.",
      "Toggle underline to emphasize the word. Bold and italic are beside it.",
      "edit",
    ),
  ),
  lesson(
    1,
    "shapes",
    "الأشكال",
    "Shapes",
    step(
      "shape",
      "[data-vector-id=rectangle]",
      "اختر مستطيلًا ثم أضفه.",
      "Choose a rectangle and add it.",
      "shapes",
    ),
    step("edit", edit, "من القلم افتح ألوان الشكل.", "Open the pencil for shape colors."),
    step(
      "ink",
      ".ds-vector-inspector .ds-native-color input,.ds-vector-inspector .ds-ink-palette button",
      "غيّر لون تعبئة الشكل من مربّع اللون.",
      "Change the fill or outline color.",
      "edit",
    ),
    step(
      "geometry",
      ".ds-geometry-handle,.ds-transform-handle",
      "اسحب مقبض الشكل لتغيير أبعاده. بعض الأشكال لها رؤوس قابلة للتعديل.",
      "Reshape with a handle. Some shapes also have editable points.",
    ),
  ),
  lesson(
    1,
    "stickers",
    "الملصقات",
    "Stickers",
    step(
      "sticker",
      ".ds-sticker-card [data-vector-id=afterburn],[data-vector-category=sticker]",
      "اختر الملصقات ثم أضف ملصقًا بألوان قابلة للتعديل.",
      "Open Stickers and add a recolorable sticker.",
      "shapes",
    ),
    step(
      "edit",
      edit,
      "افتح القلم لتظهر ألوان الملصق.",
      "Open the pencil to see the sticker palette.",
    ),
    step(
      "ink",
      ".ds-vector-inspector .ds-native-color input,.ds-vector-inspector .ds-ink-palette button",
      "اختر منطقة في الملصق وبدّل لونها.",
      "Pick a sticker region and change its color.",
      "edit",
    ),
    duplicate,
    remove,
  ),
  lesson(
    1,
    "layers",
    "إدارة الطبقات",
    "Layer controls",
    step(
      "artwork",
      ".ds-library-add",
      "أضف رسمة من المكتبة لنتدرّب على ترتيب الطبقات.",
      "Add library artwork to practice layering.",
      "library",
    ),
    duplicate,
    step(
      "align",
      ".ds-align-actions button:nth-child(2)",
      "حاذِ النسخة مع وسط الهودي.",
      "Align the copy with the horizontal center.",
      "edit",
    ),
    step(
      "covered",
      ".ds-editor-layer:last-child .ds-layer-name,.ds-editor-layer[data-selected=false] .ds-layer-name",
      "اختر الطبقة السفلية من القائمة حتى لو كانت مغطّاة.",
      "Pick the lower layer from the list even when it is covered.",
      "layers",
    ),
    step(
      "order",
      ".ds-editor-layer[data-selected=true] .ds-layer-grip,.ds-layer-grip",
      "اسحب الطبقة إلى أعلى القائمة لتظهر في المقدمة.",
      "Drag the layer higher to bring it forward.",
      "layers",
    ),
    step(
      "rename",
      ".ds-layer-title input,.ds-layer-title button,.ds-layer-title",
      "غيّر اسم الطبقة من عنوان الخصائص واحفظ الاسم.",
      "Rename the layer in the properties heading and confirm.",
      "edit",
    ),
    step(
      "lock",
      "[data-exercise=lock]",
      "اقفل طبقة لمنع تحريكها بالخطأ.",
      "Lock a layer against accidental changes.",
      "layers",
    ),
    step(
      "hide",
      "[data-exercise=visible]",
      "اضغط العين لإخفاء الطبقة.",
      "Use the eye to hide the layer.",
      "layers",
    ),
    step(
      "unhide",
      "[data-exercise=visible][aria-pressed=false],[data-exercise=visible]",
      "أظهر الطبقة بالعين مجددًا.",
      "Use the eye again to reveal it.",
      "layers",
    ),
    step(
      "stack",
      ".ds-editor-layer[data-selected=false] .ds-layer-select,.ds-layer-select",
      "حدّد الطبقتين من مربّعي الاختيار للعمل عليهما معًا.",
      "Use the checkboxes to select both layers together.",
      "layers",
    ),
  ),
  lesson(
    2,
    "surfaces",
    "الطباعة والنقل",
    "Print surfaces",
    step(
      "surface",
      ".ds-part-control .ds-placement-select",
      "من موضع الطباعة اختر أحد الكمّين.",
      "Choose a sleeve in print placement.",
      "edit",
    ),
    step(
      "transfer",
      ".ds-part-control .ds-element-action[aria-haspopup]",
      "انقل نسخة للظهر من أدوات النقل. الانعكاس يبدّل الاتجاه.",
      "Copy to the other side using Transfer. Mirroring reverses direction.",
      "edit",
    ),
    step("back", view, "اعرض الخلف لرؤية موضع الطاقية.", "Choose Back to inspect hood placement."),
    step(
      "hood",
      "#ds-hood-view",
      "أخفِ الطاقية لمراجعة الظهر تحتها.",
      "Hide the hood to expose the covered back.",
    ),
    step(
      "rest",
      "#ds-hood-view",
      "أعد إظهار الطاقية. اختر الطاقية أو باقي الهودي عند الإضافة.",
      "Show the hood again. Choose Hood or Rest when placing a print.",
    ),
  ),
  lesson(
    2,
    "guides",
    "المحاذاة والأدلة",
    "Alignment & guides",
    step(
      "snap",
      ".ds-smart-toggle,#ds-tools-menu",
      "بدّل المحاذاة الذكية لتجربة الالتقاط عند المركز.",
      "Toggle Smart Alignment to try center snapping.",
    ),
    step(
      "guides",
      ".ds-smart-toggle,#ds-tools-menu",
      "شبكة «ترتيب» تساعدك على محاذاة عدّة رسومات.",
      "Use the grid in Arrange to line up several prints.",
      undefined,
      [
        "من أدوات التعديل فعّل الشبكة لتظهر نقاط الالتقاط.",
        "In Editing tools, enable Grid to see the snapping options.",
      ],
    ),
  ),
  lesson(
    2,
    "model",
    "التصميم ثلاثي الأبعاد",
    "Design in 3D",
    model,
    step(
      "orbit",
      ".ds-model canvas",
      "اسحب بالزر الأيمن لتدوير الهودي.",
      "Right-drag to turn the hoodie.",
      undefined,
      [
        "اسحب بإصبع واحد فوق القماش لتدوير الهودي.",
        "Swipe with one finger on plain cloth to rotate.",
      ],
    ),
    step(
      "travel",
      ".ds-model canvas",
      "اسحب القماش بالزر الأيسر. استخدم المسافة فوق الرسومات.",
      "Left-drag the garment. Hold Space to pan over prints.",
      undefined,
      ["حرّك إصبعين معًا لنقل الهودي.", "Move two fingers together to pan the hoodie."],
    ),
    step("fit", ".ds-fit", "أعد الهودي لوضع الملاءمة.", "Use Fit to reset the view."),
    step(
      "move",
      ".ds-cloth-handles [data-grip=move]",
      "اسحب الرسمة مباشرة على القماش.",
      "Drag the print directly on the cloth.",
    ),
    step(
      "resize",
      ".ds-cloth-handles [data-grip=resize]",
      "كبّر الرسمة بمقبض الحجم.",
      "Enlarge the print with its size handle.",
    ),
    step(
      "rotate",
      ".ds-cloth-handles [data-grip=rotate]",
      "دوّر الطباعة بمقبض الدوران.",
      "Use the rotation handle to turn the print.",
    ),
  ),
  lesson(
    2,
    "motion",
    "الحركة والفيزياء",
    "Motion & physics",
    model,
    step(
      "pose",
      options,
      "جرّب وضعية الشمّاعة من خيارات المجسّم.",
      "Choose Hanger in 3D options to check the drape.",
    ),
    step("walk", options, "شغّل المشي وشاهد حركة الكمّين.", "Start Walk and watch the sleeves."),
    step(
      "pause",
      "[data-action=playback]",
      "أوقف المشي مؤقتًا. تحديد رسمة يوقفه أيضًا.",
      "Pause the walk. Selecting ink also freezes it.",
    ),
    step(
      "resume",
      "[data-action=playback]",
      "تابع الحركة من اللحظة نفسها.",
      "Resume from that moment.",
    ),
    step(
      "wave",
      options,
      "اختر التموّج لتقارن حركة القماش.",
      "Choose Wave to compare the cloth movement.",
    ),
    step(
      "stop",
      "[data-action=stop]",
      "أوقف الحركة للعودة إلى الوضعية الثابتة.",
      "Stop playback to restore a still pose.",
    ),
    step(
      "physics",
      options,
      "فعّل الفيزياء لترى كيف يتبع القماش حركة الهودي.",
      "Enable Physics so the fabric follows your movements.",
    ),
    step(
      "2d",
      view,
      "عُد إلى 2D من العرض لتختفي خيارات المجسّم.",
      "Return to 2D in View to put away model tools.",
    ),
  ),
  lesson(
    2,
    "files",
    "الملفات والاسترداد",
    "Files & recovery",
    step(
      "save",
      ".ds-save",
      "احفظ نسخة تدريبية. في المشروع الفعلي يمكن استعادة مسودات الجهاز.",
      "Save a practice copy. Real local drafts can be recovered in Saved.",
    ),
    step(
      "export",
      "[data-practice-export]",
      "صدّر ملف تدريب ‎.ox‎ إلى الذاكرة المؤقتة.",
      "Export a practice .ox into temporary memory.",
      "saved",
    ),
    step(
      "import",
      "[data-practice-import]",
      "أعد فتح ملف التمرين بدون رفعه لخادم.",
      "Import the practice file without a server upload.",
      "saved",
    ),
    step(
      "recovery",
      "[data-practice-recovery]",
      "استعد آخر نسخة محفوظة. في المحرّر تُعرض المسودات المتاحة في المحفوظات.",
      "Restore the last practice save. The real editor lists available drafts in Saved.",
      "saved",
    ),
  ),
  lesson(
    2,
    "review",
    "المراجعة والمقاس",
    "Review & Size",
    step(
      "review",
      ".ds-continue",
      "افتح المراجعة لتفقد الوجهين.",
      "Continue to Review & Size to check both sides.",
    ),
    step(
      "size",
      "[data-size]:not(:disabled)",
      "اختر مقاسًا متاحًا.",
      "Choose an available size.",
      "review",
    ),
    step(
      "quantity",
      "[data-quantity=plus]",
      "زِد عدد القطع لهذا المقاس.",
      "Increase the quantity for this size.",
      "review",
    ),
    step(
      "another",
      ".ds-add-size",
      "اضغط إضافة مقاس ثم اختر مقاسًا ثانيًا.",
      "Use Add size and explicitly choose a second size.",
      "review",
    ),
    step(
      "orderPreview",
      ".ds-review-next",
      "عاين ملخص التدريب. لن يُرسل طلب أو يُحسب سعر.",
      "Preview the practice summary. No order or price will be generated.",
      "review",
    ),
  ),
] as const;
export type Lesson = (typeof lessons)[number];
export type Exercise = Lesson["steps"][number];
export type Task = Exercise["task"];
export const course = lessons.flatMap((lesson, index) =>
  lesson.steps.map((exercise: Exercise, order: number) => ({ lesson, index, exercise, order })),
);
