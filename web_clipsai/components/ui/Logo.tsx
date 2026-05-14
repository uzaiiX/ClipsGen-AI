import Image from "next/image";
import Link from "next/link";


export default function Logo({ href }: { href: string }) {
    return (
        <Link href={href} className="flex items-center gap-1 shrink-0 text-primary-foreground">
          <Image src="/logo.png" alt="Clips Gen AI" width={30} height={30} />
          <span className="text-2xl font-extrabold tracking-wide">
            ClipsGen<span className="text-primary"> AI</span>
          </span>
        </Link>
    )
}   