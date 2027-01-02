import { useEffect, useLayoutEffect, useRef } from "react";
import type { LocalizedStudioProps } from "../types";
import { StudioIcon } from "../components/studio-icon";
import { reviewCopy } from "./copy";

type Props = LocalizedStudioProps & { edit: () => void };
export function ReviewProgress({ locale, copy, edit }: Props) {
  const step = copy.workflow;
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    document.title = step.review + " | ONYX";
    return () => {
      document.title = copy.title + " | ONYX";
    };
  }, [step.review, copy.title]);
  return (
    <nav className="ds-review-progress" aria-label={step.steps}>
      <ol>
        <li>
          <button
            type="button"
            className="ds-review-edit"
            aria-label={copy.title}
            data-tooltip={copy.title}
            onClick={edit}
          >
            <i>
              <StudioIcon name="check" />
            </i>
            <span>{copy.title}</span>
            <span className="ds-review-short">
              <StudioIcon name="pencil" />
              {step.design}
            </span>
          </button>
        </li>
        <li aria-current="step">
          <StudioIcon name="chevron" />
          <i>2</i>
          <h1 id="ds-review-heading" tabIndex={-1} ref={title}>
            {step.review}
            <svg aria-hidden="true" viewBox="0 0 160 16" preserveAspectRatio="none">
              <path
                fill="currentColor"
                d="M1 9Q85-5 159 7l-14 1 11 3Q84 3 6 14l5-3-11 2 7-4ZM11 16Q81 5 148 12Q83 8 11 16Z"
              />
            </svg>
          </h1>
        </li>
        <li
          className="ds-review-order"
          aria-label={step.order}
          aria-disabled="true"
          data-tooltip={reviewCopy[locale].pending}
        >
          <StudioIcon name="chevron" />
          <i>3</i>
          <span>{step.order}</span>
        </li>
      </ol>
    </nav>
  );
}
export function MissingDesign({
  locale,
  copy,
  edit,
  openSaved,
}: Props & { openSaved: () => void }) {
  const t = reviewCopy[locale];
  return (
    <main
      className="ds-review ds-review-missing"
      id="main-content"
      aria-labelledby="ds-review-heading"
    >
      <section>
        <StudioIcon name="garmentOutline" />
        <h2>{t.noDesign}</h2>
        <p>{t.recover}</p>
        <button type="button" onClick={openSaved}>
          <StudioIcon name="folder" />
          {copy.library.saved}
        </button>
        <button type="button" onClick={edit}>
          {copy.title}
        </button>
      </section>
    </main>
  );
}
