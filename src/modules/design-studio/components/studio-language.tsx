import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { direction, localeCookie } from "@/i18n/config";
import { Icon } from "@/components/icon";
import type { StudioCopy } from "../types";

export type StudioDictionaries = Record<string, { copy: StudioCopy; skip: string }>;

// Next integrates native history updates with usePathname. Avoid replacing
// the locale layout while a panel owns an uncommitted draft or a live camera.
export function useStudioLanguage(dictionaries: StudioDictionaries) {
  const pathname = usePathname();
  const locale = pathname.startsWith("/ar/") ? ("ar" as const) : ("en" as const);
  const { copy, skip } = dictionaries[locale]!;
  const target = locale === "ar" ? "en" : "ar";
  const path = pathname.replace(/^\/(ar|en)\//, "/" + target + "/");
  const action = locale === "ar" ? "التبديل إلى الإنجليزية" : "Switch to Arabic";
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = direction(locale);
    document.title = copy.title + " | ONYX";
    document.querySelector('meta[name="description"]')?.setAttribute("content", copy.description);
    const link = document.querySelector(".skip-link");
    if (link) link.textContent = skip;
  }, [locale, copy, skip]);
  return {
    locale,
    copy,
    toggle: (
      <nav className="language-switcher ds-language" aria-label={copy.language}>
        <a
          lang={target}
          hrefLang={target}
          href={path}
          aria-label={action}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
            event.preventDefault();
            document.cookie = `${localeCookie}=${target}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
            const url = path + location.search + location.hash;
            if (new URLSearchParams(location.search).get("step") === "review") {
              window.history.replaceState(
                { onyxReview: window.history.state?.onyxReview },
                "",
                url,
              );
            } else window.history.pushState(null, "", url);
          }}
        >
          <Icon name="globe" />
          <bdi className="ds-language-name">{target === "ar" ? "العربية" : "English"}</bdi>
          <span lang={locale} aria-hidden="true">
            {action}
          </span>
        </a>
      </nav>
    ),
  };
}
