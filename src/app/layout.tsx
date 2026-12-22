import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
import { Providers } from "@/components/Providers";
import { Shell } from "@/components/Shell";
import { LAYOUT_SCRIPT } from "@/lib/layouts";
import { LOOK_SCRIPT } from "@/lib/looks";
import "./globals.css";

// Which one shows depends on the look, in globals.css.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "FinTerminal",
  description: "Local market terminal built on free data sources",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script adds the look and the layout to this tag before React starts.
    <html lang="en" className={`${inter.variable} ${jetbrains.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${LOOK_SCRIPT};${LAYOUT_SCRIPT}` }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Providers>
          {/* The address is only known once a page is asked for. */}
          <Suspense>
            <Shell />
          </Suspense>
        </Providers>
        {children}
      </body>
    </html>
  );
}
