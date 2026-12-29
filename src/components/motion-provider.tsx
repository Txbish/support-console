"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

/** Turns off movement, but not fades, for people who ask for less motion. */
export const MotionProvider = ({ children }: { children: ReactNode }) => (
  <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 420, damping: 38 }}>
    {children}
  </MotionConfig>
);
