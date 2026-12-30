"use client";
import { showStudioModal } from "../components/use-studio-dialog";
import { StudioIcon } from "../components/studio-icon";
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { LocalizedStudioProps } from "../types";
import type { TextObject } from "./document";
import type { Editor } from "./use-editor";
import { loadTextFont, textFontFamily, textFontReady, verifiedTextFont } from "./text-fonts";
import { availableTextLayout } from "./text-layout";
import { textPaintScale } from "./text-stretch";
import { textSettings, supportsLetterSpacing, textLimits } from "./text-model";
import "./native-text-editor.css";

export function NativeTextEditor({
  host,
  object,
  offset = 0,
  editor,
  copy,
  locale,
}: LocalizedStudioProps & {
  host: RefObject<HTMLDivElement | null>;
  object: TextObject;
  offset?: number;
  editor: Editor;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    composing = useRef(false),
    active = useRef(true);
  const [draft, setDraft] = useState(object.text),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [portal] = useState(() => host.current?.closest(".ds-page") ?? document.body);
  const [area, setArea] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    scale: number;
    sheet: boolean;
  } | null>(null);
  const controller = editor.controller,
    s = textSettings(object),
    labels = copy.textEditing;
  const space = editor.state.project.sides[editor.state.activeSide].space,
    t = object.transform;
  const known = verifiedTextFont(editor.state.project, object.fontId);
  useLayoutEffect(() => {
    active.current = true;
    const el = dialog.current!,
      target = host.current!,
      field = input.current!;
    const oldFocus = document.activeElement;
    const close = showStudioModal(el);
    field.focus({ preventScroll: true });
    const resize = () => {
      const rect = target.getBoundingClientRect(),
        conversion = rect.width / space.width;
      const x = rect.x + t.centerX * conversion,
        y = rect.y + (t.centerY + offset) * (rect.height / space.height);
      const width = t.width * conversion,
        height = t.height * conversion;
      const vv = window.visualViewport,
        available = vv?.height ?? innerHeight,
        screen = vv?.width ?? innerWidth;
      el.style.setProperty("--ds-keyboard-height", available + "px");
      el.style.setProperty("--ds-keyboard-top", (vv?.offsetTop ?? 0) + "px");
      const actions = el.querySelector<HTMLElement>(".ds-native-text-actions")!;
      const bar = actions.getBoundingClientRect(),
        angle = (t.rotationDeg * Math.PI) / 180;
      const halfHeight =
        (Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height) / 2;
      const margin = 8,
        top = vv?.offsetTop ?? 0,
        left = vv?.offsetLeft ?? 0;
      const below = y + halfHeight + margin,
        above = y - halfHeight - margin - bar.height;
      const actionY = below + bar.height <= top + available - margin ? below : above;
      el.style.setProperty(
        "--ds-edit-actions-y",
        Math.min(top + available - bar.height - margin, Math.max(top + margin, actionY)) + "px",
      );
      el.style.setProperty(
        "--ds-edit-actions-x",
        Math.min(
          left + screen - bar.width / 2 - margin,
          Math.max(left + bar.width / 2 + margin, x),
        ) + "px",
      );
      const layout =
        known && textFontReady(object.fontId, object.style, object.text)
          ? availableTextLayout(textSettings(object))
          : null;
      const scale = layout ? conversion * textPaintScale(layout, textSettings(object), t).y : 1;
      setArea({
        x,
        y,
        width,
        height,
        scale,
        sheet:
          !layout ||
          matchMedia("(pointer:coarse)").matches ||
          screen < 700 ||
          width < 104 ||
          object.fontSize * scale < 12 ||
          x < 0 ||
          x > screen ||
          y < 0 ||
          y > available,
      });
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(target);
    observer.observe(el.querySelector(".ds-native-text-actions")!);
    window.visualViewport?.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("scroll", resize);
    window.addEventListener("resize", resize);
    return () => {
      active.current = false;
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("scroll", resize);
      close();
      if (oldFocus instanceof HTMLElement && oldFocus.isConnected)
        oldFocus.focus({ preventScroll: true });
    };
  }, [host, space.width, space.height, t, object, known, offset]);
  const apply = async () => {
    if (composing.current || busy || !draft.trim()) return;
    setBusy(true);
    setError("");
    try {
      if (!known) throw new Error("font");
      await loadTextFont(s.fontId, s.style, draft);
      if (!active.current || controller.getSnapshot().editingText?.id !== object.id) return;
      controller.updateText(object.id, { text: draft });
      controller.cancelTextEdit();
    } catch {
      if (active.current)
        setError(
          !known || !textFontReady(s.fontId, s.style, draft) ? labels.fontError : labels.invalid,
        );
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const sheet = area?.sheet ?? true;
  const style: CSSProperties = {
    fontFamily: known ? textFontFamily(s.fontId) : undefined,
    fontStyle: s.style,
    fontWeight: s.weight,
    fontSize: sheet
      ? Math.min(34, Math.max(16, s.fontSize * 0.4))
      : s.fontSize * (area?.scale ?? 1),
    lineHeight: s.lineHeight,
    textAlign: s.align,
    letterSpacing: supportsLetterSpacing(draft)
      ? s.letterSpacing * (sheet ? 0.4 : (area?.scale ?? 1))
      : 0,
    textDecoration:
      [s.underline ? "underline" : "", s.strike ? "line-through" : ""].join(" ").trim() ||
      undefined,
  };
  if (area && !sheet) {
    const ratio = s.scaleX / s.scaleY;
    Object.assign(style, {
      left: area.x,
      top: area.y,
      width: area.width / ratio,
      height: Math.max(36, area.height),
      transform: `translate(-50%, -50%) rotate(${t.rotationDeg}deg) scale(${t.flipX ? -ratio : ratio},${t.flipY ? -1 : 1})`,
    });
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="ds-native-text-dialog"
      data-sheet={sheet}
      dir={locale === "ar" ? "rtl" : "ltr"}
      aria-labelledby="ds-native-text-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!composing.current) controller.cancelTextEdit();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing || composing.current) return;
        if (e.key === "Escape") {
          e.preventDefault();
          controller.cancelTextEdit();
        }
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void apply();
        }
      }}
    >
      <div className="ds-native-text-card">
        <h2 id="ds-native-text-title">{labels.title}</h2>
        <textarea
          ref={input}
          className="ds-native-text-input"
          dir={s.direction}
          lang={object.language}
          aria-label={labels.content}
          maxLength={textLimits.length}
          value={draft}
          style={style}
          onChange={(e) => setDraft(e.target.value)}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
        />
        <div className="ds-native-text-actions">
          <button type="button" onClick={() => controller.cancelTextEdit()}>
            <StudioIcon name="closePreview" />
            {labels.cancel}
          </button>
          <button type="button" disabled={busy || !draft.trim()} onClick={() => void apply()}>
            <StudioIcon name="check" />
            {busy ? labels.loading : labels.apply}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
    </dialog>,
    portal,
  );
}
