"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import SafeImage from "@/components/ui/SafeImage";
import { BOOK_AUTO_MS, BOOK_FLIP_MS, BOOK_PAGES } from "@/lib/landingBook";

/**
 * "A look inside" flip-book.
 *
 * Pages are stacked in a single grid cell and turned around their left edge,
 * so no measurement or absolute positioning is needed and the stack always
 * sizes to the tallest spread. Turning is available four ways: drag/swipe,
 * the controls below, the keyboard, and a timer that only runs while the book
 * is actually on screen and nobody is interacting with it.
 *
 * The screenshots are <img> inside SafeImage, so a missing or broken file
 * shows the design-system plate instead of a browser broken-image glyph.
 */
export default function FlopBook() {
  const count = BOOK_PAGES.length;

  const [index, setIndex] = useState(0);
  const [animPage, setAnimPage] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [reduced, setReduced] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const animTimer = useRef<number | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const onVisibility = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const node = stageRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (animTimer.current) window.clearTimeout(animTimer.current);
    };
  }, []);

  const go = useCallback(
    (direction: 1 | -1) => {
      if (animPage !== null) return;
      if (animTimer.current) window.clearTimeout(animTimer.current);

      const duration = reduced ? 0 : BOOK_FLIP_MS;

      if (direction === 1) {
        // Let the leaving page finish its turn before promoting the next one,
        // otherwise it snaps behind the stack mid-animation.
        const from = index;
        setAnimPage(from);
        animTimer.current = window.setTimeout(() => {
          setIndex((from + 1) % count);
          setAnimPage(null);
        }, duration);
      } else {
        // The arriving page swings back in, so it can be promoted immediately.
        const target = (index - 1 + count) % count;
        setAnimPage(target);
        setIndex(target);
        animTimer.current = window.setTimeout(() => setAnimPage(null), duration);
      }
    },
    [animPage, count, index, reduced],
  );

  const jumpTo = useCallback((next: number) => {
    if (animTimer.current) window.clearTimeout(animTimer.current);
    setAnimPage(null);
    setIndex(((next % count) + count) % count);
  }, [count]);

  // Auto-advance: only while visible, in view, and untouched.
  useEffect(() => {
    if (reduced || !inView || !tabVisible || paused || dragging || animPage !== null) return;
    const id = window.setInterval(() => go(1), BOOK_AUTO_MS);
    return () => window.clearInterval(id);
  }, [reduced, inView, tabVisible, paused, dragging, animPage, go]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      jumpTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      jumpTo(count - 1);
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragStart.current = { x: event.clientX, y: event.clientY };
    setDragging(true);
    stageRef.current?.setPointerCapture?.(event.pointerId);
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    dragStart.current = null;
    setDragging(false);
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  };

  const onPointerCancel = () => {
    dragStart.current = null;
    setDragging(false);
  };

  const current = BOOK_PAGES[index];

  return (
    <div className="relative">
      <div className="mx-auto max-w-4xl" style={{ perspective: "1800px" }}>
        <div
          ref={stageRef}
          role="group"
          aria-roledescription="carousel"
          aria-label="Screenshots of Flopram. Use the arrow keys to turn pages."
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setPaused(true);
          }}
          onPointerLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          className={`grid touch-pan-y select-none rounded-2xl outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#05060a] ${
            dragging ? "cursor-grabbing" : "cursor-grab"
          }`}
        >
          {BOOK_PAGES.map((page, p) => {
            const turned = p < index;
            const active = p === index;
            const animating = p === animPage;

            return (
              <article
                key={page.src}
                aria-hidden={!active}
                className="col-start-1 row-start-1 overflow-hidden rounded-2xl bg-[#f7f3ea] ring-1 ring-black/20"
                style={{
                  transformOrigin: "left center",
                  transform: turned ? "rotateY(-165deg)" : "rotateY(0deg)",
                  opacity: turned ? 0 : 1,
                  // Only the page in hand carries a shadow. Six identical
                  // stacked shadows composite into a dark slab around the book.
                  boxShadow:
                    active || animating
                      ? "0 28px 60px -26px rgba(0,0,0,0.85)"
                      : "none",
                  zIndex: animating ? 60 : active ? 50 : 10 + (count - p),
                  pointerEvents: active ? "auto" : "none",
                  backfaceVisibility: "hidden",
                  transition:
                    animating && !reduced
                      ? `transform ${BOOK_FLIP_MS}ms cubic-bezier(0.22, 0.68, 0, 1), opacity ${BOOK_FLIP_MS}ms ease-out`
                      : "none",
                  backgroundImage:
                    "radial-gradient(circle at 14% 16%, rgba(0,0,0,0.045), transparent 42%), radial-gradient(circle at 88% 84%, rgba(0,0,0,0.05), transparent 40%)",
                }}
              >
                <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-[#05060a] ring-1 ring-black/30 sm:w-[58%]">
                    <div className="absolute inset-0">
                      <SafeImage
                        src={page.src}
                        alt={page.alt}
                        className="h-full w-full"
                        imgClassName="h-full w-full object-contain"
                        eager={p === 0}
                      />
                    </div>
                  </div>

                  <div className="sm:w-[42%] sm:py-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-black/35">
                      {String(p + 1).padStart(2, "0")} — {page.tag}
                    </span>
                    <h3 className="mt-1.5 text-lg font-semibold tracking-tight text-[#0a1020] sm:text-xl">
                      {page.title}
                    </h3>
                    <p className="mt-2 text-[13px] leading-relaxed text-black/55 sm:text-sm">
                      {page.caption}
                    </p>
                    <span className="mt-4 hidden text-[11px] font-medium uppercase tracking-[0.16em] text-black/30 sm:block">
                      Page {p + 1} / {count}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {`Page ${index + 1} of ${count}: ${current.title}`}
      </p>

      <div className="mt-6 flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => go(-1)}
          aria-label="Previous page"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/70 transition-colors hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <div className="flex items-center gap-1.5">
          {BOOK_PAGES.map((page, p) => (
            <button
              key={page.src}
              type="button"
              onClick={() => jumpTo(p)}
              aria-label={`Go to page ${p + 1}: ${page.title}`}
              aria-current={p === index ? "true" : undefined}
              className={`h-1.5 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05060a] ${
                p === index ? "w-6 bg-brand-400" : "w-1.5 bg-white/20 hover:bg-white/40"
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => go(1)}
          aria-label="Next page"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/70 transition-colors hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
