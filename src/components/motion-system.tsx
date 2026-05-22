"use client";

import { motion, useReducedMotion, type Transition, type Variants } from "framer-motion";
import type { ReactNode } from "react";

const motionEase: [number, number, number, number] = [0.22, 0.72, 0, 1];

const pageVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.34,
      ease: motionEase,
      when: "beforeChildren",
      staggerChildren: 0.05,
    },
  },
};

const sectionVariants: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.992 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.28, ease: motionEase },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: motionEase },
  },
};

type MotionElementProps = {
  children: ReactNode;
  className?: string;
  id?: string;
  delay?: number;
};

function buildDelayedTransition(delay = 0): Transition {
  return { duration: 0.28, delay, ease: motionEase };
}

export function MotionPage({ children, className }: { children: ReactNode; className?: string }) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div initial="hidden" animate="visible" variants={pageVariants} className={className}>
      {children}
    </motion.div>
  );
}

export function MotionSection({ children, className, id, delay = 0 }: MotionElementProps) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <section id={id} className={className}>{children}</section>;
  }

  return (
    <motion.section
      id={id}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.18 }}
      variants={sectionVariants}
      transition={buildDelayedTransition(delay)}
      className={className}
    >
      {children}
    </motion.section>
  );
}

export function MotionGroup({ children, className }: { children: ReactNode; className?: string }) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.045,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function MotionItem({ children, className, delay = 0 }: Omit<MotionElementProps, "id">) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div variants={itemVariants} transition={buildDelayedTransition(delay)} className={className}>
      {children}
    </motion.div>
  );
}

export function MotionCard({ children, className, delay = 0 }: Omit<MotionElementProps, "id">) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3, transition: { duration: 0.18, ease: motionEase } }}
      viewport={{ once: true, amount: 0.2 }}
      transition={buildDelayedTransition(delay)}
      className={className}
    >
      {children}
    </motion.div>
  );
}
