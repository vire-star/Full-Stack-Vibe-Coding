/*
 * ============================================================
 *  src/controllers/auth.controller.js — Auth Controller
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Handles user registration, login, and logout. Uses JWT
 *    tokens stored in httpOnly cookies (not localStorage) for
 *    authentication. This is the most secure approach for SPAs
 *    as it prevents XSS-based token theft.
 *
 *  WHY httpOnly COOKIES (not localStorage or sessionStorage):
 *    1. XSS Protection — httpOnly cookies are inaccessible to
 *       JavaScript. Even if an attacker injects a script, they
 *       can't steal the token.
 *    2. CSRF Protection — Combined with SameSite=Strict/Lax
 *       and CSRF tokens, cookies can be protected against
 *       cross-site request forgery.
 *    3. Automatic Attachment — The browser automatically sends
 *       cookies with every request to your domain. No manual
 *       token management needed on the frontend.
 *    4. Secure Flag — In production, the Secure flag ensures
 *       the cookie is only sent over HTTPS.
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Route definitions (go in src/routes/)
 *    ❌ Schema/model logic
 *    ❌ Database connection code
 *
 *  REAL-WORLD ANALOGY:
 *    This is the reception desk in an office building. New
 *    visitors get a temporary badge (register), returning
 *    visitors show their badge (login), and everyone returns
 *    their badge when leaving (logout).
 * ============================================================
 */

import jwt from "jsonwebtoken";
import User from "../models/user.model.js";

/*
 *  Token Configuration
 *  ------------------------------------------------------------
 *  WHY THESE VALUES:
 *    JWT_EXPIRES_IN: 7 days — long enough for a good UX
 *    (users don't have to log in every day) but short enough
 *    to limit damage if a token is compromised. For banking
 *    apps, use 15 minutes. For habit trackers, 7 days is fine.
 *
 *    JWT_SECRET: Read from .env. This must be a long, random
 *    string. If this is leaked, anyone can forge tokens.
 *    In production, use a secret management service (AWS
 *    Secrets Manager, HashiCorp Vault).
 *
 *    COOKIE_OPTIONS: Shared between register and login to
 *    ensure consistent cookie behavior. If we change token
 *    settings, we change them in one place.
 */
const JWT_EXPIRES_IN = "7d";

/*
 *  COOKIE_OPTIONS — Settings for the httpOnly cookie.
 *  ------------------------------------------------------------
 *  WHY httpOnly: true:
 *    Prevents JavaScript access to the cookie. This is the
 *    primary defense against XSS-based token theft.
 *
 *  WHY secure: process.env.NODE_ENV === "production":
 *    In production, the cookie is only sent over HTTPS.
 *    In development (localhost), HTTPS isn't available, so
 *    we allow HTTP. Never set secure: false in production.
 *
 *  WHY sameSite: "lax":
 *    "lax" prevents the cookie from being sent on cross-site
 *    requests initiated by third-party websites (like POST
 *    forms from evil.com). But it allows the cookie on
 *    top-level navigations (clicking a link to your site).
 *    "strict" would break OAuth flows.
 *
 *  WHY maxAge: 7 * 24 * 60 * 60 * 1000:
 *    Matches the JWT expiry. The cookie self-destructs after
 *    7 days, which keeps things clean. Even if the JWT were
 *    still valid, the browser won't send an expired cookie.
 *
 *  WHY path: "/":
 *    The cookie is available on all routes. If we had an
 *    admin panel at /admin, the cookie would still work.
 *    For multi-tenant apps, you might restrict the path.
 */
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in milliseconds
  path: "/",
};

/*
 *  COOKIE_NAME — The name of the cookie sent to the client.
 *  ------------------------------------------------------------
 *  WHY "token":
 *    Simple, descriptive, and consistent with common conventions.
 *    The frontend doesn't need to read this cookie (it's httpOnly),
 *    but they might check for its existence to show/hide UI.
 */
const COOKIE_NAME = "token";

/* ============================================================
 *  HELPER: generateToken(userId)
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Creates a signed JWT containing the user's ID.
 *
 *  WHY A HELPER FUNCTION:
 *    Both register and login need to create a token. DRY
 *    principle — one function, two callers.
 *
 *  JWT PAYLOAD:
 *    { userId: "507f1f77bcf86cd799439011" }
 *    We only store the userId in the payload. Why?
 *    1. Security — Less data in the token means less data
 *       exposed if the token is decrypted.
 *    2. Performance — Smaller tokens mean faster requests.
 *    3. Freshness — User roles or permissions might change.
 *       Store a reference (userId) and query the DB when
 *       needed, rather than caching stale data in the JWT.
 *
 *  JWT SIGNATURE:
 *    The token is signed with HMAC-SHA256 using the secret.
 *    If the secret is compromised, the attacker can forge
 *    tokens for any userId.
 *
 *  RETURNS:
 *    A signed JWT string like:
 *    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiI..."
 * ============================================================
 */
const generateToken = (userId) => {
  /*
   *  jwt.sign(payload, secret, options)
   *    - payload: The data we want in the token (userId only)
   *    - secret: The HMAC key from .env
   *    - options.expiresIn: When the token expires (7 days)
   *
   *  WHAT HAPPENS WHEN IT EXPIRES:
   *    The auth middleware will reject it with
   *    "jwt expired" error, and the user must log in again.
   *    The frontend should catch 401 errors and redirect
   *    to the login page.
   */
  return jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
};

/* ============================================================
 *  POST /api/auth/register — Register a new user
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    1. Validates that the email isn't already taken
 *    2. Creates a new User document (pre-save hook hashes password)
 *    3. Generates a JWT and sets it as an httpOnly cookie
 *    4. Returns the user data (without password)
 *
 *  WHY CHECK DUPLICATE EMAIL MANUALLY:
 *    The email field has `unique: true`, so MongoDB will throw
 *    a duplicate key error. But Mongoose's error for duplicate
 *    keys (error code 11000) is not a ValidationError — it's
 *    a MongoServerError. We catch it and return a clean 409
 *    instead of a cryptic 500.
 *
 *  WHY SEND USER DATA IN RESPONSE:
 *    The frontend needs the user's name and email immediately
 *    after registration to update the UI. Making a separate
 *    "/me" request would be wasteful.
 *
 *  STATUS CODES:
 *    201 Created → User registered successfully
 *    400 Bad Request → Validation failed (missing fields, etc.)
 *    409 Conflict → Email already registered
 * ============================================================
 *
 *  📥 REQUEST:  POST /api/auth/register
 *  Body: { "name": "Rahul", "email": "rahul@example.com", "password": "secret123" }
 *
 *  📤 RESPONSE: 201 Created
 *  Set-Cookie: token=eyJ...; httpOnly; secure; sameSite=lax; maxAge=604800000; path=/
 *  {
 *    "success": true,
 *    "data": {
 *      "user": {
 *        "_id": "507f1f77bcf86cd799439011",
 *        "name": "Rahul",
 *        "email": "rahul@example.com"
 *      }
 *    },
 *    "message": "Registration successful! / पंजीकरण सफल!"
 *  }
 */
export const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    /*
     *  Check if the email is already registered.
     *  WHY BEFORE creating the user:
     *    Creating a user with a duplicate email will fail at
     *    the database level with a MongoDB error (code 11000).
     *    We check early so we can return a 409 Conflict with
     *    a clean bilingual message instead of a generic 500.
     *
     *  WHY findOne (not findOne({ email }).select('_id')):
     *    We only need to know if the email exists. Selecting
     *    just _id is slightly faster but negligible for auth
     *    endpoints. We keep it simple.
     */
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      /*
       *  409 Conflict — The email is already taken.
       *  We don't reveal whether the account exists if only
       *  the email was provided (to prevent enumeration attacks),
       *  but since the user just submitted both email and password,
       *  they already know they're trying to register. Returning
       *  409 here is safe and provides a good UX.
       */
      return res.status(409).json({
        success: false,
        data: null,
        message:
          "Email is already registered / ईमेल पहले से पंजीकृत है",
      });
    }

    /*
     *  Create a new User document.
     *  Mongoose validates all fields BEFORE inserting.
     *  The pre-save hook will hash the password automatically.
     *
     *  WHY await User.create({...}) vs new User({...}).save():
     *    User.create() is a convenience method that combines
     *    construction and saving. It also runs validators by
     *    default. Both approaches are equivalent — we use
     *    .create() for conciseness.
     */
    const user = await User.create({ name, email, password });

    /*
     *  Generate a JWT for the newly registered user.
     *  This logs them in immediately after registration — no
     *  separate login step needed. This is the standard flow
     *  for modern web apps ("sign up and sign in").
     */
    const token = generateToken(user._id);

    /*
     *  Set the token as an httpOnly cookie.
     *  res.cookie(name, value, options) is from cookie-parser.
     *
     *  WHY SET-COOKIE (not returning token in response body):
     *    - httpOnly cookies are immune to XSS
     *      (JavaScript can't read document.cookie)
     *    - The browser automatically attaches the cookie
     *    - The frontend doesn't need to manage token storage
     *
     *  WHAT THE BROWSER DOES:
     *    Receives "Set-Cookie: token=eyJ...; httpOnly; ..."
     *    and stores it. All subsequent requests to the same
     *    domain will include this cookie automatically.
     */
    res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

    /*
     *  Send the response. We only include user id, name, and
     *  email. The password is never returned — it's already
     *  excluded by select: false on the schema.
     *
     *  WHY 201 instead of 200:
     *    201 means "Created" — semantically correct for a
     *    resource creation endpoint. REST best practices.
     */
    res.status(201).json({
      success: true,
      data: {
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
        },
      },
      message: "Registration successful! / पंजीकरण सफल!",
    });
  } catch (error) {
    /*
     *  Mongoose ValidationError — field-level validation failed.
     *  Examples:
     *    - Missing name/email/password
     *    - Email doesn't match regex
     *    - Password too short
     *
     *  We extract the first error message (all are bilingual)
     *  and return 400 Bad Request.
     */
    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({
        success: false,
        data: null,
        message: messages[0],
      });
    }

    /*
     *  MongoDB duplicate key error (error code 11000).
     *  This happens if two requests race and both pass the
     *  existingUser check before either one completes.
     *  The unique index catches the second one.
     */
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        data: null,
        message:
          "Email is already registered / ईमेल पहले से पंजीकृत है",
      });
    }

    /*
     *  Unexpected error — log it and return 500.
     *  In production, you'd send this to an error monitoring
     *  service (Sentry, DataDog) instead of console.error.
     */
    console.error("Register error:", error);
    res.status(500).json({
      success: false,
      data: null,
      message:
        "Registration failed. Please try again. / पंजीकरण विफल। कृपया पुनः प्रयास करें।",
    });
  }
};

/* ============================================================
 *  POST /api/auth/login — Log in an existing user
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    1. Finds the user by email
 *    2. Compares the provided password with the stored hash
 *    3. If valid, generates a JWT and sets it as an httpOnly cookie
 *    4. Returns the user data (without password)
 *
 *  WHY SAME ERROR FOR "USER NOT FOUND" AND "WRONG PASSWORD":
 *    This is a security best practice. If we say "User not found",
 *    an attacker can enumerate valid emails. If we say "Wrong
 *    password", they know the email is valid but the password
 *    is wrong. Using a generic message prevents both.
 *    The message is intentionally vague.
 *
 *  WHY .select('+password'):
 *    The password field has select: false in the schema.
 *    If we don't call .select('+password'), Mongoose returns
 *    the user document WITHOUT the password field, and
 *    comparePassword() can't work.
 *
 *  STATUS CODES:
 *    200 OK → Login successful
 *    401 Unauthorized → Invalid email or password
 * ============================================================
 *
 *  📥 REQUEST:  POST /api/auth/login
 *  Body: { "email": "rahul@example.com", "password": "secret123" }
 *
 *  📤 RESPONSE: 200 OK
 *  Set-Cookie: token=eyJ...; httpOnly; ...
 *  {
 *    "success": true,
 *    "data": {
 *      "user": {
 *        "_id": "507f1f77bcf86cd799439011",
 *        "name": "Rahul",
 *        "email": "rahul@example.com"
 *      }
 *    },
 *    "message": "Login successful! / लॉगिन सफल!"
 *  }
 *
 *  📤 RESPONSE: 401 Unauthorized
 *  {
 *    "success": false,
 *    "data": null,
 *    "message": "Invalid email or password / गलत ईमेल या पासवर्ड"
 *  }
 */
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    /*
     *  Validate that email and password were provided.
     *  WHY THIS CHECK:
     *    If the client sends an empty body, destructuring gives
     *    us undefined for both. Without this check, we'd try
     *    User.findOne({ email: undefined }), which returns a
     *    random user. The error message would be confusing.
     *    We check early and return a clear 400.
     */
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        data: null,
        message:
          "Email and password are required / ईमेल और पासवर्ड आवश्यक हैं",
      });
    }

    /*
     *  Find the user by email AND explicitly request the password
     *  field (which is excluded by default via select: false).
     *
     *  WHY .select('+password'):
     *    Without this, Mongoose returns the user document with
     *    password: undefined. Our comparePassword() method
     *    safely returns false in that case, but we'd rather
     *    get the actual hash so we can verify credentials.
     *
     *  WHY findOne + select (not just findOne):
     *    findOne by default excludes select: false fields.
     *    Adding .select('+password') overrides this for the
     *    password field only.
     */
    const user = await User.findOne({ email }).select("+password");

    /*
     *  Generic error for both "user not found" and
     *  "wrong password". This prevents user enumeration.
     *
     *  WHY THE SAME MESSAGE:
     *    If we said "User not found" for non-existent emails
     *    and "Wrong password" for existing ones, an attacker
     *    could scrape valid emails from your app. This is
     *    called "user enumeration" and is a common vulnerability.
     */
    if (!user) {
      return res.status(401).json({
        success: false,
        data: null,
        message:
          "Invalid email or password / गलत ईमेल या पासवर्ड",
      });
    }

    /*
     *  Compare the provided password against the stored hash.
     *  The comparePassword() method on the User model:
     *    1. Takes the candidate plaintext password
     *    2. Uses bcrypt.compare() (timing-safe)
     *    3. Returns true/false
     *
     *  WHY AWAIT:
     *    bcrypt.compare is asynchronous. It runs in a separate
     *    thread pool to avoid blocking the event loop.
     */
    const isPasswordValid = await user.comparePassword(password);

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        data: null,
        message:
          "Invalid email or password / गलत ईमेल या पासवर्ड",
      });
    }

    /*
     *  Generate JWT and set the cookie.
     *  Same flow as register — the token contains only the
     *  user's _id, signed with JWT_SECRET, valid for 7 days.
     */
    const token = generateToken(user._id);
    res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

    /*
     *  Return user data (without password — excluded by schema).
     *  200 OK (not 201) because we're not creating a resource.
     */
    res.status(200).json({
      success: true,
      data: {
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
        },
      },
      message: "Login successful! / लॉगिन सफल!",
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({
      success: false,
      data: null,
      message:
        "Login failed. Please try again. / लॉगिन विफल। कृपया पुनः प्रयास करें।",
    });
  }
};

/* ============================================================
 *  POST /api/auth/logout — Log out the current user
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Clears the authentication cookie, effectively logging
 *    the user out. The JWT itself is NOT invalidated (it
 *    remains valid until it expires). For a habit tracker,
 *    this is acceptable. For high-security apps, you'd
 *    maintain a token blacklist.
 *
 *  WHY CLEAR COOKIE (not just delete on client):
 *    The cookie is httpOnly, so the client can't delete it
 *    with JavaScript. The server must send a Set-Cookie with
 *    maxAge=0 or expires=yesterday to instruct the browser
 *    to remove it.
 *
 *  WHY INVALIDATING THE JWT ISN'T NECESSARY:
 *    The JWT is stored in an httpOnly cookie. When we clear
 *    the cookie, the browser removes it. An attacker can't
 *    use the old token because they don't have it (httpOnly
 *    prevents JS access). The token is useless without the
 *    cookie. This is the beauty of httpOnly cookies.
 *
 *  WHAT HAPPENS TO THE OLD TOKEN:
 *    Nothing — it remains valid but orphaned. The user can't
 *    use it because the cookie is gone. If someone intercepted
 *    the token during transmission (MITM attack), they could
 *    still use it until expiry. Using HTTPS prevents this.
 *
 *  STATUS CODES:
 *    200 OK → Always. Even if the user wasn't logged in,
 *    clearing a non-existent cookie is harmless.
 * ============================================================
 *
 *  📤 RESPONSE: 200 OK
 *  Set-Cookie: token=; maxAge=0; path=/; ...
 *  {
 *    "success": true,
 *    "data": null,
 *    "message": "Logged out successfully / सफलतापूर्वक लॉग आउट"
 *  }
 */
export const logout = async (req, res) => {
  /*
   *  Clear the cookie by setting it to an empty string with
   *  maxAge: 0. The browser sees maxAge: 0 and immediately
   *  removes the cookie. Same options as before (minus maxAge).
   *
   *  WHY SAME OPTIONS (path, secure, sameSite):
   *    To clear a cookie, you must send the exact same path,
   *    domain, and secure settings. If you set the cookie with
   *    path: "/" and try to clear it with path: "/api", the
   *    old cookie won't be deleted.
   *
   *  WHY RES.COOKIE (not RES.CLEARCOOKIE):
   *    Express doesn't have a built-in clearCookie. We manually
   *    set the value to "" and maxAge to 0. cookie-parser adds
   *    res.clearCookie() which does the same thing internally.
   *    We use res.cookie() to be explicit about the options.
   */
  res.cookie(COOKIE_NAME, "", {
    ...COOKIE_OPTIONS,
    maxAge: 0,
  });

  res.status(200).json({
    success: true,
    data: null,
    message: "Logged out successfully / सफलतापूर्वक लॉग आउट",
  });
};
