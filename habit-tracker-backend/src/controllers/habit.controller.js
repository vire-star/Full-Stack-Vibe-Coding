/*
 * ============================================================
 *  src/controllers/habit.controller.js — Habit Controller
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Contains the async "handler" functions for each habit
 *    route. Each function talks to MongoDB via the Mongoose
 *    Habit model and sends back a JSON response.
 *
 *  MIGRATION NOTE:
 *    Previously used an in-memory array. Now uses real MongoDB
 *    operations with the Mongoose Habit model.
 *
 *  RESPONSE FORMAT (consistent across all endpoints):
 *    Success: { success: true,  data: {...}, message: "..." }
 *    Error:   { success: false, data: null,  message: "..." }
 *
 *  REAL-WORLD ANALOGY:
 *    A restaurant waiter. Takes your order (request), tells
 *    the kitchen (MongoDB), brings back the food (response).
 *    Now the kitchen is a real commercial kitchen (MongoDB)
 *    instead of a microwave (in-memory array).
 * ============================================================
 */

import Habit from "../models/habit.model.js";

/*
 *  USER ID FROM JWT
 *  ------------------------------------------------------------
 *  The auth middleware verifies the JWT from the httpOnly
 *  cookie and attaches the decoded userId to req.user.id.
 *  All controller functions use req.user.id to scope data
 *  to the authenticated user.
 *
 *  This ensures:
 *    1. User A can only see User A's habits
 *    2. User A can't access User B's habits by guessing IDs
 *    3. Every habit is created with the correct owner
 */

/* ============================================================
 *  GET /api/habits — Get all habits for the logged-in user
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Fetches all ACTIVE habits belonging to the current user,
 *    sorted newest-first. Inactive/archived habits are hidden
 *    from the default list view.
 *
 *  MONGOOSE OPERATION:
 *    Habit.find({ userId, isActive: true }).sort({ createdAt: -1 })
 *      - find() returns an array (empty array if none found)
 *      - .sort({ createdAt: -1 }) = newest documents first
 *      - The { userId } filter ensures User A never sees User B's data
 *
 *  STATUS CODES:
 *    200 OK → Always. Even an empty array is a valid response.
 * ============================================================
 *
 *  📥 REQUEST:  GET /api/habits
 *  📤 RESPONSE: 200 OK
 *  {
 *    "success": true,
 *    "data": [{ "_id": "...", "title": "Exercise", ... }],
 *    "message": "Habits fetched successfully"
 *  }
 */
export const getAllHabits = async (req, res) => {
  try {
    /*
     *  Use the static findByUser() method defined on our schema.
     *  This automatically filters by userId AND isActive: true,
     *  sorted by createdAt descending. It's equivalent to:
     *    Habit.find({ userId, isActive: true }).sort({ createdAt: -1 })
     */
    const habits = await Habit.findByUser(req.user.id);

    res.status(200).json({
      success: true,
      data: habits,
      message: "Habits fetched successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      data: null,
      message: "Failed to fetch habits",
    });
  }
};

/* ============================================================
 *  POST /api/habits — Create a new habit
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Creates a new Habit document in MongoDB with the data sent
 *    by the client. The userId is automatically assigned so the
 *    habit belongs to the authenticated user.
 *
 *  MONGOOSE OPERATION:
 *    const habit = new Habit(data);
 *    await habit.save();
 *      - Mongoose validates all fields BEFORE inserting
 *      - If validation fails, it throws a ValidationError
 *      - We catch that and return 400 with the error message
 *
 *  STATUS CODES:
 *    201 Created → Habit was successfully saved to MongoDB
 *    400 Bad Request → Mongoose validation failed
 * ============================================================
 *
 *  📥 REQUEST:  POST /api/habits
 *  Body: { "title": "Exercise", "frequency": "daily" }
 *
 *  📤 RESPONSE: 201 Created
 *  {
 *    "success": true,
 *    "data": { "_id": "...", "title": "Exercise", ... },
 *    "message": "Habit created successfully"
 *  }
 *
 *  📥 REQUEST:  POST /api/habits
 *  Body: { "title": "" }
 *
 *  📤 RESPONSE: 400 Bad Request
 *  {
 *    "success": false,
 *    "data": null,
 *    "message": "Habit title is required / आदत का शीर्षक आवश्यक है"
 *  }
 */
export const createHabit = async (req, res) => {
  try {
    const { title, description, frequency, targetDays } = req.body;

    /*
     *  Create a new Habit document (not yet saved to DB).
     *  Mongoose runs validation when .save() is called.
     *  We assign userId so every habit is tied to a user.
     */
    const habit = new Habit({
      title,
      description,
      frequency,
      targetDays,
      userId: req.user.id,
    });

    /*
     *  .save() inserts the document into the "habits" collection.
     *  If any field fails validation (e.g., title > 100 chars),
     *  Mongoose throws a ValidationError and nothing is written.
     */
    await habit.save();

    res.status(201).json({
      success: true,
      data: habit,
      message: "Habit created successfully",
    });
  } catch (error) {
    /*
     *  Mongoose ValidationError happens when:
     *    - required field missing (title)
     *    - maxlength exceeded
     *    - enum value invalid
     *    - custom validator failed
     *
     *  We extract the first error message (which is bilingual
     *  thanks to our schema) and return 400.
     *
     *  All other errors (DB connection issues, etc.) → 500.
     */
    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({
        success: false,
        data: null,
        message: messages[0],
      });
    }

    res.status(500).json({
      success: false,
      data: null,
      message: "Failed to create habit",
    });
  }
};

/* ============================================================
 *  GET /api/habits/:id — Get a single habit
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Finds one habit by its MongoDB _id, but only if it
 *    belongs to the current user. This prevents User A from
 *    accessing User B's habit by guessing the ID.
 *
 *  MONGOOSE OPERATION:
 *    Habit.findOne({ _id, userId })
 *      - Returns null if not found OR if it belongs to another user
 *      - Returns the document as a plain Mongoose object (with
 *        virtuals included thanks to toJSON config)
 *
 *  STATUS CODES:
 *    200 OK → Habit found and returned
 *    404 Not Found → No habit with this ID for this user
 * ============================================================
 *
 *  📥 REQUEST:  GET /api/habits/507f1f77bcf86cd799439012
 *  📤 RESPONSE: 200 OK
 *  {
 *    "success": true,
 *    "data": { "_id": "507f...", "title": "Exercise", ... },
 *    "message": "Habit fetched successfully"
 *  }
 */
export const getHabitById = async (req, res) => {
  try {
    /*
     *  findOne() with BOTH _id AND userId ensures:
     *    1. The habit exists  2. It belongs to this user
     *  This is our authorization check at the database level.
     */
    const habit = await Habit.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!habit) {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Habit not found",
      });
    }

    res.status(200).json({
      success: true,
      data: habit,
      message: "Habit fetched successfully",
    });
  } catch (error) {
    /*
     *  CastError happens when req.params.id is not a valid
     *  MongoDB ObjectId format (e.g., "abc" instead of
     *  "507f1f77bcf86cd799439011"). In that case, the habit
     *  definitely doesn't exist, so 404 is appropriate.
     */
    if (error.name === "CastError") {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Habit not found",
      });
    }

    res.status(500).json({
      success: false,
      data: null,
      message: "Failed to fetch habit",
    });
  }
};

/* ============================================================
 *  PUT /api/habits/:id — Update a habit
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Partially updates a habit document. Only the fields sent
 *    in the request body are changed — other fields stay as
 *    they were.
 *
 *  MONGOOSE OPERATION:
 *    Habit.findOneAndUpdate(filter, update, options)
 *      - filter: { _id, userId } — security check
 *      - update: { $set: { ...fields } } — only set what's sent
 *      - options: { new: true, runValidators: true }
 *          • new: true → return the UPDATED document (not the old one)
 *          • runValidators: true → re-run schema validation on update
 *
 *  WHY runValidators!
 *    Without this, Mongoose skips validation on update operations.
 *    A malicious client could set title to a 500-character string.
 *
 *  STATUS CODES:
 *    200 OK → Habit updated successfully
 *    400 Bad Request → Validation failed on the update
 *    404 Not Found → No habit with this ID
 * ============================================================
 *
 *  📥 REQUEST:  PUT /api/habits/507f1f77bcf86cd799439012
 *  Body: { "title": "Drink 10 glasses", "frequency": "daily" }
 *
 *  📤 RESPONSE: 200 OK
 *  {
 *    "success": true,
 *    "data": { "_id": "...", "title": "Drink 10 glasses", ... },
 *    "message": "Habit updated successfully"
 *  }
 */
export const updateHabit = async (req, res) => {
  try {
    /*
     *  Destructure only the fields that are allowed to be updated.
     *  This prevents the client from overwriting protected fields
     *  like streak, longestStreak, or userId.
     *
     *  ALLOWED UPDATE FIELDS:
     *    title, description, frequency, targetDays, isActive
     */
    const { title, description, frequency, targetDays, isActive } = req.body;

    /*
     *  Build the $set object dynamically — only include fields
     *  that were actually sent. This way, PUT behaves like PATCH
     *  and doesn't reset unspecified fields to undefined.
     */
    const updateFields = {};
    if (title !== undefined) updateFields.title = title;
    if (description !== undefined) updateFields.description = description;
    if (frequency !== undefined) updateFields.frequency = frequency;
    if (targetDays !== undefined) updateFields.targetDays = targetDays;
    if (isActive !== undefined) updateFields.isActive = isActive;

    /*
     *  findOneAndUpdate with userId filter = built-in auth.
     *  If the habit belongs to another user, it won't match
     *  the filter and the result will be null.
     *
     *  runValidators: true is CRITICAL — it re-checks the
     *  schema validation rules (maxlength, enum, etc.) on update.
     */
    const habit = await Habit.findOneAndUpdate(
      {
        _id: req.params.id,
        userId: req.user.id,
      },
      { $set: updateFields },
      { new: true, runValidators: true }
    );

    if (!habit) {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Habit not found",
      });
    }

    res.status(200).json({
      success: true,
      data: habit,
      message: "Habit updated successfully",
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({
        success: false,
        data: null,
        message: messages[0],
      });
    }

    if (error.name === "CastError") {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Habit not found",
      });
    }

    res.status(500).json({
      success: false,
      data: null,
      message: "Failed to update habit",
    });
  }
};

/* ============================================================
 *  DELETE /api/habits/:id — Delete a habit
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Permanently removes a habit document from MongoDB.
 *    Only the habit's owner can delete it.
 *
 *  MONGOOSE OPERATION:
 *    Habit.findOneAndDelete({ _id, userId })
 *      - Atomically finds and removes the document
 *      - Returns the deleted document (or null if not found)
 *      - The userId filter prevents cross-user deletion
 *
 *  STATUS CODES:
 *    200 OK → Habit deleted successfully
 *    404 Not Found → No habit with this ID
 * ============================================================
 *
 *  📥 REQUEST:  DELETE /api/habits/507f1f77bcf86cd799439012
 *  📤 RESPONSE: 200 OK
 *  {
 *    "success": true,
 *    "data": null,
 *    "message": "Habit deleted successfully"
 *  }
 */
export const deleteHabit = async (req, res) => {
  try {
    const habit = await Habit.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!habit) {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Habit not found",
      });
    }

    res.status(200).json({
      success: true,
      data: null,
      message: "Habit deleted successfully",
    });
  } catch (error) {
    if (error.name === "CastError") {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Habit not found",
      });
    }

    res.status(500).json({
      success: false,
      data: null,
      message: "Failed to delete habit",
    });
  }
};

/* ============================================================
 *  PATCH /api/habits/:id/complete — Mark habit as done today
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Marks a habit as completed for today using the schema's
 *    markCompleted() method. Updates streak, longestStreak,
 *    and pushes today's date to completedDates.
 *
 *  MONGOOSE OPERATION:
 *    1. Habit.findOne({ _id, userId }) — find the habit
 *    2. habit.markCompleted() — update in-memory document
 *    3. habit.save() — persist changes to MongoDB
 *
 *  WHY TWO STEPS (find + save) instead of findOneAndUpdate?
 *    Because markCompleted() is an instance method that needs
 *    access to the full document's state (completedDates array,
 *    current streak). findOneAndUpdate with $push is simpler
 *    but can't run our streak calculation logic.
 *
 *  STATUS CODES:
 *    200 OK → Habit marked as completed (or was already done)
 *    404 Not Found → No habit with this ID
 * ============================================================
 *
 *  📥 REQUEST:  PATCH /api/habits/507f1f77bcf86cd799439012/complete
 *  📤 RESPONSE: 200 OK
 *  {
 *    "success": true,
 *    "data": {
 *      "alreadyCompleted": false,
 *      "habit": { "_id": "...", "streak": 5, ... }
 *    },
 *    "message": "Habit marked as completed! 🔥"
 *  }
 *
 *  📥 REQUEST:  PATCH /api/habits/.../complete (already done today)
 *  📤 RESPONSE: 200 OK
 *  {
 *    "success": true,
 *    "data": {
 *      "alreadyCompleted": true,
 *      "habit": { "_id": "...", ... }
 *    },
 *    "message": "Habit was already completed today ✅"
 *  }
 */
export const markHabitComplete = async (req, res) => {
  try {
    const habit = await Habit.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!habit) {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Habit not found",
      });
    }

    /*
     *  Call the instance method defined on our schema.
     *  It returns { alreadyCompleted: boolean } and mutates
     *  the habit document in memory. We then call .save() to
     *  persist the changes.
     */
    const result = habit.markCompleted();
    await habit.save();

    const message = result.alreadyCompleted
      ? "Habit was already completed today ✅"
      : "Habit marked as completed! 🔥";

    res.status(200).json({
      success: true,
      data: {
        alreadyCompleted: result.alreadyCompleted,
        habit,
      },
      message,
    });
  } catch (error) {
    if (error.name === "CastError") {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Habit not found",
      });
    }

    res.status(500).json({
      success: false,
      data: null,
      message: "Failed to mark habit as complete",
    });
  }
};
