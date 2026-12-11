import { Bot } from "lucide-react";

import { cn } from "@/lib/utils";

// The Solo opponent. Single place to change: to use an image later, put it in public/images/ and
// render it here (e.g. next/image with `fill` inside this span).
export function BlockchainAvatar({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground",
        className,
      )}
    >
      <Bot className="size-[65%]" />
    </span>
  );
}
