"use client";

import Link from "next/link";
import { Scissors } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import Logo from "../ui/Logo";

type FooterColumn = {
  heading: string;
  links: { label: string; href: string; action?: "open-auth" }[];
};

const columns: FooterColumn[] = [
  {
    heading: "Pages",
    links: [
      { label: "All Products", href: "/#features" },
      { label: "Studio", href: "/my-clips" },
      { label: "Pricing", href: "/" },
      { label: "Blog", href: "/" },
    ],
  },
  {
    heading: "Socials",
    links: [
      { label: "Facebook", href: "https://facebook.com" },
      { label: "Instagram", href: "https://instagram.com" },
      { label: "Twitter", href: "https://twitter.com" },
      { label: "LinkedIn", href: "https://linkedin.com" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { label: "Privacy Policy", href: "/" },
      { label: "Terms of Service", href: "/" },
      { label: "Cookie Policy", href: "/" },
    ],
  },
  {
    heading: "Register",
    links: [
      { label: "Sign Up", href: "/", action: "open-auth" },
      { label: "Login", href: "/", action: "open-auth" },
      { label: "Forgot Password", href: "/" },
    ],
  },
];

export function Footer() {
  const { openModal } = useAuth();
  const year = new Date().getFullYear();

  return (
    <footer className="relative w-full overflow-hidden px-8 py-20">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between text-sm text-neutral-500 md:px-8 sm:flex-row">
        {/* Brand + copyright */}
        <div>
          <div className="mb-4 mr-0 md:mr-4 md:flex">
            <Logo href="/" />
          </div>
          <div className="mt-2 ml-2 text-muted-foreground">
            © copyright {process.env.NEXT_PUBLIC_APP_NAME} {year}. All rights reserved.
          </div>
        </div>

        {/* Columns */}
        <div className="mt-10 grid grid-cols-2 items-start gap-10 sm:mt-0 md:mt-0 lg:grid-cols-4">
          {columns.map((col) => (
            <div key={col.heading} className="flex w-full flex-col justify-center space-y-4">
              <p className="font-bold text-muted-foreground transition-colors hover:text-primary-foreground">
                {col.heading}
              </p>
              <ul className="list-none space-y-4">
                {col.links.map((item) => (
                  <li key={item.label} className="list-none">
                    {item.action === "open-auth" ? (
                      <button
                        type="button"
                        onClick={() => openModal()}
                        className="text-left text-neutral-600 transition-colors hover:text-neutral-800 dark:text-neutral-300 dark:hover:text-white"
                      >
                        {item.label}
                      </button>
                    ) : (
                      <Link
                        href={item.href}
                        className="text-neutral-600 transition-colors hover:text-neutral-800 dark:text-neutral-300 dark:hover:text-white"
                        {...(item.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      >
                        {item.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Watermark (decorative) */}
      <p
        className="pointer-events-none inset-x-0 mt-20 bg-linear-to-b from-neutral-50 to-neutral-200 bg-clip-text text-center text-5xl font-bold text-transparent md:text-9xl lg:text-[12rem] xl:text-[13rem] dark:from-neutral-950 dark:to-neutral-800 select-none"
        aria-hidden
      >
        {process.env.NEXT_PUBLIC_APP_NAME}
      </p>
    </footer>
  );
}
