# 🦊 Fox Hunt PWA

**Create and run QR-code fox hunts. Simple, private, and open source.**

Fox Hunt PWA is a free, browser-based application for organizingfox hunts, rallies, and outdoor adventures.

Participants discover QR codes along a route, collect stations,
and complete the challenge against the clock.

The application works on smartphones, requires no participant
registration, and can continue an active hunt without an
internet connection.

**Project status:** Proof of Concept (PoC)

## ✨ Features

### For participants

- Start a hunt by simply scanning first QR code.
- Discover stations in any order.
- Track progress and elapsed time.
- See an optional countdown and time limit.
- Continue an active hunt also offline.
- View completed stations and scan history.
- Share or download the final result.
- Restart a hunt with confirmation.

### For organizers

- Create and customize hunts through a browser-based administration.
- Configure stations, descriptions, and an optional time limit.
- Add a welcome message and event logo.
- Customize QR codes with an optional centered logo.
- Generate printable QR codes as a PDF.
- Download the corresponding race configuration.
- Restore previously generated QR codes from local browser storage.

No server, database, or participant accounts are required.

## 🚀 Getting started

### Try the application locally

Requirements:

- Node.js 18 or newer
- A modern web browser

Clone the repository and start the local server:

```bash
npm run serve
```

Open the application:

- **Participant view:** http://127.0.0.1:8080/
- **Administration:** http://127.0.0.1:8080/admin.html

For camera scanning, use HTTPS or localhost.

## 🏁 Create your first hunt

1. Open the administration interface.
2. Enter a name for your hunt.
3. Add your stations and descriptions.
4. Optionally configure a time limit, welcome text, and logos.
5. Generate the hunt.
6. Download the race configuration and QR-code PDF.
7. Publish the configuration with your application.
8. Print and place the QR codes along your route.

Participants start by scanning the START QR code.

They can visit intermediate stations in any order.
The FINISH QR code completes the hunt once all required
stations have been visited.

**Important:** Keep the generated QR codes and their
configuration together. Generating a new hunt creates
new identifiers and QR codes.

## 📱 How participants use it

**1. Start**

Scan the START QR code to begin the hunt and start the timer.

**2. Explore**

Find and scan the intermediate stations.
Progress is saved automatically on the device.

**3. Finish**

After visiting every intermediate station, scan FINISH.

**4. Share**

View the final time and share or download the result.

No registration or personal information is required.

## 🔒 Privacy and offline use

Fox Hunt PWA is designed with privacy in mind.

- Participant progress stays on the participant's device.
- Camera images are not uploaded or stored.
- No analytics, tracking, or participant accounts.

## Get ready

- Add your details to legal pages Impressum and Datenschutz
- Upload application with your configuration to a server (basic static website sufficient)
