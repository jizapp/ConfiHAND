import Image from "next/image";

import { MOVE_IMAGES, type Move } from "@/lib/moves";
import { cn } from "@/lib/utils";

/** White hand on the brand purple. `flip` mirrors it (the opponent's side). */
export function HandImage({
  move,
  alt,
  flip,
  className,
  sizes = "160px",
}: {
  move: Move;
  alt: string;
  flip?: boolean;
  className?: string;
  sizes?: string;
}) {
  return (
    // The hand is inset with `inset-[12%]` (relative to this square) rather than `p-[12%]`, whose
    // percentage resolves against the parent's width and collapses the image in small sizes.
    <span className={cn("relative block aspect-square shrink-0 rounded-2xl bg-brand", className)}>
      <span className="absolute inset-[12%]">
        <Image
          src={MOVE_IMAGES[move]}
          alt={alt}
          fill
          sizes={sizes}
          className={cn("object-contain", flip && "-scale-x-100")}
        />
      </span>
    </span>
  );
}
