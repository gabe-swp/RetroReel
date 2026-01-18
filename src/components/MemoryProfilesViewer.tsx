/**
 * MemoryProfilesViewer - Displays all memory profiles and their events
 *
 * Shows:
 * - List of all game memory profiles
 * - Memory addresses for each game
 * - Game events grouped by category
 */

import { Component, createSignal, onMount, For, Show, createMemo } from 'solid-js';
import { SYSTEM_NAMES, EVENT_CATEGORY_INFO } from '@/types';
import type { EventCategory, GameMemoryProfile, GameEvent } from '@/types';
import { getMemoryProfiles, type FullMemoryProfile, getConfiguredServerUrl } from '@/services';

interface MemoryProfilesViewerProps {
  onClose: () => void;
}

const MemoryProfilesViewer: Component<MemoryProfilesViewerProps> = (props) => {
  const [profiles, setProfiles] = createSignal<GameMemoryProfile[]>([]);
  const [selectedProfile, setSelectedProfile] = createSignal<FullMemoryProfile | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [activeTab, setActiveTab] = createSignal<'events' | 'addresses'>('events');

  onMount(async () => {
    try {
      console.log('[MemoryProfilesViewer] Loading memory profiles...');
      const result = await getMemoryProfiles();
      console.log('[MemoryProfilesViewer] Result:', result);

      if (result.error) {
        setError(result.error);
        return;
      }

      setProfiles(result.profiles);
      console.log('[MemoryProfilesViewer] Profiles loaded:', result.profiles.length);

      // Auto-select first profile
      if (result.profiles.length > 0) {
        await loadProfileDetails(result.profiles[0].id);
      }
    } catch (err) {
      console.error('[MemoryProfilesViewer] Failed to load profiles:', err);
      setError('Failed to load memory profiles');
    } finally {
      setLoading(false);
    }
  });

  async function loadProfileDetails(profileId: string) {
    try {
      const { getMemoryProfileById } = await import('@/services');
      const profile = await getMemoryProfileById(profileId);
      setSelectedProfile(profile);
    } catch (err) {
      console.error('Failed to load profile details:', err);
    }
  }

  // Group events by category
  const eventsByCategory = createMemo((): Partial<Record<EventCategory, GameEvent[]>> => {
    const profile = selectedProfile();
    if (!profile) return {};

    const grouped: Partial<Record<EventCategory, GameEvent[]>> = {};
    for (const event of profile.events) {
      const category = event.category as EventCategory;
      if (!grouped[category]) {
        grouped[category] = [];
      }
      grouped[category]!.push(event);
    }
    return grouped;
  });

  const categoryOrder: EventCategory[] = [
    'death',
    'damage',
    'powerup',
    'collection',
    'progress',
    'action',
    'enemy',
    'timer',
    'position',
    'custom',
  ];

  return (
    <div class="fixed inset-0 bg-gt-dark flex flex-col z-50">
      {/* Header */}
      <div class="flex items-center justify-between p-4 border-b border-white/10 bg-gt-surface">
        <div class="flex items-center gap-4">
          <button
            class="p-2 rounded-lg hover:bg-white/10 transition-colors"
            onClick={props.onClose}
          >
            <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
            </svg>
          </button>
          <div>
            <h1 class="text-xl font-bold">Memory Profiles</h1>
            <p class="text-sm text-white/50">
              {profiles().length} game{profiles().length !== 1 ? 's' : ''} with memory profiles
            </p>
          </div>
        </div>
        <button
          class="p-2 rounded-lg hover:bg-white/10 transition-colors"
          onClick={props.onClose}
        >
          <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>

      {/* Error */}
      <Show when={error()}>
        <div class="mx-4 mt-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 text-sm">
          {error()}
        </div>
      </Show>

      {/* Loading */}
      <Show when={loading()}>
        <div class="flex-1 flex items-center justify-center">
          <div class="spinner" />
        </div>
      </Show>

      {/* Content */}
      <Show when={!loading()}>
        <div class="flex-1 flex overflow-hidden">
          {/* Sidebar - Profile List */}
          <div class="w-64 border-r border-white/10 overflow-auto bg-gt-surface/50">
            <div class="p-3 border-b border-white/10 text-xs text-white/50 uppercase tracking-wider">
              Games
            </div>
            <div class="p-2">
              <For each={profiles()}>
                {(profile) => (
                  <button
                    class={`w-full p-3 rounded-lg text-left transition-colors mb-1 ${
                      selectedProfile()?.profile.id === profile.id
                        ? 'bg-gt-primary/20 border border-gt-primary/30'
                        : 'hover:bg-white/5'
                    }`}
                    onClick={() => loadProfileDetails(profile.id)}
                  >
                    <div class="flex items-center gap-2 mb-1">
                      <span class={`system-badge ${profile.system} text-[10px] px-1.5 py-0.5`}>
                        {SYSTEM_NAMES[profile.system]}
                      </span>
                      <Show when={profile.verified}>
                        <span class="text-green-400 text-xs" title="Verified">✓</span>
                      </Show>
                    </div>
                    <div class="font-medium text-sm truncate">{profile.gameName}</div>
                    <Show when={profile.region}>
                      <div class="text-xs text-white/40 mt-1">{profile.region}</div>
                    </Show>
                  </button>
                )}
              </For>

              <Show when={profiles().length === 0 && !loading()}>
                <div class="text-center py-8 text-white/40 text-sm">
                  <Show
                    when={getConfiguredServerUrl()}
                    fallback={
                      <>
                        <p>Server not configured</p>
                        <p class="text-xs mt-1">Use Server Sync to connect to a server first</p>
                      </>
                    }
                  >
                    <p>No memory profiles found</p>
                    <p class="text-xs mt-1">Server: {getConfiguredServerUrl()}</p>
                    <p class="text-xs mt-1">Memory profiles need to be seeded on the server</p>
                  </Show>
                </div>
              </Show>
            </div>
          </div>

          {/* Main Content - Profile Details */}
          <div class="flex-1 overflow-auto">
            <Show when={selectedProfile()}>
              {(profile) => (
                <>
                  {/* Profile Header */}
                  <div class="p-4 border-b border-white/10 bg-gt-surface/30">
                    <div class="flex items-center gap-3 mb-2">
                      <span class={`system-badge ${profile().profile.system}`}>
                        {SYSTEM_NAMES[profile().profile.system]}
                      </span>
                      <h2 class="text-lg font-bold">{profile().profile.gameName}</h2>
                      <Show when={profile().profile.verified}>
                        <span class="text-xs bg-green-500/20 text-green-400 px-2 py-0.5 rounded">
                          Verified
                        </span>
                      </Show>
                    </div>
                    <div class="flex gap-4 text-sm text-white/50">
                      <span>Base Offset: 0x{profile().profile.baseOffset.toString(16).toUpperCase()}</span>
                      <Show when={profile().profile.region}>
                        <span>Region: {profile().profile.region}</span>
                      </Show>
                    </div>
                  </div>

                  {/* Tabs */}
                  <div class="flex border-b border-white/10">
                    <button
                      class={`px-4 py-3 text-sm font-medium transition-colors ${
                        activeTab() === 'events'
                          ? 'text-gt-primary border-b-2 border-gt-primary'
                          : 'text-white/50 hover:text-white/70'
                      }`}
                      onClick={() => setActiveTab('events')}
                    >
                      Events ({profile().events.length})
                    </button>
                    <button
                      class={`px-4 py-3 text-sm font-medium transition-colors ${
                        activeTab() === 'addresses'
                          ? 'text-gt-primary border-b-2 border-gt-primary'
                          : 'text-white/50 hover:text-white/70'
                      }`}
                      onClick={() => setActiveTab('addresses')}
                    >
                      Addresses ({profile().addresses.length})
                    </button>
                  </div>

                  {/* Events Tab */}
                  <Show when={activeTab() === 'events'}>
                    <div class="p-4">
                      <For each={categoryOrder}>
                        {(category) => {
                          const events = eventsByCategory()[category];
                          if (!events?.length) return null;

                          const categoryInfo = EVENT_CATEGORY_INFO[category];
                          return (
                            <div class="mb-6">
                              <h3 class="text-sm font-medium text-white/70 mb-3 flex items-center gap-2">
                                <span class="text-lg">{categoryInfo.icon}</span>
                                {categoryInfo.label.toUpperCase()}
                                <span class="text-white/30">({events.length})</span>
                              </h3>
                              <div class="overflow-x-auto">
                                <table class="w-full text-sm">
                                  <thead>
                                    <tr class="text-left text-white/40 border-b border-white/10">
                                      <th class="py-2 px-3 font-medium">Icon</th>
                                      <th class="py-2 px-3 font-medium">Name</th>
                                      <th class="py-2 px-3 font-medium">Description</th>
                                      <th class="py-2 px-3 font-medium">Condition</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    <For each={events}>
                                      {(event) => (
                                        <tr class="border-b border-white/5 hover:bg-white/5">
                                          <td class="py-2 px-3 text-xl">{event.icon}</td>
                                          <td class="py-2 px-3 font-medium">{event.name}</td>
                                          <td class="py-2 px-3 text-white/60">{event.description}</td>
                                          <td class="py-2 px-3">
                                            <code class="text-xs bg-white/10 px-2 py-1 rounded">
                                              {typeof event.condition === 'string'
                                                ? JSON.parse(event.condition).type
                                                : event.condition.type}
                                              ({typeof event.condition === 'string'
                                                ? JSON.parse(event.condition).addressName
                                                : event.condition.addressName})
                                            </code>
                                          </td>
                                        </tr>
                                      )}
                                    </For>
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </Show>

                  {/* Addresses Tab */}
                  <Show when={activeTab() === 'addresses'}>
                    <div class="p-4">
                      <div class="overflow-x-auto">
                        <table class="w-full text-sm">
                          <thead>
                            <tr class="text-left text-white/40 border-b border-white/10">
                              <th class="py-2 px-3 font-medium">Address</th>
                              <th class="py-2 px-3 font-medium">Name</th>
                              <th class="py-2 px-3 font-medium">Label</th>
                              <th class="py-2 px-3 font-medium">Size</th>
                              <th class="py-2 px-3 font-medium">Format</th>
                              <th class="py-2 px-3 font-medium">Description</th>
                            </tr>
                          </thead>
                          <tbody>
                            <For each={profile().addresses}>
                              {(addr) => (
                                <tr class="border-b border-white/5 hover:bg-white/5">
                                  <td class="py-2 px-3 font-mono text-gt-primary">
                                    0x{addr.address.toString(16).toUpperCase().padStart(4, '0')}
                                  </td>
                                  <td class="py-2 px-3 font-mono text-white/70">{addr.name}</td>
                                  <td class="py-2 px-3 font-medium">{addr.label}</td>
                                  <td class="py-2 px-3 text-white/60">{addr.size}</td>
                                  <td class="py-2 px-3 text-white/60">{addr.format}</td>
                                  <td class="py-2 px-3 text-white/50">{addr.description || '-'}</td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </Show>
                </>
              )}
            </Show>

            <Show when={!selectedProfile() && profiles().length > 0}>
              <div class="flex-1 flex items-center justify-center text-white/40">
                <p>Select a game to view its memory profile</p>
              </div>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
};

export default MemoryProfilesViewer;
