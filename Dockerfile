# Base image with official Node.js 20 LTS on Alpine Linux
FROM node:20-alpine AS base
WORKDIR /usr/src/app
EXPOSE 3000

# --- Development dependencies stage ---
FROM base AS dependencies
COPY package*.json ./
RUN npm ci && npm cache clean --force

# --- Production dependencies only stage ---
FROM base AS prod-dependencies
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# --- Development stage (hot-reloading with nodemon) ---
FROM dependencies AS development
ENV NODE_ENV=development
COPY . .
RUN chown -R node:node /usr/src/app
USER node
CMD ["npm", "run", "dev"]

# --- Production stage (lean, secure, non-root) ---
FROM base AS production
ENV NODE_ENV=production

# Copy only production node_modules from prod-dependencies stage
COPY --from=prod-dependencies /usr/src/app/node_modules ./node_modules
# Copy application code
COPY . .

# Set non-root ownership and user
RUN chown -R node:node /usr/src/app
USER node

# Health check to ensure the application server is up and responsive
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:' + (process.env.PORT || 3000) + '/', (res) => { process.exit(res.statusCode >= 200 && res.statusCode < 400 ? 0 : 1); }).on('error', () => process.exit(1));"

# Start production server
CMD ["node", "app.js"]
