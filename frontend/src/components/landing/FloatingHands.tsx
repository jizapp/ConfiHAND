"use client";

import { motion, useReducedMotion } from "framer-motion";

import { HandImage } from "@/components/match/HandImage";
import type { Move } from "@/lib/moves";
import { cn } from "@/lib/utils";

/**
 * Hand tiles placed around the hero's edges, away from the centred text. Each one drifts up and down
 * and rocks slightly, on its own duration and delay so they never move in step.
 */
const HANDS: {
  move: Move;
  /** position and size */
  className: string;
  rotate: number;
  flip?: boolean;
  duration: number;
  delay: number;
}[] = [
  { move: 0, className: "top-[8%] left-[4%] w-16", rotate: -14, duration: 3.2, delay: 0 },
  { move: 1, className: "top-[12%] right-[6%] w-14", rotate: 12, flip: true, duration: 3.6, delay: 0.8 },
  { move: 2, className: "top-[44%] left-[1%] w-14", rotate: 18, duration: 4, delay: 0.4 },
  { move: 0, className: "top-[48%] right-[2%] w-12", rotate: -10, flip: true, duration: 3.4, delay: 1.3 },
];

/**
 * Decorative background for the landing hero. Hidden on phones (no room beside the text);
 * still (no drift) when the user prefers reduced motion.
 */
export function FloatingHands() {
  const reduce = useReducedMotion();

  return (
    <div className="pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden sm:block" aria-hidden>
      {HANDS.map((h, i) => (
        // the faint opacity sits on this wrapper: the motion below animates its own opacity from 0 to 1
        <div key={i} className={cn("absolute opacity-[0.12] dark:opacity-20", h.className)}>
          <motion.div
            initial={{ opacity: 0, rotate: h.rotate }}
            animate={
              reduce
                ? { opacity: 1, rotate: h.rotate }
                : { opacity: 1, y: [0, -12, 0], rotate: [h.rotate, h.rotate + 8, h.rotate] }
            }
            transition={{
              opacity: { duration: 1.2, delay: h.delay * 0.3 },
              y: { duration: h.duration, delay: h.delay, repeat: Infinity, ease: "easeInOut" },
              rotate: { duration: h.duration * 1.3, delay: h.delay, repeat: Infinity, ease: "easeInOut" },
            }}
          >
            <HandImage move={h.move} alt="" flip={h.flip} className="w-full" sizes="64px" />
          </motion.div>
        </div>
      ))}
    </div>
  );
}
