/**
 * Guest User Seed Script
 * Run once: node init-guest.js
 * Creates a guest account for interview demos.
 */
require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./models/user");

const GUEST_USERNAME = "guest";
const GUEST_PASSWORD = "guest123";
const GUEST_EMAIL = "guest@projecthub.com";

async function seedGuest() {
  try {
    await mongoose.connect(process.env.MONGO_URL);
    console.log("✓ Connected to MongoDB");

    const existing = await User.findByUsername(GUEST_USERNAME);
    if (existing) {
      console.log("ℹ Guest user already exists — skipping creation.");
    } else {
      const guest = new User({ email: GUEST_EMAIL, username: GUEST_USERNAME });
      await User.register(guest, GUEST_PASSWORD);
      console.log(`✓ Guest user created  →  username: ${GUEST_USERNAME}  |  password: ${GUEST_PASSWORD}`);
    }
  } catch (err) {
    console.error("✗ Error seeding guest user:", err.message);
  } finally {
    await mongoose.disconnect();
    console.log("✓ Disconnected from MongoDB");
  }
}

seedGuest();
