import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { AuthProvider } from "@/context/AuthContext";
import { NotificationsProvider } from "@/context/NotificationsContext";
import { AuthModal } from "@/components/auth/AuthModal";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ClipsAI — AI-Powered Short Video Clip Generator",
  description:
    "Turn long-form videos into viral short clips automatically. AI transcription, smart clip detection, YOLO-based cropping, and multi-format export for TikTok, Reels, and YouTube Shorts.",
  keywords: ["AI video clips", "short video generator", "video editing AI", "TikTok clips", "YouTube Shorts"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={cn("h-full antialiased", inter.variable, geistMono.variable)}
    >
      <body className="min-h-full flex flex-col">
        <AuthProvider>
          <NotificationsProvider>{children}</NotificationsProvider>
          <AuthModal />
        </AuthProvider>
      </body>
    </html>
  );
}
