/*
 * ============================================================
 *  src/utils/helpers.js — Utility / Helper Functions
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Houses small, reusable pure functions that don't belong
 *    to any single feature. Think of it as your tool shed.
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Feature-specific code (put it in the relevant
 *       controller, model, or service)
 *    ❌ Express middleware
 *    ❌ Database connection logic
 *    ❌ Route definitions
 *
 *  REAL-WORLD ANALOGY:
 *    A Swiss Army knife. It has a blade, a corkscrew, and
 *    tweezers — you grab whichever tool you need in the moment
 *    and put it back when you're done.
 * ============================================================
 */

/**
 * formatDate — Converts a Date object to a YYYY-MM-DD string.
 *
 * Example:
 *   formatDate(new Date("2026-05-22")) → "2026-05-22"
 */
export const formatDate = (date) => {
  return date.toISOString().split("T")[0];
};

/**
 * calculateStreak — Counts consecutive days from today backward
 * given an array of date strings.
 *
 * Useful for displaying a "🔥 7-day streak" on the frontend.
 */
export const calculateStreak = (completedDates) => {
  if (!completedDates || completedDates.length === 0) return 0;

  // Sort descending (most recent first)
  const sorted = [...completedDates]
    .map((d) => new Date(d))
    .sort((a, b) => b - a);

  let streak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Check if the most recent date is today or yesterday
  const diff = Math.floor((today - sorted[0]) / (1000 * 60 * 60 * 24));
  if (diff > 1) return 0; // Streak broken if gap > 1 day

  for (let i = 0; i < sorted.length; i++) {
    if (i === 0) {
      streak++;
      continue;
    }
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const dayDiff = Math.floor((prev - curr) / (1000 * 60 * 60 * 24));
    if (dayDiff === 1) {
      streak++;
    } else {
      break;
    }
  }

  return streak;
};

/**
 * sanitizeInput — Strips leading/trailing whitespace and
 * collapses multiple spaces into one.
 */
export const sanitizeInput = (str) => {
  if (typeof str !== "string") return "";
  return str.trim().replace(/\s+/g, " ");
};
