# GameTok Local Network Setup (WSL2)

Guide for running GameTok locally and accessing it from other devices on your network (phone, tablet, etc.).

## Quick Start

### 1. Set Password

Create `.env` file in the project root:
```bash
echo "GAMETOK_PASSWORD=pass1234" > .env
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Start Servers with Network Access

```bash
GAMETOK_PASSWORD=pass1234 npx concurrently "vite --host" "cd server && npm run dev"
```

This starts:
- **Client (Vite)**: http://localhost:3000
- **API Server**: http://localhost:3001

### 4. Get WSL IP Address

In the same WSL terminal:
```bash
hostname -I | awk '{print $1}'
```

Note this IP (e.g., `172.27.220.150`) - you'll need it for port forwarding.

---

## Accessing from Mobile/Other Devices

WSL2 runs in a virtual machine, so ports aren't automatically exposed to your LAN. You need to set up port forwarding on Windows.

### Step 1: Open PowerShell as Administrator

Press `Win + X` → Select **"Terminal (Admin)"** or **"PowerShell (Admin)"**

### Step 2: Set Up Port Forwarding

Replace `WSL_IP` with your actual WSL IP from step 4 above:

```powershell
netsh interface portproxy add v4tov4 listenport=3000 listenaddress=0.0.0.0 connectport=3000 connectaddress=WSL_IP

netsh interface portproxy add v4tov4 listenport=3001 listenaddress=0.0.0.0 connectport=3001 connectaddress=WSL_IP
```

Example with actual IP:
```powershell
netsh interface portproxy add v4tov4 listenport=3000 listenaddress=0.0.0.0 connectport=3000 connectaddress=172.27.220.150

netsh interface portproxy add v4tov4 listenport=3001 listenaddress=0.0.0.0 connectport=3001 connectaddress=172.27.220.150
```

### Step 3: Allow Through Windows Firewall

```powershell
netsh advfirewall firewall add rule name="GameTok" dir=in action=allow protocol=tcp localport=3000,3001
```

### Step 4: Get Your Windows LAN IP

```powershell
ipconfig
```

Look for your WiFi or Ethernet adapter's **IPv4 Address** (e.g., `192.168.1.100`)

### Step 5: Access from Mobile

On your phone/tablet, open browser and go to:
```
http://YOUR_WINDOWS_IP:3000
```

Example: `http://192.168.1.100:3000`

---

## After Computer Restart

The WSL IP address changes when you restart your computer. You'll need to update port forwarding:

### 1. Get New WSL IP

In WSL terminal:
```bash
hostname -I | awk '{print $1}'
```

### 2. Reset and Recreate Port Forwarding

In PowerShell (Admin):
```powershell
# Remove old rules
netsh interface portproxy reset

# Add new rules with updated IP
netsh interface portproxy add v4tov4 listenport=3000 listenaddress=0.0.0.0 connectport=3000 connectaddress=NEW_WSL_IP

netsh interface portproxy add v4tov4 listenport=3001 listenaddress=0.0.0.0 connectport=3001 connectaddress=NEW_WSL_IP
```

---

## Troubleshooting

### Check if servers are running

```bash
curl http://localhost:3000  # Should return HTML
curl http://localhost:3001/api/health  # Should return JSON
```

### Check current port forwarding rules

PowerShell:
```powershell
netsh interface portproxy show all
```

### Remove all port forwarding rules

PowerShell:
```powershell
netsh interface portproxy reset
```

### Check Windows Firewall rules

PowerShell:
```powershell
netsh advfirewall firewall show rule name="GameTok"
```

### Remove firewall rule

PowerShell:
```powershell
netsh advfirewall firewall delete rule name="GameTok"
```

---

## Reference

| Item | Value |
|------|-------|
| Client URL (local) | http://localhost:3000 |
| Server URL (local) | http://localhost:3001 |
| Client URL (network) | http://WINDOWS_IP:3000 |
| Server URL (network) | http://WINDOWS_IP:3001 |
| Password | Set in `.env` file |
| Default password | `pass1234` |

---

## Why This Is Needed

WSL2 uses a virtual network adapter with its own IP address. Windows automatically forwards `localhost` traffic to WSL2, but other devices on your network can't reach the WSL2 IP directly.

The `netsh interface portproxy` commands tell Windows to listen on all network interfaces (`0.0.0.0`) and forward traffic to the WSL2 VM. This allows other devices on your LAN to connect through your Windows machine's IP address.
