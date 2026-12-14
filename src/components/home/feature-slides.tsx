"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const REDUCE = "(prefers-reduced-motion: reduce)";
function subscribeMotion(onChange: () => void) {
  const m = window.matchMedia(REDUCE);
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
}

/**
 * A featured picture that slides through a few photos (cross-fade with a slow drift), each with a
 * short story caption on a solid tag so it reads on any photo. It keeps going under the pointer,
 * only runs while on screen, and stays on the first photo for people who prefer less motion.
 */
export function FeatureSlides({ images, label, interval = 5000, className = "aspect-[16/11]" }: {
  images: { src: string; alt: string; caption: string }[]; label: string; interval?: number; className?: string;
}) {
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const still = useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCE).matches, () => false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (still || !visible || images.length < 2) return;
    const id = window.setInterval(() => setActive((n) => (n + 1) % images.length), interval);
    return () => window.clearInterval(id);
  }, [still, visible, images.length, interval]);

  return (
    <div ref={box} role="group" aria-roledescription="slideshow" aria-label={label}
      className={`relative isolate overflow-hidden bg-black/20 ${className}`}>
      {images.map((img, i) => (
        <div key={img.src} aria-hidden={i !== active} className={`absolute inset-0 transition-opacity duration-1000 ease-out ${i === active ? "opacity-100" : "opacity-0"}`}>
          <Image src={img.src} alt={i === active ? img.alt : ""} fill sizes="(min-width: 1024px) 40vw, 100vw"
            className={`object-cover transition-transform ease-linear ${i === active && !still ? "scale-110 duration-[6500ms]" : "scale-100 duration-700"}`} />
        </div>
      ))}
      {/* The caption for the photo on show, on a solid tag. */}
      <p aria-live="polite" className="absolute bottom-4 left-4 right-4 sm:bottom-5 sm:left-5 sm:right-auto sm:max-w-[85%]">
        <span key={active} className="inline-block animate-[rise_.5s_ease-out_both] rounded-xl bg-white px-3.5 py-2 text-[15px] font-semibold leading-snug text-ink shadow-lg">
          {images[active]?.caption}
        </span>
      </p>
      {images.length > 1 ? (
        <div className="absolute right-3 top-3 flex gap-1 rounded-full bg-black/45 px-2 py-1 backdrop-blur-sm">
          {images.map((img, i) => (
            <button key={img.src} type="button" onClick={() => setActive(i)} aria-label={`${i + 1} / ${images.length}: ${img.caption}`} aria-current={i === active}
              className="group grid h-5 place-items-center">
              <span className={`block h-1.5 rounded-full transition-all duration-500 ${i === active ? "w-6 bg-white" : "w-1.5 bg-white/60 group-hover:bg-white"}`} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
