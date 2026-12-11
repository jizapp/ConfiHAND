import Image from "next/image";

import { cn } from "@/lib/utils";

// Source files are 2172 × 724 with wide transparent margins; the wordmark sits in the middle
// (about y 180–528). The box keeps a 2172 × 400 window (aspect 5.43) and object-cover crops the rest.
// The light / dark switch is pure CSS (`dark:` variant from next-themes), so there is no flash on load.
export function Logo({ className, sizes = "200px" }: { className?: string; sizes?: string }) {
  return (
    <span className={cn("relative block aspect-[2172/400] h-9", className)}>
      <Image
        src="/images/logo/ConfiHAND-logo-light.png"
        alt="ConfiHAND"
        fill
        sizes={sizes}
        loading="eager"
        className="object-cover dark:hidden"
      />
      <Image
        src="/images/logo/ConfiHAND-logo-dark.png"
        alt="ConfiHAND"
        fill
        sizes={sizes}
        loading="eager"
        className="hidden object-cover dark:block"
      />
    </span>
  );
}
