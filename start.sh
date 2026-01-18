#!/bin/bash

# GameTok Startup Script
# Runs both client and server for local development/hosting

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}       GameTok Startup Script          ${NC}"
echo -e "${BLUE}========================================${NC}"
echo

# Set default password if not provided
if [ -z "$GAMETOK_PASSWORD" ]; then
    if [ -f .env ]; then
        export $(grep -v '^#' .env | xargs)
    fi
    if [ -z "$GAMETOK_PASSWORD" ]; then
        export GAMETOK_PASSWORD="pass1234"
        echo -e "${YELLOW}Warning: Using default password 'pass1234'${NC}"
        echo -e "${YELLOW}Set GAMETOK_PASSWORD env var or create .env file for custom password${NC}"
        echo
    fi
fi

# Check for Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}Error: Node.js is not installed${NC}"
    echo "Please install Node.js 18+ from https://nodejs.org"
    exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo -e "${RED}Error: Node.js 18+ required (found v$NODE_VERSION)${NC}"
    exit 1
fi

echo -e "${GREEN}✓ Node.js $(node -v) detected${NC}"

# Install client dependencies if needed
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}Installing client dependencies...${NC}"
    npm install
fi

# Install server dependencies if needed
if [ ! -d "server/node_modules" ]; then
    echo -e "${YELLOW}Installing server dependencies...${NC}"
    cd server && npm install && cd ..
fi

# Create server data directories if they don't exist
mkdir -p server/data/roms
mkdir -p server/data/save-states

echo -e "${GREEN}✓ Dependencies ready${NC}"
echo

# Get local IP for network access
LOCAL_IP=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")

echo -e "${BLUE}Starting GameTok services...${NC}"
echo
echo -e "${GREEN}Access URLs:${NC}"
echo -e "  Local:   ${BLUE}https://localhost:3000${NC}"
echo -e "  Network: ${BLUE}https://${LOCAL_IP}:3000${NC}"
echo
echo -e "${YELLOW}Note: Browser will warn about self-signed certificate - this is normal for development${NC}"
echo -e "${YELLOW}Press Ctrl+C to stop all services${NC}"
echo
echo -e "${BLUE}========================================${NC}"
echo

# Run both services concurrently
# Using npm run dev which already handles concurrently
npm run dev
