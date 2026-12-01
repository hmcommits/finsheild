import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { SocProvider } from "@/components/SocContext";
import { SocShell } from "@/components/SocShell";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ZERO DAY // Fraud Operations & Model-Defense Platform",
  description:
    "Quantum Hack 2026 AI/ML Fraud Transaction Detection SOC — XGBoost + CatBoost + ExtraTrees Ensemble & TreeSHAP Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#F5F5F7] text-[#111111]">
        <SocProvider>
          <SocShell>{children}</SocShell>
        </SocProvider>
      </body>
    </html>
  );
}
