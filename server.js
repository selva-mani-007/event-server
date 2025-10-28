/*
================================================
Node.js Backend Server for Event Scheduler
Features:
- Express API server
- MongoDB connection (using mongoose)
- Nodemailer for sending emails
- Node-schedule for persistent reminders
================================================
*/

// --- 1. Import Packages ---
const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const mongoose = require('mongoose');
const schedule = require('node-schedule');
require('dotenv').config(); // Loads .env file variables into process.env

// --- 2. Initialize App & Middleware ---
const app = express();
const PORT = process.env.PORT || 4000;
// NEW, FIXED CODE
// Allow all cross-origin requests
// --- NEW, 100% MANUAL CORS FIX ---
// We are manually telling the server to allow EVERYTHING (all origins, methods, and headers)
// This will fix the 'preflight' error.
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  // Handle the preflight 'OPTIONS' request
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200); // Respond OK to preflight
  }
  next(); // Continue to the next route
});
// --- END OF NEW FIX ---// Allows your React app to talk to this server
app.use(express.json()); // Allows server to read JSON from request bodies

// --- 3. Database Connection ---
const MONGODB_URI = process.env.MONGODB_URI;

mongoose.connect(MONGODB_URI)
  .then(() => {
    console.log('✅ Successfully connected to MongoDB!');
    startReminderScheduler(); // Start checking for reminders after connecting
  })
  .catch((err) => {
    console.error('❌ Error connecting to MongoDB:', err);
  });

// --- 4. Define the Event Data Model (Schema) ---
const eventSchema = new mongoose.Schema({
  title: String,
  date: Date,
  location: String,
  description: String,
  invitees: [String],
  setReminder: Boolean,
  reminderSent: { type: Boolean, default: false },
});

const Event = mongoose.model('Event', eventSchema);

// --- 5. Setup Nodemailer (Email Transporter) ---
const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false, // false for port 587
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

console.log('📧 Nodemailer transporter configured.');

// --- 6. API Endpoints (Routes) ---

// Health Check Route
app.get('/', (req, res) => {
  res.send('🚀 Event Scheduler Backend is Running Successfully!');
});

// GET /events → Fetch all events
app.get('/events', async (req, res) => {
  console.log('Received GET request at /events');
  try {
    const events = await Event.find();
    res.status(200).json(events);
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ message: 'Error fetching events', error: error.message });
  }
});

// POST /send-invite → Create event + send invitations
app.post('/send-invite', async (req, res) => {
  console.log('Received POST request at /send-invite');
  const eventData = req.body;

  try {
    const newEvent = new Event({
      title: eventData.title,
      date: new Date(eventData.date),
      location: eventData.location,
      description: eventData.description,
      invitees: eventData.invitees.split(',').map(email => email.trim()),
      setReminder: eventData.setReminder,
      reminderSent: false,
    });

    const savedEvent = await newEvent.save();
    console.log('✅ Event saved to MongoDB:', savedEvent.title);

    // Send invitation emails
    if (savedEvent.invitees && savedEvent.invitees.length > 0) {
      const mailOptions = {
        from: `"Event Scheduler" <${process.env.EMAIL_USER}>`,
        to: savedEvent.invitees.join(', '),
        subject: `📅 Invitation: ${savedEvent.title}`,
        html: `
          <h1>You're Invited!</h1>
          <p><b>Event:</b> ${savedEvent.title}</p>
          <p><b>When:</b> ${new Date(savedEvent.date).toLocaleString()}</p>
          <p><b>Where:</b> ${savedEvent.location || 'TBD'}</p>
          <p><b>Description:</b> ${savedEvent.description || 'No description'}</p>
        `,
      };

      await transporter.sendMail(mailOptions);
      console.log('📨 Invitation email sent successfully.');
    }

    res.status(201).json({ message: 'Event created and invite sent!', event: savedEvent });
  } catch (error) {
    console.error('Error saving event or sending email:', error);
    res.status(500).json({ message: 'Error processing request', error: error.message });
  }
});

// PUT /events/:id → Update an existing event
app.put('/events/:id', async (req, res) => {
  console.log('Received PUT request at /events/:id');
  try {
    const updatedEvent = await Event.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!updatedEvent) {
      return res.status(404).json({ message: 'Event not found' });
    }
    res.status(200).json(updatedEvent);
  } catch (error) {
    console.error('Error updating event:', error);
    res.status(500).json({ message: 'Error updating event', error: error.message });
  }
});

// DELETE /events/:id → Delete an event
app.delete('/events/:id', async (req, res) => {
  console.log('Received DELETE request at /events/:id');
  try {
    const deletedEvent = await Event.findByIdAndDelete(req.params.id);
    if (!deletedEvent) {
      return res.status(404).json({ message: 'Event not found' });
    }
    res.status(200).json({ message: 'Event deleted successfully' });
  } catch (error) {
    console.error('Error deleting event:', error);
    res.status(500).json({ message: 'Error deleting event', error: error.message });
  }
});

// --- 7. Persistent Reminder Scheduler ---
function startReminderScheduler() {
  console.log('⏰ Reminder scheduler started. Checking every minute...');

  schedule.scheduleJob('*/1 * * * *', async () => {
    console.log('Checking for reminders to send...');
    const now = new Date();
    const reminderWindowStart = new Date(now.getTime() + 14 * 60000);
    const reminderWindowEnd = new Date(now.getTime() + 16 * 60000);

    try {
      const eventsToSend = await Event.find({
        setReminder: true,
        reminderSent: false,
        date: { $gte: reminderWindowStart, $lte: reminderWindowEnd },
      });

      if (eventsToSend.length > 0) {
        console.log(`🔔 Found ${eventsToSend.length} event(s) to remind...`);
      }

      for (const event of eventsToSend) {
        const mailOptions = {
          from: `"Event Scheduler" <${process.env.EMAIL_USER}>`,
          to: event.invitees.join(', '),
          subject: `🔔 REMINDER: ${event.title} is in 15 minutes!`,
          html: `
            <h1>Reminder!</h1>
            <p>This is a reminder that the following event is starting in 15 minutes:</p>
            <p><b>Event:</b> ${event.title}</p>
            <p><b>When:</b> ${new Date(event.date).toLocaleString()}</p>
            <p><b>Where:</b> ${event.location || 'TBD'}</p>
          `,
        };

        await transporter.sendMail(mailOptions);
        console.log(`📩 Reminder sent for event: ${event.title}`);

        event.reminderSent = true;
        await event.save();
      }
    } catch (error) {
      console.error('Error during reminder check:', error);
    }
  });
}

// --- 8. Start the Server ---
app.listen(PORT, () => {
  console.log(`🚀 Email server listening on port ${PORT}`);
});
