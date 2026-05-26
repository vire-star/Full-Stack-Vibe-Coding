/*
 * ============================================================
 *  src/models/habit.model.js — Mongoose Habit Schema
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Defines the Mongoose schema (blueprint) for a Habit
 *    document in MongoDB. Every habit stored in the database
 *    follows this shape with validation, default values, and
 *    helper methods attached.
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Route handlers (go in src/routes/)
 *    ❌ Business logic (go in controllers/services)
 *    ❌ Database connection logic (go in src/config/database.js)
 *    ❌ Express middleware
 *
 *  REAL-WORLD ANALOGY:
 *    This is the architectural blueprint for a building. It
 *    defines every room (field), what each room is for (comment),
 *    the building code requirements (validation), and built-in
 *    features like fire alarms (methods/virtuals). The actual
 *    buildings (documents) are constructed from this blueprint.
 * ============================================================
 */

import mongoose from "mongoose";

/*
 *  Valid options for the frequency field.
 *  We use an object with values AND labels so we can show
 *  bilingual error messages easily.
 */
export const FREQUENCY_OPTIONS = {
  DAILY: "daily",
  WEEKLY: "weekly",
};

/*
 *  Valid days of the week for targetDays.
 *  Kept in a Set for O(1) lookup during validation.
 */
const VALID_DAYS = new Set([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

/*
 *  Reusable bilingual error message builder.
 *  Returns Hindi + English so users from either background
 *  understand the error clearly.
 */
const msg = (en, hi) => `${en} / ${hi}`;

/* ============================================================
 *  Habit Schema Definition
 *  ------------------------------------------------------------
 *  Each field is annotated with WHY it exists so future
 *  developers don't have to guess the intent.
 * ============================================================
 */
const habitSchema = new mongoose.Schema(
  {
    /*
     *  title — The name of the habit (e.g. "Drink 8 glasses of water")
     *  WHY: Users need a clear, concise label to identify each habit.
     *       Without a title, a habit is meaningless in the list view.
     */
    title: {
      type: String,
      required: [
        true,
        msg(
          "Habit title is required",
          "आदत का शीर्षक आवश्यक है"
        ),
      ],
      trim: true,
      maxlength: [
        100,
        msg(
          "Title cannot exceed 100 characters",
          "शीर्षक 100 अक्षरों से अधिक नहीं हो सकता"
        ),
      ],
      /*
       *  Custom validator to catch titles that are only whitespace.
       *  Mongoose's `required` passes for "   " because it's a
       *  non-empty string, so we add a manual check.
       */
      validate: {
        validator: function (v) {
          return v.trim().length > 0;
        },
        message: msg(
          "Title cannot be empty or only spaces",
          "शीर्षक खाली या केवल स्पेस नहीं हो सकता"
        ),
      },
    },

    /*
     *  description — Optional notes or motivation for the habit.
     *  WHY: Users may want to add context (e.g. why they started,
     *       what benefits they expect). This increases commitment
     *       and helps with habit retention research (BJ Fogg's
     *       behavior model shows that clarity improves adherence).
     */
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: [
        500,
        msg(
          "Description cannot exceed 500 characters",
          "विवरण 500 अक्षरों से अधिक नहीं हो सकता"
        ),
      ],
    },

    /*
     *  frequency — How often the habit is expected to be done.
     *  WHY: Different habits have different rhythms. "Read daily"
     *       vs "Go grocery shopping weekly" need different tracking.
     *       The frontend uses this to decide the calendar view.
     */
    frequency: {
      type: String,
      enum: {
        values: Object.values(FREQUENCY_OPTIONS),
        message: msg(
          "Frequency must be 'daily' or 'weekly'",
          "आवृत्ति 'daily' या 'weekly' होनी चाहिए"
        ),
      },
      default: FREQUENCY_OPTIONS.DAILY,
    },

    /*
     *  targetDays — Which days of the week this habit should be done.
     *  WHY: A "workout" habit might target Mon/Wed/Fri, but a
     *       "meditate" habit targets every day. The frontend uses
     *       this to show which days are "expected" vs "completed".
     *       This enables partial-week frequency tracking.
     *
     *  EXAMPLE: ['monday', 'wednesday', 'friday']
     */
    targetDays: {
      type: [
        {
          type: String,
          lowercase: true,
          validate: {
            validator: function (v) {
              return VALID_DAYS.has(v);
            },
            message: msg(
              '"{VALUE}" is not a valid day. Use: monday, tuesday, wednesday, thursday, friday, saturday, sunday',
              '"{VALUE}" मान्य दिन नहीं है। उपयोग करें: monday, tuesday, wednesday, thursday, friday, saturday, sunday'
            ),
          },
        },
      ],
      default: [],
      /*
       *  Validate that there are no duplicate days in the array.
       *  WHY: Selecting 'monday' twice is confusing and meaningless.
       */
      validate: {
        validator: function (days) {
          return new Set(days).size === days.length;
        },
        message: msg(
          "Duplicate days are not allowed in targetDays",
          "targetDays में एक ही दिन दो बार नहीं चुना जा सकता"
        ),
      },
    },

    /*
     *  streak — Current consecutive completions count.
     *  WHY: Streaks are the #1 gamification driver in habit apps.
     *       They leverage "loss aversion" — users don't want to
     *       break the streak. This field is updated every time a
     *       habit is completed and recalculated if missed.
     */
    streak: {
      type: Number,
      default: 0,
      min: [
        0,
        msg(
          "Streak cannot be negative",
          "स्ट्रीक नकारात्मक नहीं हो सकती"
        ),
      ],
    },

    /*
     *  longestStreak — The highest streak ever achieved.
     *  WHY: This is a separate field from current streak because
     *       users want to see their personal best. It provides
     *       motivation ("I hit 30 days before, I can do it again")
     *       and is a key metric for habit analytics.
     *
     *  NOTE: This only increases, never decreases.
     */
    longestStreak: {
      type: Number,
      default: 0,
      min: [
        0,
        msg(
          "Longest streak cannot be negative",
          "सबसे लंबी स्ट्रीक नकारात्मक नहीं हो सकती"
        ),
      ],
    },

    /*
     *  completedDates — Array of dates when the habit was done.
     *  WHY: This is the raw data that drives streak calculation,
     *       the calendar heatmap, and "isCompletedToday" check.
     *       Storing as an array of dates (instead of a single
     *       counter) gives us full history for analytics.
     *
     *  USAGE: Push today's date on completion. Sort descending
     *         for streak calculation in helpers.js.
     */
    completedDates: {
      type: [
        {
          type: Date,
          /*
           *  Prevent future dates (unless you have a time machine).
           *  WHY: A completion date in the future breaks streak
           *       logic and allows cheating the habit tracker.
           */
          validate: {
            validator: function (v) {
              const tomorrow = new Date();
              tomorrow.setDate(tomorrow.getDate() + 1);
              tomorrow.setHours(0, 0, 0, 0);
              return v <= tomorrow;
            },
            message: msg(
              "Completion date cannot be in the future",
              "पूर्णता तिथि भविष्य की नहीं हो सकती"
            ),
          },
        },
      ],
      default: [],
    },

    /*
     *  isActive — Soft-delete / archival flag.
     *  WHY: Users should be able to "pause" or archive a habit
     *       without losing its history. Hard-deleting a 200-day
     *       streak habit would be devastating. When isActive is
     *       false, the habit hides from the main view but all
     *       data is preserved.
     */
    isActive: {
      type: Boolean,
      default: true,
    },

    /*
     *  userId — Reference to the User who owns this habit.
     *  WHY: In a multi-user app, every habit must be scoped to
     *       a user. Without this, User A would see User B's
     *       habits. The ObjectId reference enables Mongoose's
     *       .populate() to fetch the user's details when needed.
     *
     *  NOTE: The User model must be created separately.
     *        Reference: 'User' → src/models/user.model.js
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [
        true,
        msg(
          "User ID is required — every habit must belong to a user",
          "उपयोगकर्ता आईडी आवश्यक है — हर आदत किसी उपयोगकर्ता की होनी चाहिए"
        ),
      ],
      index: true,
    },
  },
  {
    /*
     *  timestamps: true
     *  WHY: Automatically adds createdAt and updatedAt fields.
     *       Every habit needs to know when it was created
     *       (for sorting, "new" badges) and when it was last
     *       updated (for conflict resolution, "last modified"
     *       displays). Mongoose handles both perfectly.
     *
     *  WHAT IT DOES:
     *    - createdAt: Set once on document creation. Never changes.
     *    - updatedAt: Updated on every save(). Great for caching.
     */
    timestamps: true,

    /*
     *  toJSON: { virtuals: true }
     *  WHY: When this document is serialized to JSON (e.g., via
     *       res.json()), virtual fields are excluded by default.
     *       Setting this ensures our `isCompletedToday` virtual
     *       is included in API responses without extra work.
     */
    toJSON: { virtuals: true },

    /*
     *  toObject: { virtuals: true }
     *  WHY: Same as above, but for when you call .toObject()
     *       on a document. Consistency matters.
     */
    toObject: { virtuals: true },
  }
);

/* ============================================================
 *  INDEXES
 *  ------------------------------------------------------------
 *  WHY:
 *    Without indexes, MongoDB does a "collection scan" (looks
 *    at EVERY document) to find matching habits. For a user
 *    with 10,000 habits, this is catastrophically slow.
 *    Indexes create efficient lookup trees.
 *
 *  We create two indexes:
 *    1. userId + createdAt → Composite index for the main
 *       query: "get all habits for user X, sorted by date".
 *       This covers the most common query pattern.
 *    2. userId only → For simple "get user's habits" queries
 *       without sorting requirements.
 * ============================================================
 */

/*
 *  Primary query index: Fetch habits by user, sorted by recency.
 *  This is the index that will be used for:
 *    Habit.find({ userId }).sort({ createdAt: -1 })
 */
habitSchema.index({ userId: 1, createdAt: -1 });

/*
 *  Secondary index: Standalone userId lookups are already
 *  covered by the composite index above, but an explicit
 *  index is still useful for count queries or when the
 *  query planner prefers it.
 */
habitSchema.index({ userId: 1 });

/* ============================================================
 *  VIRTUAL: isCompletedToday
 *  ------------------------------------------------------------
 *  WHAT IT IS:
 *    A virtual field (not stored in MongoDB) that checks if
 *    the habit has been completed today.
 *
 *  WHY A VIRTUAL (not a stored field)?
 *    Storing "isCompletedToday" would require updating it
 *    every day at midnight — a maintenance nightmare and an
 *    opportunity for bugs. Computing it on-the-fly from
 *    completedDates is always accurate and needs zero upkeep.
 *
 *  USAGE:
 *    const habit = await Habit.findById(id);
 *    console.log(habit.isCompletedToday); // true / false
 *
 *  HOW IT WORKS:
 *    Takes today's date (midnight), checks if any entry in
 *    completedDates has the same year/month/day.
 * ============================================================
 */
habitSchema.virtual("isCompletedToday").get(function () {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return this.completedDates.some((date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d.getTime() === today.getTime();
  });
});

/* ============================================================
 *  INSTANCE METHOD: markCompleted()
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Marks the habit as completed for today. If already
 *    completed, it's a no-op (no duplicate dates).
 *
 *  WHY A METHOD (not a separate controller function)?
 *    This logic is tightly coupled to the schema. Putting it
 *    on the model instance ensures any code that completes
 *    a habit follows the same rules. DRY principle.
 *
 *  WHAT IT HANDLES:
 *    1. Idempotency — completing twice doesn't break anything
 *    2. Streak update — increments current streak
 *    3. Longest streak — updates personal best if beaten
 *
 *  USAGE:
 *    const habit = await Habit.findById(id);
 *    await habit.markCompleted();
 *    await habit.save();
 *
 *  RETURNS:
 *    { alreadyCompleted: boolean } — useful for the frontend
 *    to show different messages ("Done!" vs "Already done ✅")
 * ============================================================
 */
habitSchema.methods.markCompleted = function () {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  /*
   *  Check for duplicate — don't add today if it's already there.
   *  This keeps the array clean and streak logic simple.
   */
  const alreadyCompleted = this.completedDates.some((date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d.getTime() === today.getTime();
  });

  if (alreadyCompleted) {
    return { alreadyCompleted: true };
  }

  /*
   *  Add today's date to the completed array.
   *  We push the actual Date object, not the string,
   *  so Mongoose stores it as an ISODate in MongoDB.
   */
  this.completedDates.push(today);

  /*
   *  Streak logic:
   *    - If yesterday was completed, increment the streak.
   *    - If yesterday was NOT completed (and it's not the
   *      very first completion), reset streak to 1.
   *    - Always update longestStreak if current streak > PB.
   *
   *  HOW WE FIND "YESTERDAY":
   *    Sort completedDates descending, look at position [1]
   *    (index 0 is today, which we just added).
   */
  const sorted = [...this.completedDates]
    .map((d) => new Date(d))
    .sort((a, b) => b - a);

  if (sorted.length >= 2) {
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);

    const lastDate = new Date(sorted[1]);
    lastDate.setHours(0, 0, 0, 0);

    if (lastDate.getTime() === yesterday.getTime()) {
      /*
       *  Consecutive day — streak continues!
       *  Current streak was already incremented by
       *  yesterday's completion, so we just add 1.
       */
      this.streak += 1;
    } else {
      /*
       *  Streak broken — either a gap or first completion
       *  in a while. Reset to 1 (today).
       */
      this.streak = 1;
    }
  } else {
    /*
     *  First-ever completion for this habit.
     *  Streak starts at 1.
     */
    this.streak = 1;
  }

  /*
   *  Update personal best if current streak beats it.
   *  longestStreak is monotonic — it only goes up.
   */
  if (this.streak > this.longestStreak) {
    this.longestStreak = this.streak;
  }

  return { alreadyCompleted: false };
};

/* ============================================================
 *  Pre-save Hook — Data integrity checks
 *  ------------------------------------------------------------
 *  WHY:
 *    Ensures critical invariants before any save operation:
 *    1. longestStreak can never accidentally decrease (e.g., due
 *       to a bug or manual data manipulation).
 *    2. Streak is never negative.
 *
 *  This is a safety net — if a developer writes bad update logic
 *  elsewhere, this hook catches it.
 * ============================================================
 */
habitSchema.pre("save", function (next) {
  this.streak = Math.max(0, this.streak);
  this.longestStreak = Math.max(this.longestStreak, this.streak);
  next();
});

/* ============================================================
 *  Static Method: findByUser()
 *  ------------------------------------------------------------
 *  WHY:
 *    Convenience method for the most common query pattern.
 *    Instead of writing Habit.find({ userId, isActive: true })
 *    every time, callers can use Habit.findByUser(userId).
 *
 *  BENEFITS:
 *    - Single source of truth for what "user's active habits" means
 *    - If we add soft-delete or visibility rules later, change
 *      it here and every caller is automatically updated
 * ============================================================
 */
habitSchema.statics.findByUser = function (userId) {
  return this.find({ userId, isActive: true }).sort({ createdAt: -1 });
};

/*
 *  Compile the schema into a Model and export it.
 *  Mongoose models are the constructors we use to create,
 *  read, update, and delete documents in the "habits"
 *  collection (Mongoose pluralizes "Habit" → "habits").
 */
const Habit = mongoose.model("Habit", habitSchema);

export default Habit;
