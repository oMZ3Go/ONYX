import { unsafeAmount, noPrice } from "./price-policy";
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { StudioIcon } from "../components/studio-icon";
import type { Line } from "./memory";
import { pauseReply, pauseDuration, type Cooldown } from "./policy";

// Use a single, complete text node for Arabic joining and one live announcement.
const Message = memo(function Message({ line, ar }: { line: Line; ar: boolean }) {
  return (
    <p dir="auto" data-user={line.user}>
      {unsafeAmount(line.body)
        ? line.user
          ? ar
            ? "استفسار خاص"
            : "Private question"
          : noPrice(ar)
        : line.body}
    </p>
  );
});

type Props = {
  lines: Line[];
  thinking: boolean;

  ar: boolean;
  prompt: string;
  children?: ReactNode;
};
export function MessageLog({ lines, thinking, ar, prompt, children }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const position = useRef(0);
  const [away, setAway] = useState(false);

  const jump = () => {
    follow.current = true;
    setAway(false);
    if (node.current) {
      node.current.scrollTop = node.current.scrollHeight;
      position.current = node.current.scrollTop;
    }
  };
  useLayoutEffect(() => {
    const el = node.current!;
    function track() {
      if (follow.current) {
        el.scrollTop = el.scrollHeight;
        position.current = el.scrollTop;
      }
    }
    const resize = new ResizeObserver(track);
    resize.observe(el);
    track();
    return () => resize.disconnect();
  }, [lines, thinking, children]);

  return (
    <>
      <div
        className="ds-chat-log"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        ref={node}
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          // A moving sheet can reduce clientHeight between writing scrollTop and
          // receiving the scroll event. Only an upward scroll opts out of follow.
          const near = el.scrollHeight - el.scrollTop - el.clientHeight < 38;
          if (near || el.scrollTop < position.current - 1) follow.current = near;
          position.current = el.scrollTop;
          setAway(!follow.current);
        }}
      >
        {lines.length < 48 && <p>{prompt}</p>}
        {lines.map((line) => (
          <Message ar={ar} line={line} key={line.id} />
        ))}
        {children}
        {thinking && (
          <span className="ds-chat-thinking" role="status" aria-label={ar ? "عم فكّر" : "Thinking"}>
            <i />
            <i />
            <i />
          </span>
        )}
      </div>
      {away && (
        <button
          type="button"
          className="ds-chat-latest"
          onClick={jump}
          aria-label={ar ? "آخر رسالة" : "Latest message"}
        >
          <StudioIcon name="latestMessage" />
        </button>
      )}
    </>
  );
}
export function BreakBar({ value, onFinish }: { value: Cooldown; onFinish: () => void }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, value.until - Date.now()));
  useEffect(() => {
    function tick() {
      const left = Math.max(0, value.until - Date.now());
      if (!left) onFinish();
      else setRemaining(left);
    }
    const timer = setInterval(tick, 250);
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [value, onFinish]);
  const seconds = Math.ceil(remaining / 1000);
  return (
    <div className="ds-chat-break">
      <span role="status">{pauseReply}</span>
      <b role="timer" dir="ltr">
        {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
      </b>
      <i
        style={{
          transform: "scaleX(" + Math.min(1, remaining / pauseDuration) + ")",
        }}
      />
    </div>
  );
}
