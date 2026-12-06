# MeetUp

MeetUp is a full-stack video meeting application for creating meetings, joining with a meeting code, collaborating by chat, and reviewing past sessions.

**Live demo:** [https://meet-up-one-snowy.vercel.app](https://meet-up-one-snowy.vercel.app)

## Features

- Clerk authentication for sign-in and registration
- Instant meetings with shareable `abc-def-ghi` codes
- Browser-to-browser video and audio with WebRTC
- Real-time participant presence, chat, and meeting controls
- Host controls for ending meetings
- Free and premium participant limits
- Meeting history, participants, and chat transcripts
- Neon PostgreSQL-backed meeting and user data

## Tech Stack

- **Client:** React 19, Vite, Tailwind CSS, React Router, Axios, Clerk, Socket.IO
- **Server:** Node.js, Express 5, Socket.IO, Clerk, Neon PostgreSQL
- **Communication:** WebRTC for media and Socket.IO for signaling and chat

## Project Structure

```text
MeetUp/
├── client/          # React and Vite frontend
│   └── src/
│       ├── components/
│       ├── config/
│       ├── hooks/
│       └── pages/
└── server/          # Express API and Socket.IO server
    └── src/
        ├── config/
        ├── controllers/
        ├── middleware/
        └── routes/
```

## Prerequisites

- Node.js 20.9 or newer
- npm
- A [Clerk](https://clerk.com/) application
- A [Neon](https://neon.com/) PostgreSQL database

## Environment Variables

Create `server/.env`:

```env
PORT=3000
DATABASE_URL=postgresql://...
CLERK_SECRET_KEY=sk_...
CLERK_WEBHOOK_SIGNING_SECRET=whsec_...
ORIGINS=http://localhost:5174
```

Create `client/.env`:

```env
VITE_CLERK_PUBLISHABLE_KEY=pk_...
VITE_BASE_URL=http://localhost:3000
```

`ORIGINS` accepts a comma-separated list of allowed frontend origins.

### Clerk Webhook

Configure a Clerk webhook that sends user lifecycle events to:

```text
https://<your-server-domain>/api/clerk
```

Subscribe to `user.created`, `user.updated`, and `user.deleted`. Use the webhook signing secret from Clerk as `CLERK_WEBHOOK_SIGNING_SECRET`.

## Local Development

Install dependencies and start both applications in separate terminals.

```powershell
cd server
npm install
npm run server
```

```powershell
cd client
npm install
npm run dev
```

The API runs on `http://localhost:3000` by default and the Vite client runs on `http://localhost:5174` unless Vite selects another port.

## Production Build

Build the frontend:

```powershell
cd client
npm run build
```

Start the backend:

```powershell
cd server
npm start
```

Configure `VITE_BASE_URL` to the deployed API URL and `ORIGINS` to the deployed frontend URL before starting the services.

## API Overview

- `POST /api/meetings` - create a meeting
- `GET /api/meetings/stats` - get plan and meeting statistics
- `GET /api/meetings/sessions` - list the user's meeting sessions
- `GET /api/meetings/sessions/:meetingId` - get session details
- `GET /api/meetings/:meetingId` - get a meeting
- `POST /api/clerk` - receive Clerk user webhooks

## Browser Requirements

Video meetings require browser permission for the camera and microphone. Use HTTPS or `localhost` for WebRTC and media-device access.

## License

This project is licensed under the ISC License. See [LICENSE](LICENSE).
