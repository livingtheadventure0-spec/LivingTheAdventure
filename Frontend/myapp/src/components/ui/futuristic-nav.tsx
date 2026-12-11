"use client";

import React from "react";
// `motion` is the current name of framer-motion (same API), already used by the site.
import { motion } from "motion/react";

/**
 * LumaBar: a floating glass bottom bar with a glowing light under the chosen icon.
 * Based on the pasted futuristic-nav component, adapted for Living The Adventure:
 * - items, the chosen one and taps come from the parent (the site's router)
 * - sized to fit a phone (5 buttons in 343px)
 * - dark styling always on (the site is dark), glow in the site's yellow
 * - the chosen item's name shows above it, since phones have no hover
 */

export interface LumaBarItem {
  id: string;
  icon: React.ReactNode;
  label: string;
}

interface LumaBarProps {
  items: LumaBarItem[];
  activeId?: string;
  onSelect: (item: LumaBarItem) => void;
  /** Smaller bar, e.g. while the page is being scrolled down. */
  compact?: boolean;
  className?: string;
}

const LumaBar = ({ items, activeId, onSelect, compact = false, className = "" }: LumaBarProps) => {
  const active = Math.max(0, items.findIndex((item) => item.id === activeId));

  return (
    <nav
      aria-label="Explore"
      className={`fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 ${className}`}
    >
      <div
        className={`relative flex items-center justify-center bg-black/40 backdrop-blur-2xl rounded-full shadow-xl shadow-black/50 border border-white/15 transition-[padding,gap] duration-300 ease-out ${
          compact ? "gap-0 px-2 py-1" : "gap-1 px-3 py-2"
        }`}
      >
        {/* Active indicator glow */}
        <motion.div
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-full blur-2xl opacity-70 -z-10 bg-gradient-to-r from-amber-300 to-amber-500 transition-[width,height] duration-300 ${compact ? "w-11 h-11" : "w-16 h-16"}`}
          initial={false}
          animate={{
            left: `calc(${active * (100 / items.length)}% + ${100 / items.length / 2}%)`,
            translateX: "-50%",
          }}
          transition={{ type: "spring", stiffness: 500, damping: 30 }}
        />

        {items.map((item, index) => {
          const isActive = index === active && activeId !== undefined;
          return (
            <div key={item.id} className="relative flex flex-col items-center group">
              <motion.button
                type="button"
                onClick={() => onSelect(item)}
                aria-label={item.label}
                aria-current={isActive ? "page" : undefined}
                whileTap={{ scale: 0.9 }}
                animate={{ scale: isActive ? (compact ? 1.15 : 1.3) : compact ? 0.85 : 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
                className={`flex items-center justify-center relative z-10 transition-[width,height,color] duration-300 ease-out ${compact ? "w-11 h-10" : "w-[58px] h-12"} outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-full ${
                  isActive ? "text-amber-300" : "text-gray-300 active:text-white"
                }`}
              >
                {item.icon}
              </motion.button>

              {/* Name: always shown for the chosen item, on hover for the rest */}
              <span
                className={`pointer-events-none absolute bottom-full mb-2 px-2 py-1 text-[11px] font-semibold rounded-md bg-gray-200 text-black whitespace-nowrap transition-opacity ${
                  isActive && !compact ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                }`}
              >
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </nav>
  );
};

export default LumaBar;
