/*
 * ============================================================
 *  src/routes/habit.routes.js — Habit Route Definitions
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Creates an Express Router and attaches each HTTP method
 *    + path to its corresponding controller function.
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Controller logic (import it from the controller file)
 *    ❌ Database queries
 *    ❌ Schema / model definitions
 *    ❌ Environment-variable access
 *
 *  REAL-WORLD ANALOGY:
 *    This is the sign-post in a shopping mall. It says
 *    "Food court → left", "Toilets → right". It doesn't cook
 *    the food or clean the toilets — it just points you to the
 *    right place.
 * ============================================================
 */

import { Router } from "express";
import {
  getAllHabits,
  getHabitById,
  createHabit,
  updateHabit,
  deleteHabit,
  markHabitComplete,
} from "../controllers/habit.controller.js";
import { authMiddleware } from "./auth.routes.js";

const router = Router();

/*
 *  All habit routes require authentication.
 *  The auth middleware runs BEFORE every controller,
 *  verifying the JWT from the httpOnly cookie and
 *  attaching the user ID to req.user.id.
 */
router.use(authMiddleware);

/*
 *  ROUTE ORDER MATTERS!
 *  Express matches routes in the order they're defined.
 *  /:id/complete must come BEFORE /:id so Express doesn't
 *  interpret "complete" as an :id parameter.
 */

/* ----- PATCH  /api/habits/:id/complete — mark done  ----- */
router.patch("/:id/complete", markHabitComplete);

/* ----- GET    /api/habits     — list all habits      ----- */
router.get("/", getAllHabits);

/* ----- GET    /api/habits/:id — get one habit        ----- */
router.get("/:id", getHabitById);

/* ----- POST   /api/habits     — create a new habit   ----- */
router.post("/", createHabit);

/* ----- PUT    /api/habits/:id — update a habit       ----- */
router.put("/:id", updateHabit);

/* ----- DELETE /api/habits/:id — delete a habit       ----- */
router.delete("/:id", deleteHabit);

export default router;
