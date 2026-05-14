import { Suspense } from "react";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";
import { LandingLoggedInGate } from "@/components/landing/LandingLoggedInGate";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <main className="min-h-full flex flex-col">
      <LandingLoggedInGate>
        {/* Suspense required because Navbar calls useSearchParams() */}
        <Suspense>
          <Navbar />
        </Suspense>
        {children}
        <Footer />
      </LandingLoggedInGate>
    </main>
  );
}
