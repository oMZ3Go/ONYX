import { social, thanks, request, type SiteCommand } from "./requests";
import { fontIn, payload } from "./intent";
import { siteHelp, type DirectEdit } from "./site-help";
import { asksPrice, noPrice } from "./price-policy";
import type { EditorController } from "../editor/controller";
import { answerFact } from "../catalog/assistant";
import type { Edit, Frame } from "./bridge";
import {
  allowsProviderQuestion,
  language,
  safeText,
  type Language,
  type Decision,
  idea,
} from "./dialog";
import { advice, capability, how, interpretEdit, more, negate, no, yes, type Need } from "./intent";
import { fromSelection, ordinal, resolve, type Plan, type Target } from "./layers";
import { readStudio, understand, type Context } from "./memory";
import { blockedInstruction, normal } from "./policy";
import { colorIn, recall, type Preferences, type Recall } from "./preferences";

export type Conversation = {
  price?: boolean;
  ask?: Recall["ask"];
  missing?: { need: Need; raw: string; token: string };
  choices?: { plans: Plan[]; token: string };
  last?: Target & { edit: Plan["edit"]; revision: number };
  exchange?: { question: string; answer: string };
  hoodTopic?: boolean;
  expiredDelete?: boolean;
  offered?: boolean;
};
export type Turn = {
  lang: Language;
  context: Context;
  praise?: string;
  decision: SiteCommand | Decision | DirectEdit | { kind: "plan"; plan: Plan };
  preferences?: Preferences;
  dialogue: Conversation;
  external?: boolean;
  creative?: boolean;
  private?: boolean;
};
function complete(input: string, pending: NonNullable<Conversation["missing"]>) {
  const q = normal(input),
    { need, raw } = pending;
  if (
    need === "font" &&
    fontIn(q) &&
    q.split(" ").length <= 3 &&
    !/^(?:اجعل|غير|بدل|خلي|set|change|make|write|اكتب) /.test(q)
  )
    return raw + " " + input;
  if (
    need === "text" &&
    !/^(?:delete|remove|undo|add|make|how|what|hi|hello|احذف|ضيف|تراجع|كيف|شو|مرحبا|انس|لون|حرك|كبر|خلي|انا|غير|اكتب|امسح|clear|forget|change)(?: |$)/.test(
      q,
    )
  )
    return "write «" + input + "»";
  if ((need === "ink" || need === "fabric") && colorIn(input) && q.split(" ").length <= 2)
    return raw.replace(/(?:ب?لوني المفضّ?ل|my favou?rite colou?r)/iu, "") + " " + input;
  if (
    (need === "size" || need === "opacity" || need === "angle") &&
    /^\d+(?: (?:درجه|degrees?))?$/.test(q)
  )
    return raw + " " + q + (need === "angle" ? "" : "%");
  if (
    need === "upload" &&
    /^(?:ال)?(?:اول[ي]?|ثانيه?|تانيه?|تالت[ه]?|اخيره?|first|second|third|last|\d+)$/.test(q)
  )
    return raw + " " + input;
  if (need === "motion" && /^(?:ل|لل|عال)?(?:يمين|يسار|فوق|تحت|right|left|up|down)$/.test(q))
    return raw + " " + input;
  if (
    (need === "shape" || need === "sticker") &&
    q.split(" ").length <= 3 &&
    !/^(?:undo|hi|hello|thanks|add|move|make|delete|كيف|شو|مرحبا|تراجع|ضيف|احذف|حرك|كبر|غير|انس|تمام|شكرا)/.test(
      q,
    )
  )
    return raw + " " + input;
}
export function planTurn(
  input: string,
  controller: EditorController,
  frame: Frame,
  prior: Context,
  p: Preferences,
  dialogue: Conversation,
  locale: Language,
  offer?: Edit,
  cycle = 0,
): Turn {
  const lang = p.preferred ?? language(input, prior.lastLanguage ?? locale);
  const ar = lang === "ar";
  const q = normal(input);
  const casual = q
    .replace(/^(?:(?:طيب|يا اونيكس|يلا|لو سمحت|من فضلك|please|can you|could you|ممكن|فيك) )+/, "")
    .replace(/ (?:لو سمحت|please|يا معلم|يا اونيكس)$/, "");
  const context: Context = { ...prior, lastLanguage: lang, action: undefined };
  const next: Conversation = {
    last:
      dialogue.last?.revision === controller.getSnapshot().project.revision
        ? dialogue.last
        : undefined,
  };
  const turn = (decision: Turn["decision"], extra: Partial<Turn> = {}): Turn => ({
    lang,
    context,
    decision,
    dialogue: next,
    ...extra,
  });
  const say = (a: string, b: string, extra?: Partial<Turn>) =>
    turn({ kind: "say", reply: ar ? a : b }, extra);
  const stale = () =>
    say("تغيّر التحديد، أي عنصر بدك نعدّل؟", "The selection changed. Which layer should I edit?");
  const literal =
    !!payload(input) ||
    /^(?:(?:لو سمحت|من فضلك|بدي|ممكن|please|can you|could you) )*(?:اكتب|كتبلي|اكتبلي|write|print|type|حط(?:لي)? نص|ضيف(?:لي)? نص|add text|insert text)(?: |$)/.test(
      q,
    );
  if (!literal && !blockedInstruction(input)) {
    const pricing = asksPrice(input, dialogue.price);
    if (pricing) next.price = true;
    if (!pricing) {
      // Quoting or asking about a command is not permission to execute it.
      if (/^\s*["«“‘'].*["»”’']\s*$/u.test(input) && !dialogue.missing)
        return say("بدك نكتب هالعبارة على التصميم؟", "Would you like that wording on the design?");
      const cheer = social(input);
      if (cheer) {
        const praise = thanks[cycle % thanks.length]![ar ? 0 : 1];
        if (!cheer.command) return turn({ kind: "say", reply: praise }, { dialogue, praise });
        const action = planTurn(
          cheer.command,
          controller,
          frame,
          prior,
          p,
          dialogue,
          locale,
          offer,
          cycle,
        );
        return { ...action, praise };
      }
      const local = request(
        input,
        ar,
        dialogue.ask === "color" ||
          (dialogue.missing?.need === "ink" && !!complete(input, dialogue.missing)),
      );
      if (local?.kind === "guide" && local.target === "pixels") {
        const { project, activeSide, selection } = controller.getSnapshot();
        const obj = project.sides[activeSide].objectsById[selection[activeSide][0] ?? ""];
        if (
          selection[activeSide].length !== 1 ||
          !obj?.visible ||
          obj.locked ||
          !(obj.kind === "image" || obj.kind === "artwork")
        )
          return say(
            "إي، ارفع صورة أو حدّدها، واضغط قلم التعديل ثم «ضبط وتأثيرات» لمعاينة الفلاتر قبل تطبيقها.",
            "Yes. Select or upload an image, then choose Edit → Adjust & Effects to preview filters before applying.",
          );
      }
      if (
        local?.kind === "command" &&
        "color" in local.command &&
        local.command.color === controller.getSnapshot().project.garment.color
      )
        return say("الهودي بهاللون أصلًا.", "The hoodie is already that color.");
      if (local) return turn(local);
      if (
        /[?؟]/.test(input) &&
        colorIn(input) &&
        !advice.test(q) &&
        !/مفضل|favou?rite|prefer|تذكر|remember/.test(q)
      )
        return say(
          "عم تسأل عن لون الهودي ولا لون عنصر بالتصميم؟",
          "Do you mean the hoodie color or a layer color?",
        );
    }
    const help = siteHelp(input, controller, ar);
    if (help && !pricing) return turn(help, { private: true });
    if (pricing) {
      const other = input
        .split(/[,،؟?]|\s+(?:(?:and|also)\s+|و(?=شلون|كيف|بدي|وين|مدد|احفظ))/iu)
        .find(
          (x) =>
            x.trim() &&
            !asksPrice(x) &&
            /كيف|وين|شلون|how|where|upload|save|stretch|مدد|رفع|احفظ|نص|صوره/i.test(x),
        );
      if (other) {
        const mixed = planTurn(other, controller, frame, prior, p, {}, locale, undefined, cycle);
        if (
          mixed.decision.kind === "guide" ||
          mixed.decision.kind === "say" ||
          mixed.decision.kind === "direct"
        )
          return turn(mixed.decision, { private: true });
      }
      if (help?.kind === "guide") return turn(help, { private: true });
      return say(noPrice(true), noPrice(false), { private: true });
    }
  }
  if (
    !literal &&
    !blockedInstruction(input) &&
    !/^(?:make|paint|color|use|change the text|لون|اجعل|حط|غير لون النص)(?: |$)/.test(q)
  ) {
    const memory = recall(input, p, lang, dialogue.ask);
    if (memory) {
      next.ask = memory.ask;
      return turn(
        memory.wipe ? { kind: "clear", scope: "memory" } : { kind: "say", reply: memory.reply },
        {
          private: true,
          preferences: memory.update,
          dialogue: { ask: memory.ask, last: next.last },
        },
      );
    }
  }
  if (!safeText(input) || blockedInstruction(input)) {
    const result = understand(
      input,
      { ...context, preferred: lang },
      readStudio(controller),
      locale,
    );
    return turn(result.decision, { private: true });
  }
  if (!literal && negate.test(q) && !/^(?:بدون ارسال|بدون تذكير|لا قصدي|لا$)/.test(q))
    return say("تمام، بخلي التصميم متل ما هو.", "I’ll leave the design unchanged.");
  if (
    !literal &&
    /^(?:كيف|how|where|why|هل|what).*(?:اضيف|ارفع|احط|ادخل|اضع|ارفق|upload|attach|import).*(?:صورت|صور|ملف|image|photo|picture)/.test(
      q,
    ) &&
    !/خلفيه|background|format|limit|حجم|صيغ/.test(q)
  )
    return turn({ kind: "guide", target: "upload" });
  if (!literal) {
    const hat =
      /(?:^| )(?:ال|هال)?(?:طاقي(?:ه|تك|تي|تكو)|قبع(?:ه|تك|تي)|كبوش(?:ك)?|كابيشون(?:ك)?|كابوش(?:ك)?|هود(?:ك)?|hat|hood|cap|beanie)(?: |$)/.test(
        casual,
      );
    const wear = /^(?:ت?(?:البس|لبس|ارفع|حط|طلع)|put on|put|pull|raise|wear|hood up|hat on)/.test(
      casual,
    );
    const remove =
      /^(?:ت?(?:اشلح|شلح|شيل|انزع|انزل|نزل|اخلع|فك)|take|remove|lower|pull down|hood down|hat off)/.test(
        casual,
      ) || / (?:down|off)$/.test(casual);
    const pronoun =
      dialogue.hoodTopic &&
      /^(?:اشلح|شلح|شيل|ارفع|حط|نزل|اخلع|البس|لبس)(?:ها|ه)|^(?:take it off|put it (?:on|back)|lower it|raise it)$/.test(
        casual,
      );
    if ((hat || pronoun) && (wear || remove) && !how.test(casual)) {
      next.hoodTopic = true;
      return turn({ kind: "hood", up: !remove });
    }
    if (hat && /^(?:هل|شو|وين|لابس|انت|is|are|what|where)/.test(casual)) {
      next.hoodTopic = true;
      return prior.hood
        ? say("الطاقية مرفوعة.", "My hood is up.")
        : say("الطاقية نازلة.", "My hood is down.");
    }
  }
  if (
    !literal &&
    /^(?:شو فيك تعمل|بشو فيك تساعدني|شو بتعرف تعمل|ساعدني|مساعده|شو بتساوي|شو مهمتك|help|can you help me|what do you do|what are your capabilities)$/.test(
      casual,
    )
  ) {
    return say(
      "فيني أضيف عبارة أو رسمة، أعدّل طبقة، أو فرجيك محلّ أي أداة بالاستوديو.",
      "I can add lettering or artwork, edit layers, or show you where a Studio tool is.",
    );
  }
  if (
    !literal &&
    /^(?:شكرا|شكرا الك|يسلمو|يسلم ايديك|تسلم|يعطيك العافيه|مشكور|حلو كتير|عاشت ايدك|كفو|شكرا جزيلا|thanks|thank you|cheers|much appreciated|awesome|great|nice)(?: يا معلم| كتير| a lot| so much| يا اونيكس)?$/.test(
      q,
    )
  )
    return say("أهلين وسهلين!", "Any time!");
  if (!literal && dialogue.choices) {
    const i = ordinal(q, dialogue.choices.plans.length);
    if (i !== undefined && q.split(" ").length <= 3 && !/احذف|غير|حرك|add|move|delete/.test(q)) {
      if (dialogue.choices.token !== frame.token) return stale();
      const plan = dialogue.choices.plans[i];
      if (plan) return turn({ kind: "plan", plan });
    }
  }
  if (dialogue.expiredDelete && yes.test(q))
    return say(
      "انتهى تأكيد الحذف، ما انحذف شي. أي طبقة تقصد؟",
      "Confirmation expired. Nothing was deleted. Which layer did you mean?",
    );
  if (more.test(q) && dialogue.last?.edit.transform) {
    const { side, ids, edit, revision } = dialogue.last;
    if (controller.getSnapshot().project.revision !== revision || side !== frame.activeSide)
      return stale();
    const selected = controller.getSnapshot().selection[side];
    if (
      selected.length &&
      (ids.length !== selected.length || selected.some((id) => !ids.includes(id)))
    )
      return stale();
    const { dx, dy, degrees, percent } = edit.transform!;
    return turn({
      kind: "plan",
      plan: {
        side,
        ids,
        label: "",
        edit: {
          transform: {
            op: "transform",
            dx: Math.sign(dx) * 8,
            dy: Math.sign(dy) * 8,
            degrees: Math.sign(degrees) * 5,
            percent: Math.sign(percent) * 5,
          },
        },
      },
    });
  }
  if (
    offer &&
    ((yes.test(q) && dialogue.offered) ||
      /^(?:طبقها|طبق|نفذ|نفذها|تطبيق|موافق|اي طبقها|apply|apply it|accept|go ahead)$/.test(q))
  )
    return turn({ kind: "accept" });
  if (no.test(q))
    return offer
      ? turn({ kind: "cancel" })
      : say("تمام، ما رح غيّر شي.", "Okay, I’ll leave it as it is.");
  if (!offer && /^(?:طبقها|طبق|نفذها|apply it|apply)$/.test(q))
    return say(
      "لسّا ما في اقتراح جاهز، بدّك فكرة؟",
      "There’s no pending suggestion. Want an idea?",
      { context: { ...context, action: "suggest" } },
    );
  if (yes.test(q) && !offer && prior.action === "suggest")
    return turn({ kind: "suggest", edit: idea(ar, cycle) });
  if (yes.test(q) && dialogue.exchange && /[?؟]$/.test(dialogue.exchange.answer)) {
    const last = normal(dialogue.exchange.answer);
    const art = /تاج|crown/.test(last) ? "crown" : /تنين|dragon/.test(last) ? "dragon" : undefined;
    const c = colorIn(last)?.key;
    if (art)
      return turn({
        kind: "suggest",
        edit: {
          art,
          artSide: /ظهر|ضهر|back/.test(last) ? "back" : "front",
          ...(c === "black" || c === "blue" || c === "white" ? { color: c } : {}),
        },
      });
    return say(
      "خلّينا نكمّل الفكرة. بدّك عبارة أو رسمة؟",
      "Let’s work it out. Lettering or artwork?",
    );
  }
  if (yes.test(q)) return say("تمام.", "Okay.");
  const name = p.name ? " " + p.name : "";
  if (
    /^(?:مرحبا|اهلا|هلا|سلام|يا هلا|اهلين|السلام عليكم|صباح الخير|مسا الخير|مساء الخير|hi|hiya|hey|hello|good morning|good evening)(?: يا| معلم| اونيكس| there| rabbit| صديقي| يا معلم| فيك| والله| buddy)*$/.test(
      q,
    ) &&
    !p.address
  )
    return say("يا هلا" + name + "! شو عبالك نصمّم؟", "Hi" + name + "! What are we designing?");
  if (
    /^(?:مرحبا |اهلا |هلا |hi |hey )?(?:كيفك|شلونك|ازيك|شو اخبارك|كيف الحال|كيف حالك|شو الوضع|how are you|how s it going|what s up)(?: معلم| اليوم| يا| اونيكس| صديقي| شو اخبارك| انت| today| doing| friend| buddy)*$/.test(
      q,
    )
  )
    return say("تمام! شو رأيك نجرّب فكرة جديدة؟", "Doing well! Want a fresh idea?", {
      context: { ...context, action: "suggest" },
    });
  if (
    capability.test(q) ||
    /^(?:هل تستطيع|هل تقدر|هل بامكانك|هل يمكنك|هل ممكن|can you actually|are you able to) /.test(q)
  )
    return say(
      "فيني أضيف نصوص وأشكال وصور مرفوعة وأعدّل الطبقات، والحذف بده تأكيد.",
      "I can add text, shapes and uploaded images, and edit layers. Deletion needs confirmation.",
    );
  if (
    /^(?:شو لون الهودي|ما لون الهودي|ايش لون القماش|لون الهودي هلق|what(?: s| is) (?:the )?(?:hoodie|fabric) colou?r|what colou?r is (?:my |the )?hoodie)(?: الحالي| هلا| هلق| now)?$/.test(
      q,
    )
  ) {
    const c = controller.getSnapshot().project.garment.color ?? "black";
    return say(
      "لون الهودي هلق " + { blue: "أزرق", black: "أسود", white: "أبيض" }[c] + ".",
      "The hoodie is " + c + ".",
    );
  }
  const fact = !literal && answerFact(q, lang);
  const creative =
    advice.test(q) ||
    /من عندك|another version|alternative|different approach|what about|instead|بديل|غير هيك|شو لو|شي تاني|طيب ولو/.test(
      q,
    );
  if (fact && !creative) return turn({ kind: "say", reply: fact });
  if (
    !literal &&
    !creative &&
    /(?:^| )(?:اونيكس|الموسسين|موسسين|founders?)(?: |$)/.test(q) &&
    /^(?:مين|ما |شو|وين|ايش|من |هل |who|when|where|what|how much)/.test(q)
  )
    return say(
      "ما عندي معلومة مؤكّدة عن هالتفصيل بأونيكس.",
      "I don’t have verified ONYX information about that yet.",
    );
  if (
    !literal &&
    !creative &&
    /^(?:شو|ايش|ما |what|which).*(?:محدد|تحديد|selected|selection)/.test(q)
  ) {
    const { selection, project, activeSide } = controller.getSnapshot();
    const targets = selection[activeSide].map((id) => project.sides[activeSide].objectsById[id]!);
    if (!targets.length) return say("ما في عنصر محدّد هلق.", "Nothing is selected.");
    const o = targets[0]!;
    if (targets.length > 1)
      return say(
        "عدد العناصر المحدّدة " + targets.length + ".",
        targets.length + " layers selected.",
      );
    const value = (o.kind === "text" ? o.fill : o.kind === "shape" ? o.fill?.color : "") ?? "";
    const details = [
      o.name,
      ar ? (activeSide === "front" ? "الأمام" : "الظهر") : activeSide,
      value,
      Math.round(o.opacity * 100) + "%",
      o.locked ? (ar ? "مقفل" : "locked") : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return turn({ kind: "say", reply: details }, { private: true });
  }
  const expanded = dialogue.missing && complete(input, dialogue.missing);
  if (expanded && dialogue.missing?.token !== frame.token)
    return dialogue.missing?.need === "font"
      ? say(
          "تغيّر التحديد. على أي نص بدك نطبّق الخط؟",
          "The selection changed. Which text should use that font?",
        )
      : stale();
  const revising =
    !!offer &&
    /^(?:غير (?:الكلمه|العباره)|بدل الكلمه|change (?:the )?word|خليها ع|حطها ع|put it on|move it to)/.test(
      q,
    );
  if (!revising && (literal || (!creative && !how.test(q)))) {
    const parsed = interpretEdit(expanded || input, controller, p, lang);
    if (parsed) {
      if ("decision" in parsed) {
        if (parsed.need) next.missing = { need: parsed.need, raw: input, token: frame.token };
        return turn(parsed.decision);
      }
      const result = resolve(controller, parsed.query, lang, next.last);
      if ("issue" in result) {
        if (result.choices) next.choices = { plans: result.choices, token: frame.token };
        return turn({ kind: "say", reply: result.issue }, { private: true });
      }
      return turn({ kind: "plan", plan: result.plan }, { private: true });
    }
  }
  if (
    how.test(q) &&
    /دائره|دايره|مربع|مثلث|نجمه|قلب|circle|square|triangle|star|heart/.test(q) &&
    /اضيف|ضيف|ارسم|add|draw|create/.test(q)
  )
    return turn({ kind: "guide", target: "shapes" });
  if (
    how.test(q) &&
    /احذف|حذف|امسح|delete|remove (?:a |the )?(?:layer|item|selection)/.test(q) &&
    !/خلفيه|background/.test(q)
  )
    return say(
      "حدّد العنصر من الطبقات، وبعدين اضغط زر الحذف.",
      "Select the item in Layers, then press Delete.",
    );
  if (how.test(q) && /(?:حرك|انقل|move|rotate|لف|دور)/.test(q))
    return say(
      "حدّد العنصر واسحبه لمكانه، أو غيّر موضعه ودورانه من الخصائص.",
      "Select the item and drag it, or adjust position and rotation in Properties.",
    );
  const favorite =
    p.color === "white" || p.color === "blue" || p.color === "black" ? p.color : undefined;
  const local = understand(
    input,
    { ...context, preferred: p.preferred, address: p.address, favorite },
    readStudio(controller),
    locale,
    offer,
    cycle,
  );
  const { decision: d } = local;
  if (local.context.preferred !== p.preferred || local.context.address !== p.address) {
    return turn(d, {
      preferences: { ...p, preferred: local.context.preferred, address: local.context.address },
      private: true,
      lang: local.lang,
    });
  }
  const fallback = () =>
    /tool|اداه/.test(q)
      ? say("أي أداة من أدوات أونيكس تقصد؟", "Which ONYX tool do you mean?")
      : /عدل|تغيير|edit|layer|object|shift|move|resize|تحريك|حرك|كبر|صغر/.test(q)
        ? say("أي عنصر تقصد بالتعديل؟", "Which layer do you mean?")
        : say(
            "ما فهمت قصدك تمام، فيك توضّحلي بكلمتين؟",
            "I didn’t quite follow. Could you rephrase that?",
          );
  if ((creative && !revising) || (d.kind === "say" && d.ask)) {
    const external =
      allowsProviderQuestion(input) &&
      !/(?:\.(?:png|webp|jpe?g)\b|\bnamed\b|اسمها|اسمه )/iu.test(input);
    if (creative) {
      const minimal = /minimal|بسيط|ناعم|مينيمال|هادئ/.test(q + " " + normal(p.style ?? ""));
      const palette = /palette|colou?rs?|الوان|لونين|تناسق/.test(q);
      if (palette) {
        const dark = controller.getSnapshot().project.garment.color !== "white";
        const detail = dark
          ? say(
              "جرّب كتابة عاجية مع خطّ سماوي رفيع، حتى تبرز عالقماش الغامق.",
              "Pair ivory lettering with a thin sky-blue line for contrast on dark fabric.",
            )
          : say(
              "على الأبيض جرّب كتابة كحلية ولمسة برتقالي صغيرة تحتها.",
              "On white, try navy lettering with a small orange accent below it.",
            );
        return { ...detail, external, creative: true };
      }
      const edit: Edit = minimal
        ? { text: ar ? "على مهلي" : "SLOW DOWN", color: favorite ?? "black", textSide: "front" }
        : { ...idea(ar, cycle), ...(favorite && { color: favorite }) };
      return turn({ kind: "suggest", edit }, { external, creative: true });
    }
    return { ...fallback(), external };
  }
  if (how.test(q) && ["selection", "command", "accept"].includes(d.kind)) return fallback();
  if (d.kind === "selection") {
    const result = resolve(controller, { q, edit: fromSelection(d.action) }, lang, next.last);
    return "plan" in result
      ? turn({ kind: "plan", plan: result.plan })
      : turn({ kind: "say", reply: result.issue });
  }
  const updated = { ...local.context };
  delete updated.preferred;
  delete updated.address;
  delete updated.favorite;
  if (d.kind === "command" && "color" in d.command && !/هودي|قماش|hoodie|fabric/.test(q))
    return say("قصدك لون الهودي ولا لون العنصر؟", "The hoodie or a layer?");
  return turn(d, { context: updated });
}
