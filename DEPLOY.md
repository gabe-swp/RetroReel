# GameTok Deployment Guide

Deploy GameTok to a VPS with automatic HTTPS for global access.

## Local Development First

Before deploying to a VPS, test everything locally:

### Option 1: Native Development (Fastest)

```bash
# Install dependencies
npm install
cd server && npm install && cd ..

# Set password (optional, defaults to 'gametok-default-change-me')
export GAMETOK_PASSWORD=my-local-password

# Start both client and server
npm run dev

# Access at http://localhost:3000 (Vite dev server)
# Server runs at http://localhost:3001
```

### Option 2: Docker Local (Production-like)

```bash
# Create .env file with your password
echo "GAMETOK_PASSWORD=test-password" > .env

# Build and run locally
docker compose -f docker-compose.local.yml up --build

# Access at http://localhost:3001
```

Your data will be stored in `./local-data/` (persists across restarts).

### Login Persistence

After logging in once, your session is saved as a cookie (30 days). You won't need to re-enter your password unless you:
- Clear cookies
- Log out explicitly
- Session expires

---

## VPS Deployment

## Prerequisites

- A VPS (DigitalOcean, Vultr, Hetzner, Linode, etc.) - $5-10/month
- A domain name pointing to your VPS IP
- Docker and Docker Compose installed on the VPS

## Quick Start

### 1. Get a VPS

Recommended specs:
- 1 CPU, 1GB RAM minimum (2GB+ recommended for larger libraries)
- 20GB+ storage (depends on your ROM collection size)
- Ubuntu 22.04 or Debian 12

### 2. Install Docker

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo apt install docker-compose-plugin -y

# Log out and back in for group changes
```

### 3. Set Up DNS

Point your domain to your VPS IP:
```
Type: A
Name: gametok (or @ for root)
Value: YOUR_VPS_IP
TTL: 300
```

Wait for DNS propagation (5-30 minutes).

### 4. Deploy GameTok

```bash
# Clone or copy files to server
mkdir -p ~/gametok && cd ~/gametok

# Copy these files to the server:
# - Dockerfile
# - docker-compose.yml
# - Caddyfile
# - .env

# Create .env file with your password
echo "GAMETOK_PASSWORD=your-super-secure-password-here" > .env

# Edit Caddyfile - replace domain
nano Caddyfile
# Change: gametok.yourdomain.com -> your actual domain

# Build and start
docker compose up -d --build

# Check logs
docker compose logs -f
```

### 5. Access Your Server

Open `https://your-domain.com` in a browser.

Enter your password to connect.

## Configuration

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GAMETOK_PASSWORD` | Yes | - | Authentication password |
| `PORT` | No | 3001 | Internal server port |

### Persistent Data

All data is stored in Docker volumes:
- `gametok-data`: ROMs, save states, metadata
- `caddy-data`: SSL certificates
- `caddy-config`: Caddy configuration

### Backup

```bash
# Backup data volume
docker run --rm -v gametok-data:/data -v $(pwd):/backup alpine \
    tar czf /backup/gametok-backup-$(date +%Y%m%d).tar.gz /data

# Restore
docker run --rm -v gametok-data:/data -v $(pwd):/backup alpine \
    tar xzf /backup/gametok-backup-YYYYMMDD.tar.gz -C /
```

## Updating

```bash
cd ~/gametok

# Pull latest changes (if using git)
git pull

# Rebuild and restart
docker compose up -d --build
```

## Troubleshooting

### Check Container Status
```bash
docker compose ps
docker compose logs gametok
docker compose logs caddy
```

### SSL Certificate Issues
Caddy automatically obtains certificates from Let's Encrypt. If there are issues:
```bash
# Check Caddy logs
docker compose logs caddy

# Common fixes:
# - Ensure DNS is pointing to server
# - Ensure ports 80 and 443 are open
# - Wait for DNS propagation
```

### Connection Issues
```bash
# Test server directly
curl http://localhost:3001/api/health

# Test through Caddy
curl https://your-domain.com/api/health
```

### Reset Everything
```bash
# Stop containers
docker compose down

# Remove volumes (WARNING: deletes all data!)
docker volume rm gametok-data caddy-data caddy-config

# Start fresh
docker compose up -d --build
```

## Security Notes

1. **Use a strong password**: 32+ characters, random, unique
2. **Keep Docker updated**: `sudo apt update && sudo apt upgrade`
3. **Enable firewall**: Only allow ports 22, 80, 443
   ```bash
   sudo ufw allow 22
   sudo ufw allow 80
   sudo ufw allow 443
   sudo ufw enable
   ```
4. **Regular backups**: Automate with cron
5. **Monitor logs**: Check for unusual activity

## Alternative: Local Network Only

If you don't need global access, skip Caddy:

```bash
# Run server directly
cd server
npm install
GAMETOK_PASSWORD=your-password npm start
```

Access at `http://YOUR_LOCAL_IP:3001` from any device on your network.

## File Sizes

Approximate storage needs:
- NES ROMs: 50-500KB each
- SNES ROMs: 500KB-4MB each
- Genesis ROMs: 500KB-4MB each
- GBA ROMs: 4-32MB each
- N64 ROMs: 8-64MB each
- PS1 Games: 300-700MB each

Save states vary by system (100KB - 10MB).

Plan storage accordingly!
