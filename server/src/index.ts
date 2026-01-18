import express, { Request, Response, NextFunction } from 'express';
import { createServer as createHttpServer, Server as HttpServer } from 'http';
import { createServer as createHttpsServer, Server as HttpsServer } from 'https';
import { Server } from 'socket.io';
import cors from 'cors';
import path from 'path';
import multer from 'multer';
import fs from 'fs';
import selfsigned from 'selfsigned';
import {
  getDB,
  closeDB,
  getAllClips,
  getAllSaveStates,
  getAllPlaylists,
  getAllUsers,
  getClipById,
  getSaveStateById,
  getSaveStateByFileName,
  getPlaylistById,
  getUserById,
  createClip,
  createSaveState,
  createPlaylist,
  updateClip,
  updateSaveState,
  updatePlaylist,
  deleteClip,
  deleteSaveState,
  deletePlaylist,
  deleteUser,
  setUserAdmin,
  getStats,
  generateId,
  clipToApi,
  clipToApiWithConditions,
  clipFromApi,
  saveStateToApi,
  saveStateFromApi,
  playlistToApi,
  playlistFromApi,
  // Conditional clips system
  getAllGameMemoryProfiles,
  getGameMemoryProfileById,
  getGameMemoryProfileByRomHash,
  getGameMemoryProfilesBySystem,
  getFullGameMemoryProfile,
  getFullGameMemoryProfileByRomHash,
  updateGameMemoryProfile,
  getGameEventsByProfileId,
  getGameEventById,
  getMemoryAddressesByProfileId,
  gameMemoryProfileToApi,
  memoryAddressToApi,
  gameEventToApi,
  // Clip conditional settings
  createClipConditionalSettings,
  getClipConditionalSettingsByClipId,
  updateClipConditionalSettings,
  deleteClipConditionalSettings,
  clipConditionalSettingsToApi,
  createClipExitCondition,
  getClipExitConditionsByClipId,
  deleteClipExitConditionsByClipId,
  clipExitConditionToApi,
  // Room cleanup
  cleanupStaleRooms,
  cleanupZombieRooms,
  deleteAllRooms,
  getActiveRooms,
  markAllMembersDisconnected,
} from './db';
import { runAllSeeds } from './db/seeds';
import {
  register,
  login,
  authMiddleware,
  adminMiddleware,
  optionalAuthMiddleware,
  AuthRequest,
  AuthError,
} from './auth';
import { setupRoomSocket } from './roomSocket';

const app = express();
const PORT = process.env.PORT || 3001;
const USE_HTTPS = process.env.USE_HTTPS === 'true'; // HTTP by default, HTTPS opt-in

// Data directory for save state files
const DATA_DIR = path.join(__dirname, '../data');
const SAVE_STATES_DIR = path.join(DATA_DIR, 'save-states');
const CERTS_DIR = path.join(DATA_DIR, 'certs');

// Ensure directories exist
function ensureDataDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(SAVE_STATES_DIR)) {
    fs.mkdirSync(SAVE_STATES_DIR, { recursive: true });
  }
  if (!fs.existsSync(CERTS_DIR)) {
    fs.mkdirSync(CERTS_DIR, { recursive: true });
  }
}

// Get all local IP addresses for SSL certificate
function getLocalIPs(): string[] {
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  const ips: string[] = [];

  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      // Include all IPv4 addresses (both internal and external)
      if (net.family === 'IPv4') {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

// Generate or load self-signed SSL certificates (synchronous with selfsigned v2)
function getSSLCerts(): { key: string; cert: string } {
  const keyPath = path.join(CERTS_DIR, 'server.key');
  const certPath = path.join(CERTS_DIR, 'server.cert');

  // Check if certs already exist
  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    console.log('Loading existing SSL certificates...');
    return {
      key: fs.readFileSync(keyPath, 'utf8'),
      cert: fs.readFileSync(certPath, 'utf8'),
    };
  }

  // Get local IPs to include in certificate
  const localIPs = getLocalIPs();
  console.log('Local IPs for certificate:', localIPs);

  // Build Subject Alternative Names including all local IPs
  const altNames: Array<{ type: number; value?: string; ip?: string }> = [
    { type: 2, value: 'localhost' },
    { type: 2, value: '*.local' },
    { type: 7, ip: '127.0.0.1' },
  ];

  // Add all detected local IPs
  for (const ip of localIPs) {
    if (!altNames.some(alt => alt.ip === ip)) {
      altNames.push({ type: 7, ip });
    }
  }

  // Also add common local network IP ranges (in case IPs change)
  // This covers 192.168.x.x, 10.x.x.x, and 172.16-31.x.x ranges
  // Note: We can't use wildcards for IPs, but the detected IPs should cover most cases

  // Generate new self-signed certificate (selfsigned v2 is synchronous)
  console.log('Generating self-signed SSL certificate...');
  console.log('Certificate will be valid for:', altNames.map(a => a.value || a.ip).join(', '));

  const attrs = [{ name: 'commonName', value: 'GameTok Server' }];
  const pems = selfsigned.generate(attrs, {
    keySize: 2048,
    algorithm: 'sha256',
    days: 365,
    extensions: [
      { name: 'basicConstraints', cA: true },
      {
        name: 'subjectAltName',
        altNames,
      },
    ],
  });

  // Save certs for reuse
  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  console.log('SSL certificate saved to:', CERTS_DIR);

  return {
    key: pems.private,
    cert: pems.cert,
  };
}

ensureDataDirs();

// Server instances (assigned during async startup)
let httpServer: HttpServer | HttpsServer;
let io: Server;

// Initialize database on startup
getDB();

// Run database seeds (safe to run multiple times)
console.log('Checking database seeds...');
const seedResults = runAllSeeds();
seedResults.forEach(result => {
  console.log(`  ${result.name}: ${result.success ? '✓' : '✗'} ${result.message}`);
});

// ============ Middleware ============

// CORS configuration - allow credentials for auth
app.use(cors({
  origin: true,
  credentials: true,
}));

// Required headers for SharedArrayBuffer (EmulatorJS threading)
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  next();
});

// Parse JSON bodies (with larger limit for metadata)
app.use(express.json({ limit: '10mb' }));

// ============ File Upload Configuration ============

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max for save states
  },
});

// ============ Public Routes (No Auth) ============

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '3.0.0',
    authType: 'jwt',
  });
});

// ============ Auth Routes ============

// Register new user
app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      res.status(400).json({ error: 'Username, email, and password required' });
      return;
    }

    const result = await register(username, email, password);
    res.json({
      success: true,
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(400).json({ error: error.message, code: error.code });
    } else {
      console.error('Registration error:', error);
      res.status(500).json({ error: 'Registration failed' });
    }
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password required' });
      return;
    }

    const result = await login(email, password);
    res.json({
      success: true,
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(401).json({ error: error.message, code: error.code });
    } else {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Login failed' });
    }
  }
});

// Get current user info
app.get('/api/auth/me', authMiddleware, (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

// ============ Sync Manifest ============

// Check which items already exist on server (for upload deduplication)
// POST body: { clipIds?: string[], saveStateFileNames?: string[], playlistIds?: string[] }
// Returns: { existingClipIds: string[], existingSaveStateFileNames: string[], existingPlaylistIds: string[] }
app.post('/api/sync/check-existing', authMiddleware, (req: AuthRequest, res) => {
  try {
    const { clipIds = [], saveStateFileNames = [], playlistIds = [] } = req.body;

    const existingClipIds: string[] = [];
    const existingSaveStateFileNames: string[] = [];
    const existingPlaylistIds: string[] = [];

    // Check clips
    for (const clipId of clipIds) {
      const clip = getClipById(clipId);
      if (clip) {
        existingClipIds.push(clipId);
      }
    }

    // Check save states by filename - verify BOTH database AND file on disk
    for (const fileName of saveStateFileNames) {
      const state = getSaveStateByFileName(fileName);
      if (state) {
        // Also verify the actual file exists on disk
        const filePath = path.join(DATA_DIR, 'save-states', fileName);
        if (fs.existsSync(filePath)) {
          existingSaveStateFileNames.push(fileName);
        } else {
          console.warn(`Save state ${fileName} exists in DB but file missing on disk`);
        }
      }
    }

    // Check playlists
    for (const playlistId of playlistIds) {
      const playlist = getPlaylistById(playlistId);
      if (playlist) {
        existingPlaylistIds.push(playlistId);
      }
    }

    res.json({
      existingClipIds,
      existingSaveStateFileNames,
      existingPlaylistIds,
    });
  } catch (error) {
    console.error('Error checking existing items:', error);
    res.status(500).json({ error: 'Failed to check existing items' });
  }
});

// Get sync manifest (all metadata for full sync)
// Version 4: Includes memory profiles for offline conditional clip support
app.get('/api/sync/manifest', authMiddleware, (req: AuthRequest, res) => {
  try {
    // Use clipToApiWithConditions to include conditional settings
    const clips = getAllClips().map(clipToApiWithConditions);
    const saveStates = getAllSaveStates().map(saveStateToApi);
    const playlists = getAllPlaylists().map(playlistToApi);

    // Include memory profiles for offline conditional clip support
    const memoryProfiles = getAllGameMemoryProfiles().map(profile => {
      const full = getFullGameMemoryProfile(profile.id);
      if (!full) return gameMemoryProfileToApi(profile);
      return {
        ...gameMemoryProfileToApi(profile),
        addresses: full.addresses.map(memoryAddressToApi),
        events: full.events.map(gameEventToApi),
      };
    });

    // Calculate total size of save state files
    let totalSize = 0;
    for (const state of saveStates) {
      totalSize += (state.sizeBytes as number) || 0;
    }

    res.json({
      version: 4, // Bumped to v4 for memory profiles in manifest
      generatedAt: new Date().toISOString(),
      clips,
      saveStates,
      playlists,
      memoryProfiles,
      totalSize,
    });
  } catch (error) {
    console.error('Error generating manifest:', error);
    res.status(500).json({ error: 'Failed to generate manifest' });
  }
});

// ============ Clips Routes ============

// Get all clips
app.get('/api/clips', authMiddleware, (req: AuthRequest, res) => {
  try {
    const clips = getAllClips().map(clipToApi);
    res.json({ clips, count: clips.length });
  } catch (error) {
    console.error('Error fetching clips:', error);
    res.status(500).json({ error: 'Failed to fetch clips' });
  }
});

// Get single clip
app.get('/api/clips/:id', authMiddleware, (req: AuthRequest, res) => {
  try {
    const clip = getClipById(req.params.id);
    if (!clip) {
      res.status(404).json({ error: 'Clip not found' });
      return;
    }
    res.json({ clip: clipToApi(clip) });
  } catch (error) {
    console.error('Error fetching clip:', error);
    res.status(500).json({ error: 'Failed to fetch clip' });
  }
});

// Create clip (upsert - update if exists, with optional save state file)
app.post('/api/clips', authMiddleware, upload.single('saveState'), (req: AuthRequest, res) => {
  try {
    // Handle both JSON body and form-data formats
    let clipData;
    if (req.body.clip) {
      // Form-data with clip field (string that needs parsing)
      clipData = JSON.parse(req.body.clip);
    } else if (req.body.metadata) {
      // Form-data with metadata field
      clipData = JSON.parse(req.body.metadata);
    } else if (req.body && typeof req.body === 'object' && req.body.title) {
      // Direct JSON body (already parsed by express.json())
      clipData = req.body;
    } else {
      clipData = {};
    }

    if (!clipData.title || !clipData.system) {
      res.status(400).json({ error: 'Missing required fields: title, system' });
      return;
    }

    // romHash is optional - clips without it will use filename matching
    if (!clipData.romHash) {
      clipData.romHash = '';
    }

    // Generate ID if not provided
    const clipId = clipData.id || generateId('clip');

    // Handle save state file if provided
    if (req.file) {
      const saveStateFileName = clipData.saveStateFileName || `${clipId}.state`;

      // Save file to disk (always overwrite)
      const filePath = path.join(SAVE_STATES_DIR, saveStateFileName);
      fs.writeFileSync(filePath, req.file.buffer);

      // Check if save state exists
      const existingState = getSaveStateByFileName(saveStateFileName);
      if (existingState) {
        // Update existing save state
        updateSaveState(existingState.id, {
          system: clipData.system,
          size_bytes: req.file.buffer.length,
        });
      } else {
        // Create save state metadata
        const saveStateId = generateId('state');
        createSaveState({
          id: saveStateId,
          file_name: saveStateFileName,
          clip_id: clipId,
          system: clipData.system,
          size_bytes: req.file.buffer.length,
          is_standalone: 0,
          created_by: req.user?.id,
        });
      }

      clipData.saveStateFileName = saveStateFileName;
    }

    // Check if clip already exists
    const existing = getClipById(clipId);

    let result;
    if (existing) {
      // Update existing clip (only if owned by user or user is admin)
      if (existing.created_by && existing.created_by !== req.user?.id && !req.user?.isAdmin) {
        res.status(403).json({ error: 'Not authorized to update this clip' });
        return;
      }

      const updates = clipFromApi(clipData);
      result = updateClip(clipId, updates);
      console.log(`Updated clip: ${clipData.title} by ${req.user?.username}`);
    } else {
      // Create new clip
      // Override ID and createdBy to use server-side values
      clipData.id = clipId;
      clipData.createdBy = req.user?.id;  // Use authenticated user, not metadata

      const dbClip = clipFromApi(clipData);
      // Ensure created_by is set correctly (override any metadata value)
      dbClip.created_by = req.user?.id;
      result = createClip(dbClip);
      console.log(`Created clip: ${clipData.title} by ${req.user?.username}`);
    }

    res.json({ success: true, clip: clipToApi(result!) });
  } catch (error) {
    console.error('Error creating clip:', error);
    res.status(500).json({ error: 'Failed to create clip' });
  }
});

// Update clip
app.put('/api/clips/:id', authMiddleware, (req: AuthRequest, res) => {
  try {
    const existing = getClipById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Clip not found' });
      return;
    }

    // Check ownership (only owner or admin can update)
    if (existing.created_by && existing.created_by !== req.user?.id && !req.user?.isAdmin) {
      res.status(403).json({ error: 'Not authorized to update this clip' });
      return;
    }

    const updates = clipFromApi(req.body);
    const updated = updateClip(req.params.id, updates);

    if (updated) {
      res.json({ success: true, clip: clipToApi(updated) });
    } else {
      res.status(500).json({ error: 'Failed to update clip' });
    }
  } catch (error) {
    console.error('Error updating clip:', error);
    res.status(500).json({ error: 'Failed to update clip' });
  }
});

// Delete clip
app.delete('/api/clips/:id', authMiddleware, (req: AuthRequest, res) => {
  try {
    const existing = getClipById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Clip not found' });
      return;
    }

    // Check ownership (only owner or admin can delete)
    if (existing.created_by && existing.created_by !== req.user?.id && !req.user?.isAdmin) {
      res.status(403).json({ error: 'Not authorized to delete this clip' });
      return;
    }

    // Delete associated save state file
    if (existing.save_state_file_name) {
      const filePath = path.join(SAVE_STATES_DIR, existing.save_state_file_name);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    const deleted = deleteClip(req.params.id);
    if (deleted) {
      console.log(`Deleted clip: ${req.params.id} by ${req.user?.username}`);
      res.json({ success: true });
    } else {
      res.status(500).json({ error: 'Failed to delete clip' });
    }
  } catch (error) {
    console.error('Error deleting clip:', error);
    res.status(500).json({ error: 'Failed to delete clip' });
  }
});

// ============ Clip Conditional Settings Routes ============

// Get conditional settings for a clip
app.get('/api/clips/:id/conditions', authMiddleware, (req: AuthRequest, res) => {
  try {
    const clipId = req.params.id;
    const settings = getClipConditionalSettingsByClipId(clipId);
    const exitConditions = getClipExitConditionsByClipId(clipId);

    if (!settings) {
      res.json({ settings: null, exitConditions: [] });
      return;
    }

    res.json({
      settings: clipConditionalSettingsToApi(settings),
      exitConditions: exitConditions.map(clipExitConditionToApi),
    });
  } catch (error) {
    console.error('Error fetching clip conditions:', error);
    res.status(500).json({ error: 'Failed to fetch clip conditions' });
  }
});

// Set conditional settings for a clip
app.put('/api/clips/:id/conditions', authMiddleware, (req: AuthRequest, res) => {
  try {
    const clipId = req.params.id;
    let clip = getClipById(clipId);

    const { settings, exitConditions, clipData } = req.body;

    // If clip doesn't exist but clipData is provided, create it
    if (!clip && clipData) {
      console.log(`Creating clip ${clipId} from conditions request...`);
      console.log(`Clip data:`, JSON.stringify(clipData, null, 2));

      const dbClip = clipFromApi({ ...clipData, id: clipId });

      // Only set created_by if the user exists in the database (foreign key constraint)
      if (req.user?.id) {
        const userExists = getUserById(req.user.id);
        console.log(`User ${req.user.id} exists in DB: ${!!userExists}`);
        dbClip.created_by = userExists ? req.user.id : undefined;
      } else {
        dbClip.created_by = undefined;
      }

      console.log(`DB clip to create:`, JSON.stringify(dbClip, null, 2));

      try {
        clip = createClip(dbClip);
        console.log(`Created clip: ${clipData.title || clipId} by ${req.user?.username || 'anonymous'}`);
      } catch (createError) {
        console.error(`Failed to create clip:`, createError);
        res.status(500).json({ error: `Failed to create clip: ${(createError as Error).message}` });
        return;
      }
    }

    if (!clip) {
      res.status(404).json({ error: 'Clip not found. Provide clipData to create it.' });
      return;
    }

    // Check ownership
    if (clip.created_by && clip.created_by !== req.user?.id && !req.user?.isAdmin) {
      res.status(403).json({ error: 'Not authorized to modify this clip' });
      return;
    }

    // Delete existing settings and conditions
    deleteClipConditionalSettings(clipId);
    deleteClipExitConditionsByClipId(clipId);

    // If no settings provided, just clear conditions
    if (!settings || !exitConditions || exitConditions.length === 0) {
      res.json({ success: true, settings: null, exitConditions: [] });
      return;
    }

    // Validate profile_id exists if provided (foreign key constraint)
    let validatedProfileId = settings.profileId || null;
    if (validatedProfileId) {
      const profileExists = getGameMemoryProfileById(validatedProfileId);
      if (!profileExists) {
        console.warn(`Profile ${validatedProfileId} not found, setting to null`);
        validatedProfileId = null;
      }
    }

    // Create new settings
    const newSettings = createClipConditionalSettings({
      id: `cond_${clipId}_${Date.now()}`,
      clip_id: clipId,
      profile_id: validatedProfileId,
      exit_logic: settings.exitLogic || 'OR',
      condition_timeout: settings.conditionTimeout || null,
      min_play_time: settings.minPlayTime || 1,
      on_timeout: settings.onTimeout || 'next',
      debounce_ms: settings.debounceMs || 2000,
      show_condition_hint: settings.showConditionHint !== false ? 1 : 0,
    });

    // Create exit conditions - validate event_ids exist (foreign key constraint)
    const createdConditions = exitConditions.map((ec: { eventId?: string; conditionType?: string; customCondition?: object }, index: number) => {
      let validatedEventId: string | null = ec.eventId || null;

      // Validate event exists if provided
      if (validatedEventId) {
        const eventExists = getGameEventById(validatedEventId);
        if (!eventExists) {
          console.warn(`Event ${validatedEventId} not found, setting to null`);
          validatedEventId = null;
        }
      }

      return createClipExitCondition({
        id: `exit_${clipId}_${index}_${Date.now()}`,
        clip_id: clipId,
        event_id: validatedEventId || undefined,
        condition_type: ec.conditionType || 'win',
        custom_condition: ec.customCondition ? JSON.stringify(ec.customCondition) : undefined,
        sort_order: index,
      });
    });

    console.log(`Updated conditions for clip ${clipId}: ${createdConditions.length} exit conditions`);

    res.json({
      success: true,
      settings: clipConditionalSettingsToApi(newSettings),
      exitConditions: createdConditions.map(clipExitConditionToApi),
    });
  } catch (error) {
    console.error('Error updating clip conditions:', error);
    res.status(500).json({ error: 'Failed to update clip conditions' });
  }
});

// Delete conditional settings for a clip
app.delete('/api/clips/:id/conditions', authMiddleware, (req: AuthRequest, res) => {
  try {
    const clipId = req.params.id;
    const clip = getClipById(clipId);

    if (!clip) {
      res.status(404).json({ error: 'Clip not found' });
      return;
    }

    // Check ownership
    if (clip.created_by && clip.created_by !== req.user?.id && !req.user?.isAdmin) {
      res.status(403).json({ error: 'Not authorized to modify this clip' });
      return;
    }

    deleteClipConditionalSettings(clipId);
    deleteClipExitConditionsByClipId(clipId);

    console.log(`Deleted conditions for clip ${clipId}`);
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting clip conditions:', error);
    res.status(500).json({ error: 'Failed to delete clip conditions' });
  }
});

// ============ Save States Routes ============

// Get all save states
app.get('/api/save-states', authMiddleware, (req: AuthRequest, res) => {
  try {
    const saveStates = getAllSaveStates().map(saveStateToApi);
    const totalSize = saveStates.reduce((sum, s) => sum + ((s.sizeBytes as number) || 0), 0);
    res.json({ saveStates, count: saveStates.length, totalSize });
  } catch (error) {
    console.error('Error fetching save states:', error);
    res.status(500).json({ error: 'Failed to fetch save states' });
  }
});

// Upload save state (upsert - update if exists)
app.post('/api/save-states', authMiddleware, upload.single('file'), (req: AuthRequest, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file provided' });
      return;
    }

    const metadata = JSON.parse(req.body.metadata || '{}');

    if (!metadata.fileName || !metadata.system) {
      res.status(400).json({ error: 'Missing required metadata: fileName, system' });
      return;
    }

    // Save file to disk (always overwrite)
    const filePath = path.join(SAVE_STATES_DIR, metadata.fileName);
    fs.writeFileSync(filePath, req.file.buffer);

    // Check if save state already exists by file_name
    const existing = getSaveStateByFileName(metadata.fileName);

    let result;
    if (existing) {
      // Update existing save state
      result = updateSaveState(existing.id, {
        system: metadata.system,
        size_bytes: req.file.buffer.length,
        display_name: metadata.displayName,
        rom_id: metadata.romId,
        rom_file_name: metadata.romFileName,
        is_standalone: metadata.isStandalone ? 1 : 0,
      });
      console.log(`Updated save state: ${metadata.fileName} (${req.file.buffer.length} bytes)`);
    } else {
      // Create new save state
      // NOTE: Don't include clip_id here - it may reference a clip that doesn't exist yet
      // The clip will be created separately and link by saveStateFileName
      const saveStateId = metadata.id || generateId('state');
      result = createSaveState({
        id: saveStateId,
        file_name: metadata.fileName,
        clip_id: undefined,  // Don't set FK - clip may not exist yet
        system: metadata.system,
        size_bytes: req.file.buffer.length,
        display_name: metadata.displayName,
        rom_id: metadata.romId,
        rom_file_name: metadata.romFileName,
        is_standalone: metadata.isStandalone ? 1 : 0,
        created_by: req.user?.id,  // Use authenticated user, not metadata
      });
      console.log(`Created save state: ${metadata.fileName} (${req.file.buffer.length} bytes)`);
    }

    res.json({ success: true, saveState: saveStateToApi(result!) });
  } catch (error) {
    console.error('Error uploading save state:', error);
    res.status(500).json({ error: 'Failed to upload save state' });
  }
});

// Download save state file
app.get('/api/save-states/file/:fileName', authMiddleware, (req: AuthRequest, res) => {
  try {
    const filePath = path.join(SAVE_STATES_DIR, req.params.fileName);

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Save state file not found' });
      return;
    }

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(filePath);
  } catch (error) {
    console.error('Error downloading save state:', error);
    res.status(500).json({ error: 'Failed to download save state' });
  }
});

// Delete save state
app.delete('/api/save-states/:id', authMiddleware, (req: AuthRequest, res) => {
  try {
    const existing = getSaveStateById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Save state not found' });
      return;
    }

    // Check ownership
    if (existing.created_by && existing.created_by !== req.user?.id && !req.user?.isAdmin) {
      res.status(403).json({ error: 'Not authorized to delete this save state' });
      return;
    }

    // Delete file
    const filePath = path.join(SAVE_STATES_DIR, existing.file_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    const deleted = deleteSaveState(req.params.id);
    if (deleted) {
      res.json({ success: true });
    } else {
      res.status(500).json({ error: 'Failed to delete save state' });
    }
  } catch (error) {
    console.error('Error deleting save state:', error);
    res.status(500).json({ error: 'Failed to delete save state' });
  }
});

// ============ Playlists Routes ============

// Get all playlists
app.get('/api/playlists', authMiddleware, (req: AuthRequest, res) => {
  try {
    const playlists = getAllPlaylists().map(playlistToApi);
    res.json({ playlists, count: playlists.length });
  } catch (error) {
    console.error('Error fetching playlists:', error);
    res.status(500).json({ error: 'Failed to fetch playlists' });
  }
});

// Get single playlist
app.get('/api/playlists/:id', authMiddleware, (req: AuthRequest, res) => {
  try {
    const playlist = getPlaylistById(req.params.id);
    if (!playlist) {
      res.status(404).json({ error: 'Playlist not found' });
      return;
    }
    res.json({ playlist: playlistToApi(playlist) });
  } catch (error) {
    console.error('Error fetching playlist:', error);
    res.status(500).json({ error: 'Failed to fetch playlist' });
  }
});

// Create playlist (upsert - update if exists)
app.post('/api/playlists', authMiddleware, (req: AuthRequest, res) => {
  try {
    const playlistData = req.body;

    if (!playlistData.name) {
      res.status(400).json({ error: 'Missing required field: name' });
      return;
    }

    const playlistId = playlistData.id || generateId('playlist');

    // Check if playlist already exists
    const existing = getPlaylistById(playlistId);

    let result;
    if (existing) {
      // Update existing playlist (only if owned by user or user is admin)
      if (existing.created_by && existing.created_by !== req.user?.id && !req.user?.isAdmin) {
        res.status(403).json({ error: 'Not authorized to update this playlist' });
        return;
      }

      const updates = playlistFromApi(playlistData);
      result = updatePlaylist(playlistId, updates);
      console.log(`Updated playlist: ${playlistData.name} by ${req.user?.username}`);
    } else {
      // Create new playlist
      // Override ID and createdBy to use server-side values
      playlistData.id = playlistId;
      playlistData.createdBy = req.user?.id;  // Use authenticated user, not metadata

      const dbPlaylist = playlistFromApi(playlistData);
      // Ensure created_by is set correctly (override any metadata value)
      dbPlaylist.created_by = req.user?.id;
      result = createPlaylist(dbPlaylist);
      console.log(`Created playlist: ${playlistData.name} by ${req.user?.username}`);
    }

    res.json({ success: true, playlist: playlistToApi(result!) });
  } catch (error) {
    console.error('Error creating playlist:', error);
    res.status(500).json({ error: 'Failed to create playlist' });
  }
});

// Update playlist
app.put('/api/playlists/:id', authMiddleware, (req: AuthRequest, res) => {
  try {
    const existing = getPlaylistById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Playlist not found' });
      return;
    }

    // Check ownership
    if (existing.created_by && existing.created_by !== req.user?.id && !req.user?.isAdmin) {
      res.status(403).json({ error: 'Not authorized to update this playlist' });
      return;
    }

    const updates = playlistFromApi(req.body);
    const updated = updatePlaylist(req.params.id, updates);

    if (updated) {
      res.json({ success: true, playlist: playlistToApi(updated) });
    } else {
      res.status(500).json({ error: 'Failed to update playlist' });
    }
  } catch (error) {
    console.error('Error updating playlist:', error);
    res.status(500).json({ error: 'Failed to update playlist' });
  }
});

// Delete playlist
app.delete('/api/playlists/:id', authMiddleware, (req: AuthRequest, res) => {
  try {
    const existing = getPlaylistById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Playlist not found' });
      return;
    }

    // Check ownership
    if (existing.created_by && existing.created_by !== req.user?.id && !req.user?.isAdmin) {
      res.status(403).json({ error: 'Not authorized to delete this playlist' });
      return;
    }

    const deleted = deletePlaylist(req.params.id);
    if (deleted) {
      console.log(`Deleted playlist: ${req.params.id} by ${req.user?.username}`);
      res.json({ success: true });
    } else {
      res.status(500).json({ error: 'Failed to delete playlist' });
    }
  } catch (error) {
    console.error('Error deleting playlist:', error);
    res.status(500).json({ error: 'Failed to delete playlist' });
  }
});

// ============ Admin Routes ============

// Get server stats
app.get('/api/admin/stats', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const stats = getStats();
    res.json(stats);
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Get all users (admin only)
app.get('/api/admin/users', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const users = getAllUsers().map(u => ({
      id: u.id,
      username: u.username,
      email: u.email,
      isAdmin: u.is_admin === 1,
      createdAt: u.created_at,
    }));
    res.json({ users, count: users.length });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// Delete user (admin only)
app.delete('/api/admin/users/:id', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const userId = req.params.id;

    // Prevent self-deletion
    if (userId === req.user?.id) {
      res.status(400).json({ error: 'Cannot delete your own account' });
      return;
    }

    const user = getUserById(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const deleted = deleteUser(userId);
    if (deleted) {
      console.log(`Admin ${req.user?.username} deleted user: ${user.username}`);
      res.json({ success: true });
    } else {
      res.status(500).json({ error: 'Failed to delete user' });
    }
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// Toggle user admin status (admin only)
app.post('/api/admin/users/:id/toggle-admin', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const userId = req.params.id;

    // Prevent self-demotion
    if (userId === req.user?.id) {
      res.status(400).json({ error: 'Cannot change your own admin status' });
      return;
    }

    const user = getUserById(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const newAdminStatus = user.is_admin !== 1;
    const updated = setUserAdmin(userId, newAdminStatus);

    if (updated) {
      console.log(`Admin ${req.user?.username} set ${user.username} admin=${newAdminStatus}`);
      res.json({
        success: true,
        user: {
          id: updated.id,
          username: updated.username,
          email: updated.email,
          isAdmin: updated.is_admin === 1,
          createdAt: updated.created_at,
        },
      });
    } else {
      res.status(500).json({ error: 'Failed to update user' });
    }
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// Get all clips with owner info (admin only)
app.get('/api/admin/clips', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const clips = getAllClips().map(clip => {
      const owner = clip.created_by ? getUserById(clip.created_by) : null;
      return {
        ...clipToApi(clip),
        ownerUsername: owner?.username || 'Unknown',
      };
    });
    res.json({ clips, count: clips.length });
  } catch (error) {
    console.error('Error fetching clips:', error);
    res.status(500).json({ error: 'Failed to fetch clips' });
  }
});

// Admin delete any clip
app.delete('/api/admin/clips/:id', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const clip = getClipById(req.params.id);
    if (!clip) {
      res.status(404).json({ error: 'Clip not found' });
      return;
    }

    // Delete associated save state file
    if (clip.save_state_file_name) {
      const filePath = path.join(SAVE_STATES_DIR, clip.save_state_file_name);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    const deleted = deleteClip(req.params.id);
    if (deleted) {
      console.log(`Admin ${req.user?.username} deleted clip: ${clip.title}`);
      res.json({ success: true });
    } else {
      res.status(500).json({ error: 'Failed to delete clip' });
    }
  } catch (error) {
    console.error('Error deleting clip:', error);
    res.status(500).json({ error: 'Failed to delete clip' });
  }
});

// Get all playlists with owner info (admin only)
app.get('/api/admin/playlists', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const playlists = getAllPlaylists().map(playlist => {
      const owner = playlist.created_by ? getUserById(playlist.created_by) : null;
      return {
        ...playlistToApi(playlist),
        ownerUsername: owner?.username || 'Unknown',
      };
    });
    res.json({ playlists, count: playlists.length });
  } catch (error) {
    console.error('Error fetching playlists:', error);
    res.status(500).json({ error: 'Failed to fetch playlists' });
  }
});

// Admin delete any playlist
app.delete('/api/admin/playlists/:id', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const playlist = getPlaylistById(req.params.id);
    if (!playlist) {
      res.status(404).json({ error: 'Playlist not found' });
      return;
    }

    const deleted = deletePlaylist(req.params.id);
    if (deleted) {
      console.log(`Admin ${req.user?.username} deleted playlist: ${playlist.name}`);
      res.json({ success: true });
    } else {
      res.status(500).json({ error: 'Failed to delete playlist' });
    }
  } catch (error) {
    console.error('Error deleting playlist:', error);
    res.status(500).json({ error: 'Failed to delete playlist' });
  }
});

// Get all save states with owner info (admin only)
app.get('/api/admin/save-states', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const rawStates = getAllSaveStates();
    const totalSize = rawStates.reduce((sum, s) => sum + (s.size_bytes || 0), 0);
    const saveStates = rawStates.map(state => {
      const owner = state.created_by ? getUserById(state.created_by) : null;
      return {
        ...saveStateToApi(state),
        ownerUsername: owner?.username || 'Unknown',
      };
    });
    res.json({ saveStates, count: saveStates.length, totalSize });
  } catch (error) {
    console.error('Error fetching save states:', error);
    res.status(500).json({ error: 'Failed to fetch save states' });
  }
});

// Admin delete any save state
app.delete('/api/admin/save-states/:id', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const state = getSaveStateById(req.params.id);
    if (!state) {
      res.status(404).json({ error: 'Save state not found' });
      return;
    }

    // Delete file
    const filePath = path.join(SAVE_STATES_DIR, state.file_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    const deleted = deleteSaveState(req.params.id);
    if (deleted) {
      console.log(`Admin ${req.user?.username} deleted save state: ${state.file_name}`);
      res.json({ success: true });
    } else {
      res.status(500).json({ error: 'Failed to delete save state' });
    }
  } catch (error) {
    console.error('Error deleting save state:', error);
    res.status(500).json({ error: 'Failed to delete save state' });
  }
});

// ============ Admin Room Management ============

// Get all rooms (admin only)
app.get('/api/admin/rooms', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    const { getPublicRoomsWithMembers, getActiveRooms } = require('./db');
    const publicRooms = getPublicRoomsWithMembers();
    const activeRooms = getActiveRooms();
    res.json({
      total: activeRooms.length,
      publicRooms: publicRooms.map((r: Record<string, unknown>) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        status: r.status,
        memberCount: r.members?.length || 0,
        createdAt: r.created_at,
      })),
    });
  } catch (error) {
    console.error('Error fetching rooms:', error);
    res.status(500).json({ error: 'Failed to fetch rooms' });
  }
});

// Delete all rooms (admin only)
app.delete('/api/admin/rooms', authMiddleware, adminMiddleware, (req: AuthRequest, res) => {
  try {
    console.log('[Admin] Deleting all rooms...');
    const result = deleteAllRooms();
    console.log(`[Admin] Deleted ${result.deletedRooms} rooms, ${result.deletedMembers} members`);
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Error deleting rooms:', error);
    res.status(500).json({ error: 'Failed to delete rooms' });
  }
});

// ============ Game Memory Profiles API (Conditional Clips) ============

// Get all game memory profiles
app.get('/api/memory-profiles', optionalAuthMiddleware, (req, res) => {
  try {
    const profiles = getAllGameMemoryProfiles();
    res.json(profiles.map(gameMemoryProfileToApi));
  } catch (error) {
    console.error('Error fetching memory profiles:', error);
    res.status(500).json({ error: 'Failed to fetch memory profiles' });
  }
});

// Get memory profile by ROM hash (used for auto-detection)
app.get('/api/memory-profiles/by-hash/:hash', optionalAuthMiddleware, (req, res) => {
  try {
    const fullProfile = getFullGameMemoryProfileByRomHash(req.params.hash);
    if (!fullProfile) {
      res.status(404).json({ error: 'No memory profile found for this ROM' });
      return;
    }

    res.json({
      profile: gameMemoryProfileToApi(fullProfile.profile),
      addresses: fullProfile.addresses.map(memoryAddressToApi),
      events: fullProfile.events.map(gameEventToApi),
    });
  } catch (error) {
    console.error('Error fetching memory profile by hash:', error);
    res.status(500).json({ error: 'Failed to fetch memory profile' });
  }
});

// Get full memory profile by ID (with addresses and events)
app.get('/api/memory-profiles/:id', optionalAuthMiddleware, (req, res) => {
  try {
    const fullProfile = getFullGameMemoryProfile(req.params.id);
    if (!fullProfile) {
      res.status(404).json({ error: 'Memory profile not found' });
      return;
    }

    res.json({
      profile: gameMemoryProfileToApi(fullProfile.profile),
      addresses: fullProfile.addresses.map(memoryAddressToApi),
      events: fullProfile.events.map(gameEventToApi),
    });
  } catch (error) {
    console.error('Error fetching memory profile:', error);
    res.status(500).json({ error: 'Failed to fetch memory profile' });
  }
});

// Get events for a profile (grouped by category)
app.get('/api/memory-profiles/:id/events', optionalAuthMiddleware, (req, res) => {
  try {
    const profile = getGameMemoryProfileById(req.params.id);
    if (!profile) {
      res.status(404).json({ error: 'Memory profile not found' });
      return;
    }

    const events = getGameEventsByProfileId(req.params.id);

    // Group events by category
    const grouped: Record<string, unknown[]> = {};
    for (const event of events) {
      const category = event.category;
      if (!grouped[category]) {
        grouped[category] = [];
      }
      grouped[category].push(gameEventToApi(event));
    }

    res.json({
      profileId: req.params.id,
      gameName: profile.game_name,
      events: grouped,
      totalEvents: events.length,
    });
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

// Get addresses for a profile
app.get('/api/memory-profiles/:id/addresses', optionalAuthMiddleware, (req, res) => {
  try {
    const profile = getGameMemoryProfileById(req.params.id);
    if (!profile) {
      res.status(404).json({ error: 'Memory profile not found' });
      return;
    }

    const addresses = getMemoryAddressesByProfileId(req.params.id);

    res.json({
      profileId: req.params.id,
      gameName: profile.game_name,
      baseOffset: profile.base_offset,
      addresses: addresses.map(memoryAddressToApi),
    });
  } catch (error) {
    console.error('Error fetching addresses:', error);
    res.status(500).json({ error: 'Failed to fetch addresses' });
  }
});

// Update memory profile (for calibration)
app.put('/api/memory-profiles/:id', optionalAuthMiddleware, (req, res) => {
  try {
    const profile = getGameMemoryProfileById(req.params.id);
    if (!profile) {
      res.status(404).json({ error: 'Memory profile not found' });
      return;
    }

    const { baseOffset, verified, propagateToSystem } = req.body;

    // Build updates object
    const updates: Record<string, unknown> = {};
    if (typeof baseOffset === 'number') {
      updates.base_offset = baseOffset;
    }
    if (typeof verified === 'boolean') {
      updates.verified = verified ? 1 : 0;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'No valid updates provided' });
      return;
    }

    const updated = updateGameMemoryProfile(req.params.id, updates);
    if (!updated) {
      res.status(500).json({ error: 'Failed to update profile' });
      return;
    }

    console.log(`Updated memory profile ${req.params.id}: baseOffset=${baseOffset}, verified=${verified}`);

    // Propagate base_offset to all other profiles of the same system (core)
    // This is because the WASM heap offset is consistent per emulator core
    let propagatedCount = 0;
    if (propagateToSystem && typeof baseOffset === 'number') {
      const systemProfiles = getGameMemoryProfilesBySystem(profile.system);
      for (const otherProfile of systemProfiles) {
        if (otherProfile.id !== profile.id && !otherProfile.verified) {
          updateGameMemoryProfile(otherProfile.id, {
            base_offset: baseOffset,
            verified: 1,
          });
          propagatedCount++;
        }
      }
      if (propagatedCount > 0) {
        console.log(`Propagated base_offset ${baseOffset} to ${propagatedCount} other ${profile.system.toUpperCase()} profiles`);
      }
    }

    res.json({
      ...gameMemoryProfileToApi(updated),
      propagatedCount,
    });
  } catch (error) {
    console.error('Error updating memory profile:', error);
    res.status(500).json({ error: 'Failed to update memory profile' });
  }
});

// ============ Legacy Static File Serving ============

// Keep save state file serving for backward compatibility
app.use('/data/save-states', authMiddleware, express.static(SAVE_STATES_DIR, {
  setHeaders: (res) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  },
}));

// ============ Frontend Serving ============

// Serve built frontend (production)
const distPath = path.join(__dirname, '../../dist');
app.use(express.static(distPath, {
  setHeaders: (res) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  },
}));

// SPA fallback - serve index.html for client-side routing
app.get('*', (req, res) => {
  // Don't serve index.html for API or data routes
  if (req.path.startsWith('/api/') || req.path.startsWith('/data/')) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.sendFile(path.join(distPath, 'index.html'));
});

// ============ Periodic Room Cleanup ============

// Clean up stale rooms every 5 minutes
const CLEANUP_INTERVAL = 5 * 60 * 1000; // 5 minutes
let cleanupIntervalId: NodeJS.Timeout | null = null;

function startRoomCleanup(): void {
  cleanupIntervalId = setInterval(() => {
    try {
      const result = cleanupStaleRooms();
      if (result.deletedRooms > 0) {
        console.log(`Room cleanup: deleted ${result.deletedRooms} stale rooms, ${result.deletedMembers} members`);
      }
    } catch (error) {
      console.error('Error during room cleanup:', error);
    }
  }, CLEANUP_INTERVAL);

  // Run once on startup after a short delay
  setTimeout(() => {
    try {
      const result = cleanupStaleRooms();
      if (result.deletedRooms > 0) {
        console.log(`Initial room cleanup: deleted ${result.deletedRooms} stale rooms, ${result.deletedMembers} members`);
      }
    } catch (error) {
      console.error('Error during initial room cleanup:', error);
    }
  }, 5000);
}

// ============ Graceful Shutdown ============

function gracefulShutdown(signal: string): void {
  console.log(`\n${signal} received. Starting graceful shutdown...`);

  // Stop cleanup interval
  if (cleanupIntervalId) {
    clearInterval(cleanupIntervalId);
    cleanupIntervalId = null;
  }

  // Notify all connected room members about shutdown
  const activeRooms = getActiveRooms();
  if (activeRooms.length > 0) {
    console.log(`Notifying ${activeRooms.length} active rooms about shutdown...`);
    for (const room of activeRooms) {
      io.to(room.id).emit('room:closed', {
        reason: 'Server shutting down',
      });
    }
  }

  // Mark all members as disconnected (preserves scores for potential restart)
  const disconnectedCount = markAllMembersDisconnected();
  if (disconnectedCount > 0) {
    console.log(`Marked ${disconnectedCount} room members as disconnected`);
  }

  // Give time for notifications to send
  setTimeout(() => {
    // Close all socket connections
    io.disconnectSockets(true);

    // Close HTTP server
    httpServer.close(() => {
      console.log('HTTP server closed');
      closeDB();
      console.log('Database closed');
      process.exit(0);
    });

    // Force exit after timeout if server doesn't close gracefully
    setTimeout(() => {
      console.error('Forced shutdown after timeout');
      closeDB();
      process.exit(1);
    }, 5000);
  }, 500);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// ============ Start Server ============

// Create HTTP or HTTPS server
if (USE_HTTPS) {
  const sslCerts = getSSLCerts();
  httpServer = createHttpsServer(sslCerts, app);
} else {
  httpServer = createHttpServer(app);
}

// Initialize Socket.io
io = new Server(httpServer, {
  cors: {
    origin: true,
    credentials: true,
  },
});

// Initialize Socket.io for rooms
setupRoomSocket(io);
console.log('Socket.io room handlers initialized');

httpServer.listen(PORT, () => {
  // Start periodic room cleanup
  startRoomCleanup();

  const protocol = USE_HTTPS ? 'https' : 'http';
  const securityNote = USE_HTTPS
    ? '║  Security: HTTPS (self-signed certificate)                   ║'
    : '║  Security: HTTP (set USE_HTTPS=true for HTTPS)               ║';

  console.log(`
╔══════════════════════════════════════════════════════════════╗
║                    GameTok Server v3.2                       ║
║              SQLite + JWT Auth + Socket.io                   ║
╠══════════════════════════════════════════════════════════════╣
║  URL: ${(protocol + '://localhost:' + PORT).padEnd(55)}║
${securityNote}
║  Database: SQLite (data/gametok.db)                          ║
║  Auth: JWT (Bearer token)                                    ║
║  Realtime: Socket.io (multiplayer rooms)                     ║
╠══════════════════════════════════════════════════════════════╣
║  Auth Endpoints:                                             ║
║    POST /api/auth/register  - Create account                 ║
║    POST /api/auth/login     - Login, get JWT token           ║
║    GET  /api/auth/me        - Get current user               ║
╠══════════════════════════════════════════════════════════════╣
║  API Endpoints (require auth):                               ║
║    GET  /api/sync/manifest  - Full sync manifest             ║
║    GET  /api/clips          - List clips                     ║
║    POST /api/clips          - Create clip + save state       ║
║    GET  /api/save-states    - List save states               ║
║    POST /api/save-states    - Upload save state              ║
║    GET  /api/playlists      - List playlists                 ║
║    POST /api/playlists      - Create playlist                ║
╠══════════════════════════════════════════════════════════════╣
║  Socket.io Events (multiplayer rooms):                       ║
║    room:create, room:join, room:leave, room:ready            ║
║    room:start, room:clip-finished, room:next-clip            ║
╠══════════════════════════════════════════════════════════════╣
║  Room Cleanup: Every 5 minutes (stale rooms auto-deleted)    ║
║  Note: ROMs are NOT synced. Manage ROMs locally.             ║
╚══════════════════════════════════════════════════════════════╝
  `);
});
