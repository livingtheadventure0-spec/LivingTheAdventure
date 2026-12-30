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
 * - every name sits under its icon, since phones have no hover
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
  /** Slid off the bottom of the screen, while the visitor scrolls down. */
  away?: boolean;
  className?: string;
}

const LumaBar = ({ items, activeId, onSelect, compact = false, away = false, className = "" }: LumaBarProps) => {
  const active = Math.max(0, items.findIndex((item) => item.id === activeId));

  return (
    <nav
      aria-label="Explore"
      className={`fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 transition-[translate] duration-300 ease-out motion-reduce:transition-none ${away ? "translate-y-[calc(100%+3rem)]" : "translate-y-0"} ${className}`}
    >
      <div
        className={`relative flex items-center justify-center bg-black/40 backdrop-blur-2xl rounded-full shadow-xl shadow-black/50 border border-white/15 transition-[padding,gap] duration-300 ease-out ${
          compact ? "gap-0 px-2 py-1" : "gap-0.5 px-3 py-2"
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
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item)}
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
              className={`relative z-10 flex flex-col items-center justify-center rounded-full outline-none transition-[width,height,color] duration-300 ease-out focus-visible:ring-2 focus-visible:ring-white/70 ${
                compact ? "w-11 h-10" : "w-[60px] h-12"
              } ${isActive ? "text-amber-300" : "text-gray-300 active:text-white"}`}
            >
              <motion.span
                className="flex"
                whileTap={{ scale: 0.9 }}
                animate={{ scale: isActive ? 1.12 : compact ? 0.85 : 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
              >
                {item.icon}
              </motion.span>

              {/* Name under the icon; folds away while the bar is small */}
              <span
                className={`max-w-[60px] overflow-hidden text-ellipsis whitespace-nowrap text-[11px] leading-[14px] transition-[max-height,margin,opacity] duration-300 ease-out ${
                  compact ? "max-h-0 mt-0 opacity-0" : "max-h-[14px] mt-1 opacity-100"
                } ${isActive ? "font-semibold" : "font-medium"}`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default LumaBar;
