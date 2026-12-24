import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { ViewTransition } from "react";
import {
  parseWorkspaceTheme,
  workspaceThemeKey,
  parseWorkspaceView,
  workspaceViewKey,
} from "@/modules/design-studio/preferences";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { isLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/messages";
import { studioCatalog } from "@/modules/design-studio/catalog/read-catalog";
import { availableVariants } from "@/modules/design-studio/catalog/selectors";
import { StudioShell } from "@/modules/design-studio/studio-shell";
import "@/modules/design-studio/studio.css";
import "@/modules/design-studio/components/design-library.css";
import "@/modules/design-studio/components/inspector-controls.css";
import "@/modules/design-studio/editor/layer-controls.css";
import "@/modules/design-studio/components/desktop-layout.css";
import "@/modules/design-studio/components/workspace-refinements.css";
import "@/modules/design-studio/components/workspace-chrome.css";
import "@/modules/design-studio/components/studio-overlays.css";
import "@/modules/design-studio/components/shared-surfaces.css";
import "@/modules/design-studio/components/mobile-workspace.css";
import "@/modules/design-studio/components/studio-system.css";
import "@/modules/design-studio/components/studio-motion.css";

type Props = { params: Promise<{ locale: string }> };
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { designStudio } = await getDictionary(locale);
  return {
    title: `${designStudio.title} | ONYX`,
    description: designStudio.description,
    robots: { index: false, follow: false },
    alternates: { languages: { ar: "/ar/design-studio", en: "/en/design-studio" } },
  };
}
export default async function DesignStudioPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const [messages, catalog, alternate] = await Promise.all([
    getDictionary(locale),
    studioCatalog.getCatalog(),
    getDictionary(locale === "en" ? "ar" : "en"),
  ]);
  const product = catalog.products.find((item) => availableVariants(item).length > 0);
  if (!product)
    return (
      <main id="main-content" className="ds-unavailable">
        <h1>{messages.designStudio.title}</h1>
        <p>{messages.designStudio.unavailable}</p>
        <a href={`/${locale}`}>{messages.designStudio.home}</a>
      </main>
    );
  return (
    <ViewTransition enter={{ "studio-open": "onyx-studio-enter", default: "none" }} default="none">
      <StudioShell
        dictionaries={{
          [locale]: { copy: messages.designStudio, skip: messages.common.skip },
          [locale === "en" ? "ar" : "en"]: {
            copy: alternate.designStudio,
            skip: alternate.common.skip,
          },
        }}
        catalog={catalog}
        product={product}
        initialView={parseWorkspaceView((await cookies()).get(workspaceViewKey)?.value)}
        initialTheme={parseWorkspaceTheme((await cookies()).get(workspaceThemeKey)?.value)}
      />
    </ViewTransition>
  );
}
