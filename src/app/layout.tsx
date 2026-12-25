import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { Suspense } from "react";
import { Providers } from "@/components/Providers";
import { Shell } from "@/components/Shell";
import { LAYOUT_SCRIPT } from "@/lib/layouts";
import { LOOK_SCRIPT } from "@/lib/looks";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });

// Each page names itself (components/AppWindow.tsx). A title here would be put back over it.
export const metadata: Metadata = {
  description: "Local market terminal built on free data sources",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script adds the look and the layout to this tag before React starts.
    <html lang="en" className={`${geist.variable} h-full antialiased`} suppressHydrationWarning>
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
