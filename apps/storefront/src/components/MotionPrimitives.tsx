'use client';

import React from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';

export const LUXURY_EASE = [0.22, 1, 0.36, 1] as const;
export const REVEAL_EASE = [0.16, 1, 0.3, 1] as const;

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function RevealBlock({
  children,
  delay = 0,
  className,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 18 }}
      whileInView={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{
        duration: reduced ? 0.18 : 0.68,
        delay: reduced ? 0 : delay,
        ease: REVEAL_EASE,
      }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
}

export function StaggerCard({
  children,
  index,
  className,
  style,
}: {
  children: React.ReactNode;
  index: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const reduced = useReducedMotion();
  const cappedDelay = Math.min(index, 7) * 0.065;

  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
      whileInView={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{
        duration: reduced ? 0.18 : 0.56,
        delay: reduced ? 0 : cappedDelay,
        ease: REVEAL_EASE,
      }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
}
