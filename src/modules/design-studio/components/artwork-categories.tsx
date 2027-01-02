import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/icon";
import type { ArtworkCategory, LocalizedStudioProps } from "../types";
import { MobileMenu } from "./mobile-menu";
import { StudioIcon } from "./studio-icon";

function CategoryIcon({ icon }: Pick<ArtworkCategory, "icon">) {
  return icon === "shapes" ? <StudioIcon name="shapes" /> : <Icon name={icon ?? "grid"} />;
}

export function focusCategory(id: string) {
  const button =
    document.getElementById("ds-category-picker") ?? document.getElementById("ds-category-" + id);
  button?.focus();
}

type Props = LocalizedStudioProps & {
  categories: readonly ArtworkCategory[];
  current: string;
  onChange: (id: string) => void;
};

export function ArtworkCategories({ copy, locale, categories, current, onChange }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [condensed, setCondensed] = useState(true);
  const active = categories.find((category) => category.id === current) ?? categories[0];
  const label = copy.library.categories;

  // Measure the real, unwrapped localized labels including their icons. The same
  // row remains measurable when the popover trigger takes its place.
  useLayoutEffect(() => {
    const host = viewport.current;
    const tabs = row.current;
    if (!host || !tabs) return;
    const observer = new ResizeObserver(() => {
      if (!host.clientWidth) return;
      const compact = tabs.offsetWidth > host.clientWidth;
      setCondensed(compact);
    });
    observer.observe(host);
    observer.observe(tabs);
    return () => observer.disconnect();
  }, []);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const count = categories.length;
    const index = categories.findIndex((category) => category.id === current);
    if (index < 0) return;
    const next = (index + 1) % count;
    const previous = (index + count - 1) % count;
    const target = {
      ArrowLeft: locale === "ar" ? next : previous,
      ArrowRight: locale === "ar" ? previous : next,
      ArrowDown: next,
      ArrowUp: previous,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const id = categories[target]!.id;
    onChange(id);
    focusCategory(id);
  }

  return (
    <div className="ds-category-choices" data-compact={condensed}>
      <div className="ds-category-fit" ref={viewport}>
        <div
          ref={row}
          className="ds-category-tabs"
          role="group"
          inert={condensed}
          aria-label={label}
          onKeyDown={navigate}
        >
          {categories.map((category) => (
            <button
              key={category.id}
              id={"ds-category-" + category.id}
              type="button"
              aria-controls="ds-library-results"
              tabIndex={current === category.id ? 0 : -1}
              aria-pressed={current === category.id}
              onClick={() => onChange(category.id)}
            >
              <CategoryIcon icon={category.icon} />
              {category.name[locale]}
            </button>
          ))}
        </div>
      </div>
      {condensed && active && (
        <MobileMenu
          id="ds-category-picker"
          className="ds-category-picker"
          label={label + " · " + active.name[locale]}
          trigger={
            <>
              <CategoryIcon icon={active.icon} />
              <bdi data-tooltip={active.name[locale]}>{active.name[locale]}</bdi>
              <StudioIcon name="chevron" />
            </>
          }
          items={categories.map((category) => ({
            id: category.id,
            icon: <CategoryIcon icon={category.icon} />,
            kind: "radio",
            selected: category.id === current,
            label: category.name[locale],
            onSelect: () => onChange(category.id),
          }))}
        />
      )}
    </div>
  );
}
