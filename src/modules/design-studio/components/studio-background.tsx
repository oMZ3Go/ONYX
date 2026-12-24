import Image from "next/image";
import { memo, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { workspaceAssets } from "../catalog/assets";
import type { WorkspaceTheme } from "../types";

const paintings = {
  main: workspaceAssets.petrol.src,
  light: workspaceAssets.light.src,
  dark: "/images/design-studio/web/backgrounds/canvas-charcoal.webp",
};

// Mount a painting only when requested. Reuse up to three decoded images
// across switches, keeping the previous one visible until the fade completes.
export const StudioBackground = memo(function StudioBackground({
  theme,
}: {
  theme: WorkspaceTheme;
}) {
  const [history, setHistory] = useState([theme]);
  const painted = history.at(-1)!;
  const order = [...history.filter((choice) => choice !== theme), theme];
  const finish = (choice: WorkspaceTheme) =>
    setHistory((current) =>
      current.at(-1) === choice ? current : [...current.filter((t) => t !== choice), choice],
    );
  return (
    <>
      {order.map((choice) => (
        <Painting
          key={choice}
          choice={choice}
          hidden={choice !== painted && choice !== theme}
          entering={choice === theme && choice !== painted}
          finish={finish}
        />
      ))}
    </>
  );
});

function Painting({
  choice,
  hidden,
  entering,
  finish,
}: {
  choice: WorkspaceTheme;
  hidden: boolean;
  entering: boolean;
  finish: (choice: WorkspaceTheme) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  const ready = useEffectEvent(() => finish(choice));
  useLayoutEffect(() => {
    const node = image.current;
    if (!node || !entering || !loaded) return;
    const quality = node.closest(".ds-page")?.getAttribute("data-performance");
    const duration =
      quality === "low" || matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : quality === "high"
          ? 260
          : 180;
    // Keep the registration and input surfaces stationary. Cancellation
    // on a rapid reversal must never promote the superseded background.
    const fade = node.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration,
      easing: "ease-out",
      fill: "both",
    });
    fade.onfinish = () => ready();
    return () => {
      fade.onfinish = null;
      fade.cancel();
    };
  }, [entering, loaded]);
  return (
    <Image
      draggable={false}
      ref={image}
      src={paintings[choice]}
      width={1536}
      height={1024}
      alt=""
      aria-hidden="true"
      loading="eager"
      unoptimized
      hidden={hidden}
      style={hidden ? { display: "none" } : undefined}
      className={hidden ? undefined : "ds-environment ds-environment-" + choice}
      data-incoming={entering ? "pending" : undefined}
      onLoad={() => setLoaded(true)}
    />
  );
}
