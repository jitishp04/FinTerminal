import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
import { Providers } from "@/components/Providers";
import { Shell } from "@/components/Shell";
import "./globals.css";

const terminalFont = JetBrains_Mono({
  variable: "--font-terminal",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "FinTerminal",
  description: "Local market terminal built on free data sources",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${terminalFont.variable} h-full antialiased`}>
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
