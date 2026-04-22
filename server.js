// =============================================================================
// HOW TO RUN
// =============================================================================
//
// Option 1 — Normal (requires Node.js installed on your machine):
//   npm install
//   node server.js
//   → open http://localhost:4321
//
// Option 2 — Docker (requires Docker installed, Node.js not needed):
//   docker build -t csv-to-json .
//   docker run -p 4321:4321 csv-to-json
//   → open http://localhost:4321
//
//   What's happening in Docker:
//   - `docker build` reads the Dockerfile and creates a self-contained "image"
//     (think: a snapshot of a tiny Linux machine with Node + your files inside)
//   - `docker run -p 4321:4321` starts a container from that image and maps
//     port 4321 inside the container to port 4321 on your actual machine
//   - You hit localhost:4321 on your machine, traffic flows into the container
//
// =============================================================================

const express = require('express');

const app = express();
const PORT = process.env.PORT || 4321;

// Serve everything in the /public folder as static files.
// When a browser asks for "/" it gets /public/index.html automatically.
app.use(express.static('public'));

app.listen(PORT, () => {
  console.log(`csv-to-json running at http://localhost:${PORT}`);
});
