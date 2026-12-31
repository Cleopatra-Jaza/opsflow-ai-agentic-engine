import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "OpsFlow AI â€” Enterprise Agentic Operations Engine",
  description: "Operations dashboard for the OpsFlow AI Agentic RAG & Workflow Automation Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className={`${inter.variable} h-full bg-[#06140f] text-emerald-50 antialiased`}>
        {children}
      </body>
    </html>
  );
}

