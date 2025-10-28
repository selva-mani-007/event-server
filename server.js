/*
================================================
Node.js Backend Server for Event Scheduler
================================================
*/

const express = require("express");
const cors = require("cors");
const nodemailer = require("nodemailer");
const mongoose = require("mongoose");
const schedule = require("node-schedule");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 4000;

// ===================== CORS =====================
const allowedOrigin = "https://event-scheduler-neon-one.vercel.app";

app.use(
  cors({
    origin: allowedOrigin,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json());

// ===================== DATABASE =====================
mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("✅ Connected to MongoDB!");
    startReminderScheduler();
  })
  .catch((err) => console.error("❌ MongoDB Error:", err));

// ===================== MODEL =====================
const eventSchema = new mongoose.Schema({
  title: String,
  date: Date,
  location: String,
  description: String,
  invitees: [String],
  setReminder: Boolean,
  reminderSent: { type: Boolean, default: false },
});

const Event = mongoose.model("Event", eventSchema);

// ===================== EMAIL =====================
const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
  tls: {
    rejectUnauthorized: false,
  },
});

// ===================== ROUTES =====================
app.get("/", (req, res) => {
  res.send("🚀 Event Scheduler Backend Running!");
});

// Fetch all events
app.get("/events", async (req, res) => {
  try {
    const events = await Event.find().sort({ date: 1 });
    res.status(200).json(events);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create event + send invites
app.post("/send-invite", async (req, res) => {
  try {
    const {
      title,
      date,
      location,
      description,
      invitees,
      setReminder,
    } = req.body;

    const parsedInvitees = Array.isArray(invitees)
      ? invitees
      : invitees.split(",").map((e) => e.trim());

    const newEvent = new Event({
      title,
      date: new Date(date),
      location,
      description,
      invitees: parsedInvitees,
      setReminder,
    });

    const saved = await newEvent.save();

    if (parsedInvitees.length > 0) {
      await transporter.sendMail({
        from: `"Event Scheduler" <${process.env.EMAIL_USER}>`,
        to: parsedInvitees.join(", "),
        subject: `📅 Invitation: ${saved.title}`,
        html: `
          <h2>You're Invited!</h2>
          <p><b>Event:</b> ${saved.title}</p>
          <p><b>Date:</b> ${saved.date.toLocaleString()}</p>
          <p><b>Location:</b> ${location}</p>
          <p>${description}</p>
        `,
      });
    }

    res.status(201).json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update
app.put("/events/:id", async (req, res) => {
  try {
    const updated = await Event.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete
app.delete("/events/:id", async (req, res) => {
  try {
    await Event.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===================== REMINDERS =====================
function startReminderScheduler() {
  console.log("⏰ Reminder scheduler started...");

  schedule.scheduleJob("*/1 * * * *", async () => {
    const now = new Date();
    const start = new Date(now.getTime() + 14 * 60000);
    const end = new Date(now.getTime() + 16 * 60000);

    const events = await Event.find({
      setReminder: true,
      reminderSent: false,
      date: { $gte: start, $lte: end },
    });

    for (const e of events) {
      await transporter.sendMail({
        from: `"Event Scheduler" <${process.env.EMAIL_USER}>`,
        to: e.invitees.join(", "),
        subject: `🔔 Reminder: ${e.title} starts in 15 minutes!`,
        html: `
          <h2>Event Reminder</h2>
          <p><b>${e.title}</b> starts in 15 minutes!</p>
          <p><b>Date:</b> ${e.date.toLocaleString()}</p>
          <p><b>Location:</b> ${e.location}</p>
        `,
      });

      e.reminderSent = true;
      await e.save();
      console.log(`📩 Reminder sent for ${e.title}`);
    }
  });
}

// ===================== START SERVER =====================
app.listen(PORT, () => console.log(`✅ Server running on port ${PORT}`));
