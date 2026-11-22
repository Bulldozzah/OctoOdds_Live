import { motion, useInView, type Variants } from "motion/react";
import type { ElementType, ReactNode, RefObject } from "react";

/**
 * Reveals its content when `timelineRef` scrolls into view, staggered by
 * `animationNum` through the variants' custom index.
 */
export function TimelineContent({
  as = "div",
  animationNum,
  timelineRef,
  customVariants,
  className,
  children,
}: {
  as?: "div" | "h1" | "h2" | "h3" | "p" | "span" | "section";
  animationNum: number;
  timelineRef: RefObject<HTMLElement | null>;
  customVariants?: Variants;
  className?: string;
  children?: ReactNode;
}) {
  const inView = useInView(timelineRef, { once: true });
  const variants: Variants = customVariants ?? {
    visible: (i: number) => ({ y: 0, opacity: 1, transition: { delay: i * 0.15 } }),
    hidden: { y: -12, opacity: 0 },
  };
  const Tag = motion[as] as ElementType;
  return (
    <Tag
      custom={animationNum}
      initial="hidden"
      animate={inView ? "visible" : "hidden"}
      variants={variants}
      className={className}
    >
      {children}
    </Tag>
  );
}
