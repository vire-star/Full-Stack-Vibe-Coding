/*
 * ============================================================
 *  src/models/user.model.js — Mongoose User Schema
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Defines the Mongoose schema for a User document. Every
 *    user in the system has a name, email, and password.
 *    Passwords are automatically hashed before saving, and
 *    a comparePassword() method is provided for login.
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Auth logic (goes in auth.controller.js)
 *    ❌ Route definitions
 *    ❌ Database connection logic
 *
 *  REAL-WORLD ANALOGY:
 *    This is the HR department's employee record template.
 *    It defines what information we store about each person
 *    (name, email, password hash) and the rules for how that
 *    information is handled (passwords must be encrypted).
 * ============================================================
 */

import mongoose from "mongoose";
import bcrypt from "bcryptjs";

/*
 *  SALT_ROUNDS — Cost factor for bcrypt hashing.
 *  ------------------------------------------------------------
 *  WHY 12:
 *    bcrypt's salt rounds determine how computationally
 *    expensive hashing is. Higher = more secure but slower.
 *    12 is the current sweet spot:
 *      - 10 is the default (good, but getting weak)
 *      - 12 takes ~250ms on modern hardware (secure enough)
 *      - 14+ starts to feel slow for login responses
 *
 *  SECURITY NOTE:
 *    If hardware gets 10x faster in 3 years, bump this to 14.
 *    Existing passwords won't be re-hashed automatically.
 */
const SALT_ROUNDS = 12;

/* ============================================================
 *  User Schema Definition
 *  ------------------------------------------------------------
 *  Each field explains WHY it exists, not just what it is.
 * ============================================================
 */
const userSchema = new mongoose.Schema(
  {
    /*
     *  name — The user's display name.
     *  WHY: Every user needs a human-readable identifier for
     *       the UI ("Welcome back, Rahul!"). The name is also
     *       used in profile pages and notifications.
     *
     *  WHY trim + maxlength:
     *    - trim prevents "  Rahul  " from being stored
     *    - maxlength prevents DoS attacks via huge strings
     */
    name: {
      type: String,
      required: [
        true,
        "Name is required / नाम आवश्यक है",
      ],
      trim: true,
      minlength: [
        2,
        "Name must be at least 2 characters / नाम कम से कम 2 अक्षर का होना चाहिए",
      ],
      maxlength: [
        50,
        "Name cannot exceed 50 characters / नाम 50 अक्षरों से अधिक नहीं हो सकता",
      ],
    },

    /*
     *  email — Used for login + communication.
     *  WHY: Email is the primary identifier for authentication.
     *       We store it in lowercase to prevent duplicate issues
     *       (e.g., "User@Example.com" vs "user@example.com").
     *
     *  WHY unique: true:
     *    MongoDB creates a unique index, making it impossible
     *    for two users to register with the same email.
     *    This gives us database-level enforcement of uniqueness.
     *
     *  WHY lowercase: true:
     *    Emails are case-insensitive per RFC 5321. Storing them
     *    in lowercase eliminates comparison bugs.
     */
    email: {
      type: String,
      required: [
        true,
        "Email is required / ईमेल आवश्यक है",
      ],
      unique: true,
      lowercase: true,
      trim: true,
      /*
       *  Simple regex email validation.
       *  WHY not a full RFC 5322 validator?
       *    Full email validation is surprisingly complex and
       *    often rejects valid emails. This catches 99% of
       *    typos without being overly restrictive.
       *    The server should still send a verification email.
       */
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please provide a valid email / कृपया एक मान्य ईमेल दें",
      ],
    },

    /*
     *  password — Hashed password (never stored as plaintext).
     *  WHY: Storing plaintext passwords is:
     *    1. Illegal in many jurisdictions (GDPR, India's IT Act)
     *    2. Catastrophic if the database is breached
     *    3. Against all security best practices
     *
     *  WHAT GETS STORED:
     *    The bcrypt hash looks like:
     *    "$2a$12$LJ3m8ys9Gh/.mUb7pYVGsuBmZ7X7pYVGsuBmZ7X7"
     *    It includes the algorithm, salt, and hash all in one string.
     *
     *  WHY NO maxlength validator on the hash?
     *    bcrypt hashes are always 60 characters. Mongoose
     *    doesn't need a constraint — the pre-save hook
     *    guarantees the value is a valid hash.
     *
     *  WHY select: false:
     *    By default, Mongoose will NOT include the password
     *    field in query results. You must explicitly call
     *    .select('+password') to get it. This prevents
     *    accidentally leaking the hash in API responses.
     */
    password: {
      type: String,
      required: [
        true,
        "Password is required / पासवर्ड आवश्यक है",
      ],
      minlength: [
        8,
        "Password must be at least 8 characters / पासवर्ड कम से कम 8 अक्षर का होना चाहिए",
      ],
      select: false,
    },
  },
  {
    /*
     *  timestamps: true
     *  WHY: Automatically adds createdAt and updatedAt.
     *       Useful for "Member since" displays and account
     *       age analytics.
     */
    timestamps: true,
  }
);

/* ============================================================
 *  PRE-SAVE HOOK: Hash password before saving
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Before every .save() call, check if the password field
 *    has been modified. If yes, hash it with bcrypt.
 *
 *  WHY A PRE-SAVE HOOK (not manual hashing in the controller):
 *    1. DRY — Every code path that creates/updates a user
 *       automatically hashes the password.
 *    2. Security — A developer can't forget to hash. If they
 *       call user.save(), the hook fires. Period.
 *    3. Consistency — The same hashing logic (algorithm,
 *       salt rounds) is always used.
 *
 *  WHY check this.isModified('password'):
 *    Without this check, every save() would re-hash an
 *    already-hashed password, breaking login. The check
 *    ensures we only hash when the password actually changes.
 *    This also applies to updates — if a user changes their
 *    email but not their password, we don't re-hash.
 *
 *  WHY not use an arrow function?
 *    Mongoose hooks need access to `this` (the document).
 *    Arrow functions don't have their own `this` binding,
 *    so we MUST use a regular function declaration.
 * ============================================================
 */
// 123456
// asdfljaf@#$!@34
userSchema.pre("save", async function (next) {
  /*
   *  Skip hashing if the password isn't modified.
   *  This handles:
   *    1. New user creation (password IS modified — hash it)
   *    2. Profile updates without password change (skip)
   *    3. .save() called by other hooks (skip if unchanged)
   */
  if (!this.isModified("password")) {
    return next();
  }

  try {
    /*
     *  bcrypt.genSalt(SALT_ROUNDS) generates a cryptographically
     *  secure random salt with the specified cost factor.
     *
     *  WHY asynchronous (genSalt vs genSaltSync)?
     *    Hashing is CPU-intensive. In a real app with many
     *    concurrent registrations, the synchronous version
     *    blocks the event loop and kills performance.
     */
    const salt = await bcrypt.genSalt(SALT_ROUNDS);

    /*
     *  bcrypt.hash(password, salt) takes the plaintext password
     *  and the salt, runs the key derivation function, and returns
     *  the final hash string.
     *
     *  The hash includes:
     *    - Algorithm identifier ($2a$)
     *    - Salt rounds (12)
     *    - 22-character salt
     *    - 31-character hash
     *
     *  We replace this.password with the hash. The plaintext
     *  is never stored — it goes out of scope when this
     *  function returns.
     */
    const hashed = await bcrypt.hash(this.password, salt);

    /*
     *  Replace the plaintext password with the hash.
     *  After this line, this.password is the bcrypt hash,
     *  which is what gets saved to MongoDB.
     */
    this.password = hashed;

    next();
  } catch (error) {
    /*
     *  If bcrypt fails (e.g., out of memory, invalid salt),
     *  pass the error to the next middleware. Mongoose will
     *  propagate this to the controller's catch block.
     */
    next(error);
  }
});

/* ============================================================
 *  INSTANCE METHOD: comparePassword()
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Compares a candidate plaintext password against the
 *    stored bcrypt hash. Returns true if they match, false
 *    otherwise.
 *
 *  WHY AN INSTANCE METHOD (not a static or utility function):
 *    - The method lives on the User document, making the
 *      API intuitive: user.comparePassword(candidate)
 *    - It encapsulates the bcrypt comparison logic so
 *      controllers don't need to import bcrypt directly
 *    - It's easy to mock in tests
 *
 *  WHY select: false required:
 *    Because the password field has select: false, we must
 *    explicitly load it before calling this method. If you
 *    forget, this.password will be undefined and bcrypt
 *    will throw an error. We handle that gracefully.
 *
 *  WHY not use an arrow function?
 *    Same reason as the pre-save hook — we need `this` to
 *    access the document's password field.
 *
 *  USAGE:
 *    const user = await User.findById(id).select('+password');
 *    const isMatch = await user.comparePassword(plainPassword);
 *
 *  RETURNS:
 *    true  → Password matches
 *    false → Password doesn't match or hash is missing
 * ============================================================
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  /*
   *  Safety check: if the password hash is missing (e.g.,
   *  the developer forgot .select('+password')), return
   *  false instead of throwing a cryptic bcrypt error.
   *  This prevents a 500 error and returns a clean 401.
   */
  if (!this.password) {
    return false;
  }

  /*
   *  bcrypt.compare() takes the candidate plaintext and
   *  the stored hash. It extracts the salt from the hash,
   *  hashes the candidate with that salt, and compares
   *  the result to the stored hash.
   *
   *  WHY bcrypt.compare (not re-hashing ourselves)?
   *    bcrypt's compare function is timing-safe — it
   *    takes the same amount of time regardless of how
   *    many characters match. This prevents timing
   *    attacks that could leak the password character
   *    by character.
   */
  return bcrypt.compare(candidatePassword, this.password);
};

/*
 *  Compile the schema into a Model and export it.
 *  Mongoose pluralizes "User" → "users" collection.
 */
const User = mongoose.model("User", userSchema);

export default User;
