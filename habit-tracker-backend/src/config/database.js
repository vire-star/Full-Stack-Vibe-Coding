/*
 * ============================================================
 *  src/config/database.js — MongoDB Connection
 * ------------------------------------------------------------
 *  WHAT IT DOES:
 *    Exports an async function that connects the app to a
 *    MongoDB database using Mongoose. It reads the connection
 *    string from the MONGODB_URI environment variable.
 *
 *  WHAT SHOULD NOT GO HERE:
 *    ❌ Route definitions (go in src/routes/)
 *    ❌ Model schemas (go in src/models/)
 *    ❌ Any business / controller logic
 *    ❌ Hardcoded credentials (always use .env)
 *
 *  REAL-WORLD ANALOGY:
 *    This is the utility company that runs a power line from
 *    the grid into the building. Without it, nothing inside
 *    can turn on.
 * ============================================================
 */

import mongoose from "mongoose";

/**
 * connectDB — Establish a connection to MongoDB
 *
 * Call this once at startup (in server.js). Mongoose buffers
 * queries internally, so if the connection drops briefly it
 * will retry automatically.
 */
const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI);
    console.log(`MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    process.exit(1); // Exit with failure so the process manager restarts
  }
};

export default connectDB;
