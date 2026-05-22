# Stage 1: Install production dependencies
FROM node:20-alpine AS prod-deps
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm ci --only=production

# Stage 2: Production runner
FROM node:20-alpine AS runner
WORKDIR /usr/src/app
ENV NODE_ENV=production
ENV PORT=3000

# Copy production dependencies
COPY --from=prod-deps /usr/src/app/node_modules ./node_modules

# Copy application source code
COPY . .

# Expose port
EXPOSE 3000

# Start application
CMD ["node", "app.js"]
