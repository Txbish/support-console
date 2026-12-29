import type { Metadata } from "next";
import { Familjen_Grotesk, Martian_Mono } from "next/font/google";
import { QueryProvider } from "@/client/query-provider";
import { MotionProvider } from "@/components/motion-provider";
import "generative-loaders/styles.css";
import "./globals.css";

const familjen = Familjen_Grotesk({
  variable: "--font-familjen",
  subsets: ["latin"],
});

const martian = Martian_Mono({
  variable: "--font-martian",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: { default: "Support Operations Console", template: "%s - Support Operations Console" },
  description: "AI-assisted order support with human review",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${familjen.variable} ${martian.variable} h-full font-sans antialiased`}>
      <body className="min-h-full">
        <QueryProvider>
          <MotionProvider>{children}</MotionProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
