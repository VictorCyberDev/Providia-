"use client";
/**
 * Landing scroll story (Motion board, note n3): 01 Find · 02 Match · 03 Apply with AI ·
 * 04 Get reminded.
 *
 * Desktop without reduced motion: GSAP + ScrollTrigger, lazy-loaded with a dynamic
 * import (never in the initial bundle). Each scene is 700px and pinned for 60% of its
 * height; the phone moves at 0.85× scroll speed and the copy fades in 12px.
 * Mobile or reduced motion: no pinning — scenes simply stack with fade-ins.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/cn";
import { useCalmMotion, useVariants } from "@/lib/motion";
import { useMedia } from "@/lib/useMedia";
import { ExploreScreen, MatchScreen, StatementScreen, TodayScreen } from "./Phones";

interface Scene {
  id: string;
  kicker: string;
  title: string;
  body: string;
  phone: ReactNode;
  phoneFirst: boolean;
}

const SCENES: Scene[] = [
  {
    id: "find",
    kicker: "01 · FIND",
    title: "Hundreds of pages read daily. Local first.",
    body: "We scan official scholarship pages, check them, and sort them into what’s near you, across Africa, and worldwide.",
    phone: <ExploreScreen />,
    phoneFirst: false,
  },
  {
    id: "match",
    kicker: "02 · MATCH",
    title: "A match score you can check.",
    body: "Every score shows its reasons: your level, course, results and country. And it tells you exactly what’s missing.",
    phone: <MatchScreen />,
    phoneFirst: true,
  },
  {
    id: "apply",
    kicker: "03 · APPLY WITH AI",
    title: "Your story, drafted in your voice.",
    body: "Answer three questions. Get a strong first draft you edit and own. Nothing is ever submitted for you.",
    phone: <StatementScreen />,
    phoneFirst: false,
  },
  {
    id: "remind",
    kicker: "04 · GET REMINDED",
    title: "Deadlines, handled quietly.",
    body: "Routines like “7 days before, remind me and open the draft”. In-app and push, with quiet hours. Never SMS.",
    phone: <TodayScreen />,
    phoneFirst: true,
  },
];

export function ScrollStory() {
  const calm = useCalmMotion();
  const desktop = useMedia("(min-width: 1024px)");
  const pinned = desktop && !calm;
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pinned || !root.current) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (cancelled || !root.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const ctx = gsap.context(() => {
        root.current!.querySelectorAll<HTMLElement>("[data-scene]").forEach((scene) => {
          const copy = scene.querySelector("[data-copy]");
          const phone = scene.querySelector("[data-phone]");
          const pinFor = scene.offsetHeight * 0.6;
          ScrollTrigger.create({ trigger: scene, start: "center center", end: `+=${pinFor}`, pin: true, pinSpacing: true });
          if (copy) {
            gsap.fromTo(
              copy,
              { opacity: 0, y: 12 },
              { opacity: 1, y: 0, duration: 0.7, ease: "power2.inOut", scrollTrigger: { trigger: scene, start: "top 75%", toggleActions: "play none none reverse" } },
            );
          }
          if (phone) {
            // 0.85× scroll speed: drift down by 15% of the distance scrolled through the scene.
            const travel = scene.offsetHeight * 0.15;
            gsap.fromTo(phone, { y: -travel / 2 }, { y: travel / 2, ease: "none", scrollTrigger: { trigger: scene, start: "top bottom", end: "bottom top", scrub: true } });
          }
        });
      }, root);
      cleanup = () => ctx.revert();
    })();
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [pinned]);

  return (
    <div id="how-it-works" ref={root} className="scroll-mt-20" data-story={pinned ? "pinned" : "stacked"}>
      <h2 className="sr-only">How Providia works</h2>
      {SCENES.map((s) => (
        <SceneBlock key={s.id} scene={s} pinned={pinned} />
      ))}
    </div>
  );
}

function SceneBlock({ scene, pinned }: { scene: Scene; pinned: boolean }) {
  const v = useVariants();
  const copy = (
    <>
      <span className="tabular text-[15px] font-bold text-accent-soft-ink">{scene.kicker}</span>
      <h3 className="text-[34px] font-[740] leading-[38px] tracking-[-0.04em] lg:text-[52px] lg:leading-[56px]">{scene.title}</h3>
      <p className="max-w-[520px] text-[17px] leading-[26px] text-ink-2 lg:text-[20px] lg:leading-[30px]">{scene.body}</p>
    </>
  );
  const phone = (
    <div className="relative flex justify-center">
      <div aria-hidden className="pv-glow absolute top-10 size-[380px] rounded-full lg:size-[460px]" />
      <div data-phone className="relative">
        {scene.phone}
      </div>
    </div>
  );

  return (
    <section
      data-scene={scene.id}
      aria-labelledby={`scene-${scene.id}`}
      className="mx-auto grid max-w-[1440px] items-center gap-10 px-5 py-14 lg:h-[700px] lg:grid-cols-2 lg:gap-20 lg:px-[120px] lg:py-0"
    >
      {pinned ? (
        <div data-copy className={cn("flex flex-col gap-4 lg:gap-[18px]", scene.phoneFirst ? "lg:order-2" : "lg:order-1")} id={`scene-${scene.id}`}>
          {copy}
        </div>
      ) : (
        <motion.div
          id={`scene-${scene.id}`}
          className={cn("flex flex-col gap-4 lg:gap-[18px]", scene.phoneFirst ? "lg:order-2" : "lg:order-1")}
          variants={v}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.4 }}
        >
          {copy}
        </motion.div>
      )}
      {pinned ? (
        <div className={scene.phoneFirst ? "lg:order-1" : "lg:order-2"}>{phone}</div>
      ) : (
        <motion.div className={scene.phoneFirst ? "lg:order-1" : "lg:order-2"} variants={v} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }}>
          {phone}
        </motion.div>
      )}
    </section>
  );
}
