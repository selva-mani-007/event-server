/*
================================================
Node.js Backend Server for Event Scheduler
================================================
*/

const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const mongoose = require('mongoose');
const schedule = require('node-schedule');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 4000;

// ✅ Correct CORS — Render + Vercel compatible
app.use(cors({
  origin: "https://event-scheduler-neon-one.vercel.app",
  methods: "GET,POST,PUT,DELETE,OPTIONS",
  allowedHeaders: "Content-Type,Authorization"
}));

// ✅ Required for production OPTIONS preflight
const allowedOrigin = "https://event-scheduler-neon-one.vercel.app";

app.use(cors({
  origin: allowedOrigin,
  methods: ["GET", "POST", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

// No need for app.options("*"...)
app.options("/*", cors());


app.use(express.json());

// ===================== DATABASE =====================
mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("✅ Connected to MongoDB!");
    startReminderScheduler();
  })
  .catch(err => console.error("❌ MongoDB Error:", err));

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
  service: "gmail",       // ✅ better compatibility
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// ===================== ROUTES =====================
app.get("/", (req, res) => {
  res.send("🚀 Event Scheduler Backend Running!");
});

app.get("/events", async (req, res) => {
  try {
    const events = await Event.find();
    res.status(200).json(events);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/send-invite", async (req, res) => {
  try {
    const eventData = req.body;

    const newEvent = new Event({
      ...eventData,
      invitees: eventData.invitees.split(",").map(e => e.trim()),
      date: new Date(eventData.date)
    });

    const saved = await newEvent.save();

    // ✅ email
    if (saved.invitees.length > 0) {
      await transporter.sendMail({
        from: `"Event Scheduler" <${process.env.EMAIL_USER}>`,
        to: saved.invitees.join(", "),
        subject: `📅 Invitation: ${saved.title}`,
        html: `<h1>You're Invited!</h1>
          <p><b>Event:</b> ${saved.title}</p>
          <p><b>When:</b> ${saved.date.toLocaleString()}</p>`
      });
    }

    res.status(201).json(saved);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/events/:id", async (req, res) => {
  try {
    const updated = await Event.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/events/:id", async (req, res) => {
  try {
    await Event.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===================== REMINDER =====================
function startReminderScheduler() {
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
        from: process.env.EMAIL_USER,
        to: e.invitees.join(", "),
        subject: `🔔 Reminder: ${e.title} in 15 mins!`,
      });

      e.reminderSent = true;
      await e.save();
    }
  });
}

// ===================== START SERVER =====================
app.listen(PORT, () => console.log(`✅ Server listening on ${PORT}`));
