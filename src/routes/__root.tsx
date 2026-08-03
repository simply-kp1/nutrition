import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import appCss from "~/styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "NutriScan AI — Instant Nutritional Analysis" },
      {
        name: "description",
        content:
          "Snap a photo of any meal and get a complete nutritional breakdown in seconds. AI-powered calorie, macro, and micronutrient analysis — no manual logging, no guesswork.",
      },
      // Open Graph. og:image is a placeholder until a real social card is designed.
      { property: "og:type", content: "website" },
      { property: "og:title", content: "NutriScan AI — Instant Nutritional Analysis" },
      {
        property: "og:description",
        content:
          "Snap a photo of any meal and get a complete nutritional breakdown in seconds. No manual logging, no guesswork.",
      },
      {
        property: "og:image",
        content:
          "https://ddf81180ad06e66c50cf12b94dcee2f8.ctonew.app/og.png",
      },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      {
        rel: "icon",
        href: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='0.9em' font-size='90'>🥗</text></svg>",
      },
    ],
  }),
  notFoundComponent: () => <div>Page not found</div>,
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
