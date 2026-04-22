# Start from an official Node.js image. "alpine" = a very small Linux distro.
# This is your base layer — everything else builds on top of it.
FROM node:18-alpine

# Set the working directory inside the container.
# All following commands run relative to this path.
WORKDIR /app

# Copy package.json (and package-lock.json if it exists) into the container.
# We copy these BEFORE the rest of the code so Docker can cache the
# npm install step — if you change only app code, this layer is reused.
COPY package*.json ./

# Install dependencies inside the container.
# --production skips devDependencies (we don't have any, but good habit).
RUN npm install --production

# Copy everything else into the container.
COPY . .

# Tell Docker which port the app listens on (documentation only — doesn't
# actually publish the port; that's the -p flag in `docker run`).
EXPOSE 4321

# The command to run when the container starts.
CMD ["node", "server.js"]
