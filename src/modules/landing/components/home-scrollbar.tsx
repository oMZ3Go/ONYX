"use client";

import { useEffect, useRef } from "react";

/** A classic viewport gutter sits outside the page's paintable area. Place the
 * same native drag target over the Home sections while the document remains
 * the scroll owner for keyboard, touch momentum, anchors and restoration. */
export function HomeScrollbar() {
  const railRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const rail = railRef.current!;
    const spacer = spacerRef.current!;
    const root = document.documentElement;
    let syncedTop = 0;
    const fromDocument = () => {
      // The thumb can advance another frame before a scrollTo emits its
      // document event. Acknowledge our own write without rewinding the rail.
      if (!rail.clientHeight || root.scrollTop === syncedTop) return;
      rail.scrollTop = root.scrollTop;
      syncedTop = rail.scrollTop;
    };
    const fromRail = () => {
      if (rail.clientHeight && rail.scrollTop !== syncedTop) {
        syncedTop = rail.scrollTop;
        window.scrollTo({ top: syncedTop, behavior: "instant" });
      }
    };
    const resize = () => {
      spacer.style.height = `${root.scrollHeight - root.clientHeight + rail.clientHeight}px`;
      fromDocument();
    };
    const sizes = new ResizeObserver(resize);
    sizes.observe(document.body);
    sizes.observe(root);
    sizes.observe(rail);
    resize();
    document.addEventListener("scroll", fromDocument, { passive: true });
    rail.addEventListener("scroll", fromRail, { passive: true });
    return () => {
      sizes.disconnect();
      document.removeEventListener("scroll", fromDocument);
      rail.removeEventListener("scroll", fromRail);
    };
  }, []);
  return (
    <div className="home-scrollbar" ref={railRef} tabIndex={-1} aria-hidden="true">
      <div ref={spacerRef} />
    </div>
  );
}
