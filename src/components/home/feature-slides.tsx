"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

const REDUCE = "(prefers-reduced-motion: reduce)";
function subscribeMotion(onChange: () => void) {
  const m = window.matchMedia(REDUCE);
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
}

/**
 * A featured picture that slides through a few photos (cross-fade with a slow drift). It keeps
 * going under the pointer, only runs while on screen, and stays on the first photo for people who
 * prefer less motion. Dots pick a photo. `children` is laid over the bottom of the picture.
 */
export function FeatureSlides({ images, label, children, interval = 5500 }: {
  images: { src: string; alt: string }[]; label: string; children?: ReactNode; interval?: number;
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
      className="relative isolate h-full min-h-[22rem] overflow-hidden rounded-3xl bg-ink sm:min-h-[26rem]">
      {images.map((img, i) => (
        <div key={img.src} aria-hidden={i !== active} className={`absolute inset-0 transition-opacity duration-1000 ease-out ${i === active ? "opacity-100" : "opacity-0"}`}>
          <Image src={img.src} alt={i === active ? img.alt : ""} fill sizes="(min-width: 1024px) 42vw, 100vw"
            className={`object-cover transition-transform ease-linear ${i === active && !still ? "scale-110 duration-[7000ms]" : "scale-100 duration-700"}`} />
        </div>
      ))}
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/5" />
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-6 text-white sm:p-8">
        {children}
        {images.length > 1 ? (
          <div className="flex gap-1.5">
            {images.map((img, i) => (
              <button key={img.src} type="button" onClick={() => setActive(i)} aria-label={`${i + 1} / ${images.length}`} aria-current={i === active}
                className="group grid h-6 place-items-center">
                <span className={`block h-1 rounded-full transition-all duration-500 ${i === active ? "w-8 bg-white" : "w-3 bg-white/50 group-hover:bg-white/80"}`} />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
