/*
 * ============================================================
 *  src/routes/auth.routes.js — Auth Route Definitions
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Creates an Express Router and attaches each auth endpoint
 *    (register, login, logout) to its corresponding controller
 *    function. Also exports the authMiddleware so it can be
 *    applied to protected routes in other routers or server.js.
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Controller logic (import it from auth.controller.js)
 *    ❌ Database queries
 *    ❌ Schema / model definitions
 *    ❌ Environment-variable access
 *
 *  REAL-WORLD ANALOGY:
 *    This is the airport departures board. It tells you which
 *    gate (controller) to go to for each flight (endpoint).
 *    It doesn't fly the plane — it just directs traffic.
 * ============================================================
 */

import { Router } from "express";
import {
  register,
  login,
  logout,
} from "../controllers/auth.controller.js";
import authMiddleware from "../middleware/auth.middleware.js";
import User from "../models/user.model.js";

const router = Router();

/*
 *  POST /api/auth/register — Create a new account
 *  ------------------------------------------------------------
 *  This endpoint creates a new user, hashes their password via
 *  the pre-save hook, generates a JWT, and sets it as an
 *  httpOnly cookie. The user is logged in immediately after
 *  registration — no separate login step required.
 *
 *  BODY: { name, email, password }
 *  RESPONSE: 201 { success, data: { user }, message }
 *  SET-COOKIE: token=<JWT>
 */
router.post("/register", register);

/*
 *  POST /api/auth/login — Authenticate existing user
 *  ------------------------------------------------------------
 *  Validates email + password, creates a JWT, sets the cookie.
 *  Returns generic "Invalid email or password" for any failure
 *  to prevent user enumeration.
 *
 *  BODY: { email, password }
 *  RESPONSE: 200 { success, data: { user }, message }
 *  SET-COOKIE: token=<JWT>
 */
router.post("/login", login);

/*
 *  POST /api/auth/logout — Clear auth cookie
 *  ------------------------------------------------------------
 *  Clears the token cookie. The JWT itself is not invalidated,
 *  but without the cookie it's useless to the client.
 *  This endpoint is not protected — you can log out without
 *  being logged in (idempotent).
 *
 *  RESPONSE: 200 { success, data: null, message }
 *  SET-COOKIE: token=; maxAge=0
 */
router.post("/logout", logout);

/*
 *  GET /api/auth/me — Get current user profile
 *  ------------------------------------------------------------
 *  Protected route — requires a valid JWT cookie.
 *  Returns the authenticated user's data.
 *  The authMiddleware extracts the userId from the JWT and
 *  attaches it to req.user. The controller uses req.user.id
 *  to find the user in the database.
 *
 *  RESPONSE: 200 { success, data: { user }, message }
 */
router.get("/me", authMiddleware, async (req, res) => {
  try {
    /*
     *  Find the user by the ID decoded from the JWT.
     *  The authMiddleware already verified the token and
     *  set req.user.id. No password is returned because
     *  the schema has select: false on the password field.
     */
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        data: null,
        message:
          "User not found / उपयोगकर्ता नहीं मिला",
      });
    }

    res.status(200).json({
      success: true,
      data: {
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
        },
      },
      message:
        "User fetched successfully / उपयोगकर्ता सफलतापूर्वक प्राप्त हुआ",
    });
  } catch (error) {
    console.error("Get current user error:", error);
    res.status(500).json({
      success: false,
      data: null,
      message:
        "Failed to fetch user / उपयोगकर्ता प्राप्त करने में विफल",
    });
  }
});

export { authMiddleware };
export default router;
