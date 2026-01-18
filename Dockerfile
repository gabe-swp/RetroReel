# GameTok Dockerfile
# Multi-stage build for smaller production image

# Stage 1: Build client
FROM node:20-alpine AS client-builder
WORKDIR /app

# Copy package files
COPY package*.json ./
RUN npm ci

# Copy source and build
COPY . .
RUN npm run build

# Stage 2: Build server
FROM node:20-alpine AS server-builder
WORKDIR /app/server

# Copy server package files
COPY server/package*.json ./
RUN npm ci

# Copy server source and build
COPY server/ .
RUN npm run build

# Stage 3: Production image
FROM node:20-alpine AS production
WORKDIR /app

# Install production dependencies only
COPY server/package*.json ./
RUN npm ci --only=production

# Copy built server (goes to /app/dist/)
COPY --from=server-builder /app/server/dist ./dist

# Copy built client to /dist (server expects ../../dist from /app/dist/index.js = /dist)
COPY --from=client-builder /app/dist /dist

# Create data directories (server expects ../../data from /app/dist/services/ = /app/data)
RUN mkdir -p data/roms data/save-states

# Create empty JSON files
RUN echo '[]' > data/roms.json && \
    echo '[]' > data/clips.json && \
    echo '[]' > data/save-states.json && \
    echo '[]' > data/playlists.json

# Environment variables
ENV NODE_ENV=production
ENV PORT=3001

# The password should be set at runtime via environment variable
# ENV GAMETOK_PASSWORD=your-secure-password

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3001/api/health || exit 1

# Start server
CMD ["node", "dist/index.js"]
