/*
 * ============================================================
 *  src/middleware/auth.middleware.js — JWT Auth Middleware
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Extracts the JWT from the httpOnly cookie (not the
 *    Authorization header), verifies it against JWT_SECRET,
 *    and attaches the decoded user ID to req.user. If the
 *    cookie is missing or the token is invalid, it returns
 *    401 before the request ever reaches the controller.
 *
 *  WHY READ TOKEN FROM COOKIE (not Authorization header):
 *    This project uses cookie-based auth, not Bearer token
 *    auth. The token lives in an httpOnly cookie, which:
 *      1. Is automatically sent by the browser
 *      2. Is immune to XSS-based theft
 *      3. Doesn't require manual header management on the
 *         frontend (no axios interceptors needed)
 *
 *  WHY NO DATABASE QUERY IN THE MIDDLEWARE:
 *    The middleware only verifies the JWT. It does NOT look
 *    up the user in the database. This keeps the middleware
 *    fast and avoids unnecessary DB queries on every request.
 *    If you need the full user document, query it in the
 *    controller using req.user.id.
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Database queries (User.findById, etc.)
 *    ❌ Controller logic
 *    ❌ Password hashing or comparison
 *    ❌ Cookie-setting logic (that's in the controller)
 *
 *  REAL-WORLD ANALOGY:
 *    This is the security guard at a building entrance. They
 *    check your ID badge (verify the token in the cookie).
 *    If it looks valid, they wave you through (attach user
 *    info to req.user). If not, you're turned away at the
 *    door (401 response). The guard doesn't need to call
 *    HR to verify you — just checking the badge is enough.
 * ============================================================
 */

import jwt from "jsonwebtoken";

/*
 *  COOKIE_NAME — Must match the name used in auth.controller.js.
 *  ------------------------------------------------------------
 *  WHY NOT IMPORT FROM CONTROLLER:
 *    The middleware and controller are independent modules.
 *    Importing from the controller into the middleware would
 *    create a circular dependency risk. We define the constant
 *    here and could extract it to a shared config file if it
 *    were used in more places.
 */
const COOKIE_NAME = "token";

/**
 * authMiddleware — Protect routes by verifying JWT from cookie
 *
 * HOW TO USE:
 *   import authMiddleware from "./src/middleware/auth.middleware.js";
 *   router.get("/protected", authMiddleware, controller);
 *
 * FLOW:
 *   1. Read the "token" cookie from req.cookies
 *   2. If no cookie exists → 401 "Not authenticated"
 *   3. Verify the JWT with process.env.JWT_SECRET
 *   4. If invalid/expired → 401 "Invalid or expired token"
 *   5. If valid → attach { id: decoded.userId } to req.user
 *   6. Call next() to pass control to the controller
 *
 * req.cookies vs req.signedCookies:
 *   We use regular cookies (not signed). Signed cookies
 *   require a cookie secret and provide integrity checking.
 *   For a habit tracker, unsigned cookies with httpOnly and
 *   sameSite are sufficient. If you need extra security,
 *   use signed cookies and read from req.signedCookies.
 *
 * RETURNS:
 *   401 with bilingual message on any auth failure
 */
const authMiddleware = (req, res, next) => {
  /*
   *  Step 1 — Extract the token from the cookie.
   *  ----------------------------------------------------------
   *  WHY req.cookies.token:
   *    cookie-parser parses the Cookie header and puts all
   *    cookies into req.cookies as an object. If the browser
   *    sent "Cookie: token=eyJ...", then req.cookies.token
   *    is "eyJ...".
   *
   *  WHY NOT req.headers.authorization:
   *    We're using cookies, not the Bearer scheme. The
   *    Authorization header is not set by the browser
   *    automatically — the frontend would have to manually
   *    attach it. Cookies are automatic.
   *
   *  WHY A SINGLE SOURCE OF TRUTH:
   *    Only reading from req.cookies.token means there's
   *    exactly one way to authenticate. This eliminates
   *    an entire class of bugs where the token is in the
   *    cookie but the middleware checks the header, or
   *    vice versa.
   */
  const token = req.cookies?.[COOKIE_NAME];

  /*
   *  Step 2 — If no token, respond with 401.
   *  ----------------------------------------------------------
   *  WHY 401 and not 403:
   *    401 means "Unauthenticated" — you haven't identified
   *    yourself. 403 means "Forbidden" — we know who you are,
   *    but you don't have permission. If the cookie is missing,
   *    we don't know who you are, so 401 is correct.
   *
   *  WHY CHECK early:
   *    jwt.verify() with undefined/empty token would throw
   *    an error (JsonWebTokenError). Catching that in the
   *    catch block would work, but explicit checking is
   *    faster and produces a cleaner error message.
   */
  if (!token) {
    return res.status(401).json({
      success: false,
      data: null,
      message:
        "Not authenticated. Please log in. / प्रमाणित नहीं। कृपया लॉगिन करें।",
    });
  }

  /*
   *  Step 3 — Verify the JWT.
   *  ----------------------------------------------------------
   *  jwt.verify(token, secret) does three things:
   *    1. Checks the signature — was this token really signed
   *       by our server? Uses HMAC-SHA256 with JWT_SECRET.
   *    2. Checks the expiry — has the token expired? If yes,
   *       it throws a TokenExpiredError.
   *    3. Decodes the payload — returns the { userId, iat, exp }
   *       object we stored when signing.
   *
   *  WHY TRY-CATCH:
   *    jwt.verify() throws on any failure:
   *      - TokenExpiredError: Token has expired (> 7 days old)
   *      - JsonWebTokenError: Malformed token, wrong signature,
   *        or tampered payload
   *      - NotBeforeError: Token used before its nbf claim
   *    We catch all of them and return a generic 401 so we
   *    don't leak details about why verification failed.
   *
   *  WHY NO DATABASE QUERY:
   *    We ONLY verify the JWT. We do NOT fetch the user from
   *    MongoDB. This means:
   *      - 1ms vs 10-50ms for a DB query
   *      - No unnecessary DB load
   *      - The middleware works even if MongoDB is briefly down
   *    If the user was deleted after the token was issued,
   *    the controller (or a separate middleware) should handle
   *    that check.
   */
  try {
    /*
     *  jwt.verify() returns the decoded payload:
     *    { userId: "507f1f77bcf86cd799439011", iat: 1680000000, exp: 1680604800 }
     *
     *  iat = "issued at" — Unix timestamp when the token was created.
     *  exp = "expires" — Unix timestamp when the token expires.
     *
     *  We only care about userId. But we need to validate
     *  that userId actually exists in the payload. If someone
     *  crafts a token without userId, jwt.verify() won't
     *  catch it (it only checks signature and expiry).
     */
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    /*
     *  Validate that the payload has a userId.
     *  ----------------------------------------------------------
     *  WHY THIS CHECK:
     *    jwt.verify() only ensures the token is properly signed
     *    and not expired. If for some reason a token was signed
     *    without a userId (shouldn't happen, but defense in depth),
     *    this check catches it early. Without it, req.user.id
     *    would be undefined, which could cause confusing errors
     *    downstream.
     */
    if (!decoded || !decoded.userId) {
      return res.status(401).json({
        success: false,
        data: null,
        message:
          "Invalid token / अमान्य टोकन",
      });
    }

    /*
     *  Step 4 — Attach user info to req.user.
     *  ----------------------------------------------------------
     *  WHY req.user = { id: decoded.userId } (not just req.userId):
     *    Express convention (and most middleware like Passport)
     *    uses req.user to represent the authenticated user.
     *    Following this convention makes our code predictable
     *    for other developers.
     *
     *  WHY AN OBJECT (not a string):
     *    Using an object allows us to add more fields later
     *    (e.g., req.user.role) without changing signatures.
     *    It's also consistent with how Passport.js works.
     *
     *  WHAT CONTROLLERS RECEIVE:
     *    req.user = { id: "507f1f77bcf86cd799439011" }
     *    Controllers use req.user.id for database queries like
     *    Habit.find({ userId: req.user.id }).
     *
     *  WHY NO FULL USER OBJECT:
     *    We intentionally don't query the full user document
     *    here. The token contains only the userId. If the
     *    controller needs name/email, it can query the User
     *    model. This keeps the middleware fast and focused.
     */
    req.user = { id: decoded.userId };

    /*
     *  Step 5 — Pass control to the next middleware/controller.
     *  ----------------------------------------------------------
     *  If we reach this line, the user is authenticated.
     *  The next() call passes control to the route handler
     *  (the controller function). If we didn't call next(),
     *  the request would hang indefinitely.
     */
    next();
  } catch (error) {
    /*
     *  Step 6 — Handle JWT verification errors.
     *  ----------------------------------------------------------
     *  WHY A SINGLE GENERIC ERROR:
     *    We return the same 401 for ALL JWT errors:
     *      - TokenExpiredError: "jwt expired"
     *      - JsonWebTokenError: "invalid signature", "jwt malformed"
     *      - Any other unexpected error
     *
     *  WHY NOT DISTINGUISH:
     *    Telling an attacker "your token is expired" vs "your
     *    token is malformed" gives them information about our
     *    authentication system. A generic message is safer.
     *    The frontend should treat all 401 responses by
     *    redirecting to the login page.
     *
     *  WHAT THE FRONTEND SHOULD DO:
     *    On any 401 response, clear all user state and redirect
     *    to /login. The cookie is stale — the user needs to
     *    log in again to get a fresh token.
     */
    console.error("Auth middleware error:", error.message);

    return res.status(401).json({
      success: false,
      data: null,
      message:
        "Invalid or expired token. Please log in again. / अमान्य या समाप्त टोकन। कृपया पुनः लॉगिन करें।",
    });
  }
};

export default authMiddleware;
