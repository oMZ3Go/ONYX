import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { direction, localeCookie } from "@/i18n/config";
import { MobileMenu } from "./mobile-menu";
import { StudioIcon } from "./studio-icon";
import { Icon } from "@/components/icon";
import type { StudioCopy } from "../types";

export type StudioDictionaries = Record<string, { copy: StudioCopy; skip: string }>;

function rememberLanguage(target: "ar" | "en") {
  try {
    document.cookie = `${localeCookie}=${target}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  } catch {
    /* The in-tab route works without a preference cookie. */
  }
}

// Next integrates native history updates with usePathname. Avoid replacing
// the locale layout while a panel owns an uncommitted draft or a live camera.
export function useStudioLanguage(dictionaries: StudioDictionaries) {
  const pathname = usePathname();
  const locale = pathname.startsWith("/ar/") ? ("ar" as const) : ("en" as const);
  const { copy, skip } = dictionaries[locale]!;
  const target = locale === "ar" ? "en" : "ar";
  const path = pathname.replace(/^\/(ar|en)\//, "/" + target + "/");
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = direction(locale);
    document.title = copy.title + " | ONYX";
    document.querySelector('meta[name="description"]')?.setAttribute("content", copy.description);
    const link = document.querySelector(".skip-link");
    if (link) link.textContent = skip;
  }, [locale, copy, skip]);
  function switchLanguage() {
    rememberLanguage(target);
    const url = path + location.search + location.hash;
    if (new URLSearchParams(location.search).get("step") === "review") {
      window.history.replaceState({ onyxReview: window.history.state?.onyxReview }, "", url);
    } else window.history.pushState(null, "", url);
  }
  const names = { ar: "العربية", en: "English" };
  return {
    switchLanguage,
    locale,
    copy,
    toggle: (
      <MobileMenu
        id="ds-language"
        align="end"
        className="ds-language"
        label={copy.language + " · " + names[locale]}
        trigger={
          <>
            <Icon name="globe" />
            <bdi className="ds-language-name">{names[locale]}</bdi>
            <StudioIcon name="chevron" />
          </>
        }
        items={(["ar", "en"] as const).map((code) => ({
          id: code,
          kind: "radio",
          selected: locale === code,
          label: names[code],
          icon: <bdi lang={code}>{code.toUpperCase()}</bdi>,
          onSelect: () => {
            if (code !== locale) switchLanguage();
          },
        }))}
      />
    ),
  };
}
