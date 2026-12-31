import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "OpsFlow AI — Enterprise Agentic Operations Engine",
  description: "Operations dashboard for the OpsFlow AI Agentic RAG & Workflow Automation Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className={`${inter.variable} h-full text-emerald-50 antialiased overflow-hidden`}>
        <div className="fixed inset-0 -z-10 overflow-hidden bg-[#050b0a]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_120%,rgba(250,204,21,0.08),transparent_45%)]" />
          <div className="absolute -top-24 -left-24 h-[42rem] w-[42rem] rounded-full blur-3xl opacity-50" style={{ background: "radial-gradient(circle at 30% 30%, rgba(16,185,129,0.95), rgba(16,185,129,0.08) 60%, transparent 72%)", animation: "meshFloatA 18s ease-in-out infinite" }} />
          <div className="absolute top-[10%] right-[-10%] h-[38rem] w-[38rem] rounded-full blur-3xl opacity-45" style={{ background: "radial-gradient(circle at 30% 30%, rgba(236,72,153,0.95), rgba(236,72,153,0.08) 60%, transparent 72%)", animation: "meshFloatB 22s ease-in-out infinite" }} />
          <div className="absolute bottom-[-12%] left-[28%] h-[34rem] w-[34rem] rounded-full blur-3xl opacity-40" style={{ background: "radial-gradient(circle at 30% 30%, rgba(250,204,21,0.95), rgba(250,204,21,0.08) 60%, transparent 72%)", animation: "meshFloatC 20s ease-in-out infinite" }} />
          <div className="absolute inset-0 opacity-[0.18]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)", backgroundSize: "72px 72px" }} />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(2,6,5,0.25)_55%,rgba(2,6,5,0.72)_100%)]" />
        </div>
        <div className="relative h-full perspective-1000">
          {children}
        </div>
      </body>
    </html>
  );
}
