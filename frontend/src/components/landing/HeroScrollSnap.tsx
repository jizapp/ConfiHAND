"use client";

import { useEffect } from "react";

/** Duration of the glide (the browser's own smooth scroll has a fixed, faster speed). */
const SCROLL_MS = 1200;

/** Slow start, slow end. */
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Landing: the first scroll down from the hero glides straight to the target section (its top at the
 * top of the screen) instead of moving a few lines. Handles the wheel/trackpad, touch swipes and the
 * keyboard (↓, PageDown, Space). It only acts while the whole hero is on screen and the target is
 * still below, so on a short screen the hero scrolls normally until its end is visible; scrolling
 * up and everything past the target stay native. The target's `scroll-margin-top` sets the gap.
 */
export function HeroScrollSnap({ heroId, targetId }: { heroId: string; targetId: string }) {
  useEffect(() => {
    const hero = document.getElementById(heroId);
    const target = document.getElementById(targetId);
    if (!hero || !target) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let gliding = false;
    let frame = 0;

    // where the target stops: its scroll-margin-top below the top of the screen
    const stop = () => parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    const shouldSnap = () => {
      const h = hero.getBoundingClientRect();
      return (
        h.bottom > 0 && // hero still on screen (not once past it)
        h.bottom <= window.innerHeight + 40 && // and its end visible (short screens scroll the hero first)
        target.getBoundingClientRect().top > stop() + 8 // and the target not reached yet
      );
    };

    /** true when the event was taken over (the caller then cancels the native scroll) */
    const glide = (): boolean => {
      if (gliding) return true; // swallow the rest of a trackpad burst while moving
      if (!shouldSnap()) return false;
      gliding = true;
      const from = window.scrollY;
      const to = from + target.getBoundingClientRect().top - stop();
      if (reduce) {
        window.scrollTo(0, to);
        gliding = false;
        return true;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min((now - start) / SCROLL_MS, 1);
        window.scrollTo(0, from + (to - from) * easeInOutCubic(t));
        if (t < 1) frame = requestAnimationFrame(step);
        else gliding = false;
      };
      frame = requestAnimationFrame(step);
      return true;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 0 && !e.ctrlKey && glide()) e.preventDefault();
    };

    let touchY: number | null = null;
    const onTouchStart = (e: TouchEvent) => (touchY = e.touches[0]?.clientY ?? null);
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (touchY === null || y === undefined) return;
      // finger moving up = page scrolling down
      if (touchY - y > 10 && glide()) e.preventDefault();
    };

    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true]")) return;
      // Space on a focused button or link activates it: leave it alone
      if (e.key === " " && el?.closest("button, a, [role=button]")) return;
      const down = e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey);
      if (down && glide()) e.preventDefault();
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKey);
    };
  }, [heroId, targetId]);

  return null;
}
