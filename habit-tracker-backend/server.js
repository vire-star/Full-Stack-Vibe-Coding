/*
 * ============================================================
 *  server.js — Main Entry Point (Production-Ready)
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    This is the front door of the entire backend. It:
 *      - Loads environment variables from .env
 *      - Connects to MongoDB via the config module
 *      - Registers ALL middleware in a specific order
 *      - Mounts all route groups (e.g. /api/habits)
 *      - Creates a health-check endpoint
 *      - Handles errors globally
 *      - Gracefully shuts down on SIGTERM/SIGINT
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Route logic (that belongs in src/routes/)
 *    ❌ Database queries (that belongs in src/controllers/ or models/)
 *    ❌ Business logic (keep controllers thin — use services if needed)
 *    ❌ Sensitive secrets hardcoded (always use .env)
 *
 *  REAL-WORLD ANALOGY:
 *    This is the main gate of a secured office building. It checks
 *    badges at the entrance (middleware), directs visitors to the
 *    right floor (routes), has an information desk (health check),
 *    and has emergency protocols (error handler + graceful shutdown).
 * ============================================================
 */

import express from "express";
import dotenv from "dotenv";
import morgan from "morgan";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import habitRoutes from "./src/routes/habit.routes.js";
import authRoutes from "./src/routes/auth.routes.js";
import connectDB from "./src/config/database.js";

/* ------------------------------------------------------------
 *  1. Load environment variables from .env file
 *  ------------------------------------------------------------
 *  dotenv reads the .env file and puts the values into
 *  process.env so we can use them anywhere.
 *  WHY FIRST: Routes and configs may read process.env values,
 *  so env vars MUST be loaded before anything else.
 */
dotenv.config();

/* ------------------------------------------------------------
 *  2. Initialize the Express application
 */
const app = express();

/* ============================================================
 *  MIDDLEWARE REGISTRATION — ORDER MATTERS!
 *  ------------------------------------------------------------
 *  Express runs middleware in the order they are registered.
 *  Each middleware either:
 *    - Ends the request (sends a response)
 *    - Calls next() to pass control to the next in line
 *
 *  If you reorder these, you can break functionality:
 *    ❌ Helmet before CORS → Helmet sets security headers
 *       that CORS might need to override. Should be fine, but
 *       best practice is CORS first, then security.
 *    ❌ JSON parser after routes → Routes that read req.body
 *       will get undefined for POST/PUT requests.
 *    ❌ Morgan after error handler → Errors won't get logged
 *       because the error handler sends the response before
 *       Morgan sees it.
 *    ❌ Error handler before routes → The error handler would
 *       catch EVERY request and return an error because it
 *       doesn't call next() for valid requests.
 * ============================================================
 */

/* ------------------------------------------------------------
 *  3. CORS — Cross-Origin Resource Sharing
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Tells the browser "it's okay for JavaScript from a
 *    different origin (domain/port) to call this API".
 *    Without this, a frontend at http://localhost:5173
 *    would be blocked from calling your API.
 *
 *  WHY HERE FIRST:
 *    CORS headers need to be set on EVERY response, including
 *    error responses. Putting it first ensures even if
 *    something downstream crashes, the CORS headers are
 *    already attached.
 *
 *  WHAT HAPPENS IF MOVED LATER:
 *    Error responses might miss CORS headers, making debugging
 *    from a browser frontend extremely confusing.
 */
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:5173",
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

/* ------------------------------------------------------------
 *  4. Helmet — Security Headers
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Sets various HTTP headers to protect against common web
 *    vulnerabilities (XSS, clickjacking, MIME sniffing, etc.).
 *    It removes the X-Powered-By header that tells attackers
 *    you're using Express.
 *
 *  WHY HERE (after CORS):
 *    CORS may set Access-Control-Allow-Origin, and Helmet sets
 *    other security headers like X-Content-Type-Options. Order
 *    doesn't strictly matter between these two, but keeping
 *    CORS first is the common convention.
 *
 *  WHAT HAPPENS IF MOVED LATER OR MISSING:
 *    Without Helmet, your app is more exposed to common web
 *    attacks. Your app will still work, but it's less secure.
 */
app.use(helmet());

/* ------------------------------------------------------------
 *  5. Cookie Parser — Parse httpOnly cookies
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Parses the Cookie header from incoming requests and
 *    populates req.cookies with an object. Without this,
 *    req.cookies would be undefined and the auth middleware
 *    couldn't read the "token" cookie.
 *
 *  WHY HERE (after CORS + Helmet, before Morgan):
 *    Cookie parsing is lightweight and doesn't depend on
 *    other middleware. Putting it early ensures cookies
 *    are available to all downstream middleware, including
 *    the auth middleware on protected routes.
 *
 *  WHY NO SECRET:
 *    We use unsigned cookies (not signedCookies). The JWT
 *    inside the cookie is itself signed and verified, so
 *    cookie-level signing is redundant for our use case.
 *    If you need to prevent cookie tampering, pass the
 *    COOKIE_SECRET env var to cookieParser().
 */
app.use(cookieParser());

/* ------------------------------------------------------------
 *  6. Morgan — HTTP Request Logger
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Logs every incoming HTTP request to the console so you
 *    can see method, URL, status code, response time, etc.
 *    Example log: POST /api/habits 201 12.345 ms
 *
 *  WHY HERE (after CORS + Helmet):
 *    Morgan should log the request AFTER security headers are
 *    set but BEFORE route handling so it captures everything.
 *    Using 'combined' format gives Apache-style logs with
 *    client IP, user agent, etc.
 *
 *  WHAT HAPPENS IF MOVED AFTER ROUTES:
 *    Morgan would only log requests after routes have already
 *    processed them. It would still work, but best practice is
 *    to log as early as possible.
 *
 *  ENVIRONMENT NOTE:
 *    In production the 'combined' format gives you rich logs
 *    (IP, user-agent). In development, 'dev' is more readable.
 *    We use 'combined' for production readiness — you can
 *    change it via MORGAN_FORMAT env var.
 */
app.use(morgan(process.env.MORGAN_FORMAT || "combined"));

/* ------------------------------------------------------------
 *  6. Body Parser — JSON Request Bodies
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Reads incoming JSON from req.body so your controllers
 *    can access POST/PUT data. Without this, req.body is
 *    undefined.
 *
 *  WHY HERE (after logging, before routes):
 *    We want to parse the body BEFORE the route handler
 *    needs it. Morgan logs before parsing so we can see the
 *    raw request.
 *
 *  WHAT HAPPENS IF MOVED AFTER ROUTES:
 *    Any route handler that calls req.body will get undefined.
 *    Your POST /api/habits endpoint would fail silently.
 */
app.use(express.json());

/* ------------------------------------------------------------
 *  8. Routes — Mount route groups
 *  ------------------------------------------------------------
 *  Auth routes are mounted BEFORE habit routes so that
 *  unauthenticated users can register/login without going
 *  through any habit-related middleware.
 *
 *  ORDER:
 *    1. /api/auth  — Register, login, logout, profile
 *    2. /api/habits — CRUD operations (protected by auth)
 */
app.use("/api/auth", authRoutes);
app.use("/api/habits", habitRoutes);

/* ------------------------------------------------------------
 *  9. Health Check — /health endpoint
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Returns the server's current status. Used by load
 *    balancers, container orchestrators (Docker/K8s), and
 *    monitoring tools to verify the app is alive.
 *
 *  WHY A SEPARATE ROUTE (not in routes/):
 *    Health check is infrastructure-level, not business logic.
 *    It doesn't belong in the habit routes. Putting it in
 *    server.js makes it clear this is an ops concern.
 *
 *  WHAT IT RETURNS:
 *    - status: always "ok" (for in-memory mode)
 *    - timestamp: ISO time of the check
 *    - uptime: how long the server has been running (seconds)
 *    - version: app version from package.json
 */
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    version: "1.0.0",
  });
});

/* ------------------------------------------------------------
 *  10. 404 Handler — Unknown routes
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    If no route matched the request URL, we reach here and
 *    return a friendly 404 JSON response instead of the
 *    default HTML "Cannot GET /xyz".
 *
 *  WHY HERE (after all routes):
 *    Express matches routes in order. This must be last
 *    so it only catches requests that didn't match anything
 *    above.
 */
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
});

/* ------------------------------------------------------------
 *  11. Global Error Handler — Catches EVERYTHING
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Any error thrown or passed via next(err) anywhere in
 *    the app ends up here. It prevents the server from
 *    crashing and returns a consistent error response.
 *
 *  WHY FOUR PARAMETERS (err, req, res, next):
 *    Express identifies error-handling middleware by the
 *    presence of exactly 4 parameters. If you remove any
 *    one of them, Express treats it as normal middleware
 *    and this handler will NOT catch errors.
 *
 *  WHY IT MUST BE LAST:
 *    If you put this before routes, Express would try to
 *    use it as a normal middleware (because routes haven't
 *    been defined yet) and it would catch everything.
 *
 *  WHAT HAPPENS WITHOUT IT:
 *    Any unhandled error in a controller would crash the
 *    entire server. Users would get no response or a
 *    cryptic HTML error page.
 *
 *  PRODUCTION NOTE:
 *    In development you might want to send the stack trace
 *    for debugging. Here we always hide it for safety.
 *    If you want conditional stack traces, check
 *    process.env.NODE_ENV === "development".
 */
app.use((err, req, res, next) => {
  console.error("Unhandled Error:", err);

  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
});

/* ------------------------------------------------------------
 *  12. Start the server
 *  ------------------------------------------------------------
 *  The port comes from .env, with a fallback of 5000.
 */
const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
  connectDB()
});

/* ------------------------------------------------------------
 *  13. Graceful Shutdown Handling
 *  ------------------------------------------------------------
 *  WHAT IT DOES:
 *    When the process receives a SIGTERM (e.g., from Docker
 *    or a process manager like PM2) or SIGINT (Ctrl+C),
 *    we close the HTTP server gracefully instead of killing
 *    abruptly.
 *
 *  WHY THIS MATTERS:
 *    Without graceful shutdown:
 *      ❌ In-flight requests get dropped mid-response
 *      ❌ Clients get connection reset errors
 *
 *  HOW IT WORKS:
 *    1. Stop accepting new requests (server.close)
 *    2. Wait for in-flight requests to finish
 *    3. Exit the process
 */
const gracefulShutdown = (signal) => {
  console.log(`\n${signal} received — shutting down gracefully...`);

  server.close(() => {
    console.log("HTTP server closed");
    process.exit(0);
  });

  /*
   *  Force close after 10 seconds if server.close hangs.
   *  This prevents the process from staying alive forever
   *  if a request never finishes.
   */
  setTimeout(() => {
    console.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10000);
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

/*
 *  SIGTERM  → Sent by process managers (PM2, Docker, K8s)
 *             to ask the app to stop gracefully.
 *  SIGINT   → Sent when you press Ctrl+C in the terminal.
 */

/* ------------------------------------------------------------
 *  14. Catch unhandled promise rejections
 *  ------------------------------------------------------------
 *  If any async code throws an error that isn't caught,
 *  this handler prevents the server from crashing silently.
 *  Without this, Node logs a warning but doesn't crash,
 *  which can hide bugs.
 */
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Rejection:", reason);
});
