"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { StudioIcon } from "./studio-icon";
import "./mobile-menu.css";

export interface MobileMenuItem {
  id: string;
  label: string;
  title?: string;
  icon: ReactNode;
  onSelect: () => void;
  selected?: boolean;
  kind?: "radio" | "checkbox";
  disabled?: boolean;
  keepOpen?: boolean;
  separatorBefore?: boolean;
}

interface MobileMenuProps {
  id: string;
  label: string;
  trigger: ReactNode;
  items: MobileMenuItem[];
  className?: string;
  title?: string;
  align?: "start" | "center" | "end";
}

export function dismissMobileMenus() {
  document.querySelectorAll<HTMLElement>(".ds-mobile-menu:popover-open").forEach((menu) => {
    menu.hidePopover();
  });
}

function enabledItems(menu: HTMLElement) {
  return Array.from(menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
}

export function MobileMenu({
  id,
  label,
  trigger,
  items,
  className,
  title,
  align = "start",
}: MobileMenuProps) {
  const anchor = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const menuId = `${id}-menu`;

  const position = useCallback(() => {
    const button = anchor.current;
    const menu = surface.current;
    if (!button || !menu?.matches(":popover-open")) return;
    if (!button.getClientRects().length) {
      menu.hidePopover();
      return;
    }
    const box = button.getBoundingClientRect();
    const viewport = window.visualViewport;
    const margin = 8;
    const gap = 5;
    const left = (viewport?.offsetLeft ?? 0) + margin;
    const top = (viewport?.offsetTop ?? 0) + margin;
    const right = left + (viewport?.width ?? window.innerWidth) - 2 * margin;
    const bottom = top + (viewport?.height ?? window.innerHeight) - 2 * margin;
    if (
      box.bottom <= top ||
      box.top >= bottom ||
      box.left >= right ||
      box.right <= left ||
      button.closest("[inert]")
    ) {
      menu.hidePopover();
      return;
    }
    menu.style.maxWidth = `${right - left}px`;
    const below = bottom - box.bottom - gap;
    const above = box.top - gap - top;
    const upwards =
      menu.scrollHeight + menu.offsetHeight - menu.clientHeight > below && above > below;
    menu.style.maxHeight = `${Math.max(0, upwards ? above : below)}px`;
    const width = menu.offsetWidth;
    const rtl = getComputedStyle(button).direction === "rtl";
    let x = (align === "start") !== rtl ? box.left : box.right - width;
    if (align === "center") x = box.left + (box.width - width) / 2;
    menu.style.left = `${Math.max(left, Math.min(x, right - width))}px`;
    menu.style.top = `${upwards ? box.top - gap - menu.offsetHeight : box.bottom + gap}px`;
    menu.dataset.placement = upwards ? "above" : "below";
  }, [align]);

  useEffect(() => {
    if (!open || !anchor.current || !surface.current) return;
    const menu = surface.current;
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting && menu.matches(":popover-open")) menu.hidePopover();
    });
    visibility.observe(anchor.current);
    const observer = new ResizeObserver(position);
    observer.observe(anchor.current);
    observer.observe(menu);
    const handleScroll = (event: Event) => {
      if (event.target !== menu) position();
    };
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    window.visualViewport?.addEventListener("resize", position);
    return () => {
      visibility.disconnect();
      observer.disconnect();
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
      window.visualViewport?.removeEventListener("resize", position);
    };
  }, [open, position]);

  function show(last = false) {
    const menu = surface.current;
    if (!menu) return;
    menu.showPopover();
    position();
    const options = enabledItems(menu);
    (last ? options.at(-1) : options[0])?.focus({ preventScroll: true });
    if (last) menu.scrollTop = menu.scrollHeight;
    else menu.scrollTop = 0;
  }

  function close() {
    surface.current?.hidePopover();
    anchor.current?.focus({ preventScroll: true });
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" || event.key === "Tab") {
      event.stopPropagation();
      if (event.key === "Escape") event.preventDefault();
      close();
      return;
    }
    const options = enabledItems(event.currentTarget);
    if (!options.length) return;
    const index = options.indexOf(document.activeElement as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    switch (event.key) {
      case "ArrowDown":
        next = options[(index + 1) % options.length];
        break;
      case "ArrowUp":
        next = options[(index + options.length - 1) % options.length];
        break;
      case "Home":
        next = options[0];
        break;
      case "End":
        next = options.at(-1);
        break;
      default:
        if (
          event.key.length !== 1 ||
          !event.key.trim() ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey
        )
          return;
        next = [...options.slice(index + 1), ...options.slice(0, index + 1)].find((item) =>
          item.textContent?.trim().toLocaleLowerCase().startsWith(event.key.toLocaleLowerCase()),
        );
    }
    if (next) {
      event.preventDefault();
      event.stopPropagation();
      next.focus({ preventScroll: true });
      const box = next.getBoundingClientRect(),
        panel = event.currentTarget.getBoundingClientRect();
      if (box.top < panel.top || box.bottom > panel.bottom)
        event.currentTarget.scrollTop +=
          box.top < panel.top ? box.top - panel.top - 6 : box.bottom - panel.bottom + 6;
    }
  }

  return (
    <>
      <button
        ref={anchor}
        id={id}
        type="button"
        className={className}
        aria-label={label}
        data-tooltip={title}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        popoverTarget={menuId}
        onClick={(event) => {
          event.preventDefault();
          if (surface.current?.matches(":popover-open")) close();
          else show();
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          show(event.key === "ArrowUp");
        }}
      >
        {trigger}
      </button>
      <div
        ref={surface}
        id={menuId}
        className="ds-mobile-menu"
        popover="auto"
        role="menu"
        aria-label={label}
        onBeforeToggle={(event) => {
          // A closing surface may still be painting its exit transition.
          const opening = event.newState === "open";
          event.currentTarget.inert = !opening;
          setOpen(opening);
        }}
        onKeyDown={navigate}
      >
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className="ds-menu-option"
            data-item={item.id}
            data-tooltip={item.title}
            data-divider={item.separatorBefore || undefined}
            role={item.kind ? `menuitem${item.kind}` : "menuitem"}
            aria-checked={item.kind ? !!item.selected : undefined}
            disabled={item.disabled}
            tabIndex={-1}
            onClick={() => {
              if (!item.keepOpen) close();
              item.onSelect();
            }}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.selected && <StudioIcon className="ds-menu-check" name="check" />}
          </button>
        ))}
      </div>
    </>
  );
}
