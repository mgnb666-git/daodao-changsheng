import type { SaveNotifier } from './saveCoordinator';

export const SAVE_BROADCAST_CHANNEL = 'daodao-changsheng:p2a-save-exp' as const;

export interface SaveBroadcastEvent {
  slotId: string;
  revision?: unknown;
}

export interface BroadcastSaveNotifier extends SaveNotifier {
  readonly available: boolean;
  readonly channelName: string;
  close(): void;
}

export interface CreateBroadcastSaveNotifierOptions {
  enabled?: boolean;
  channelName?: string;
}

function isSaveBroadcastEvent(value: unknown): value is SaveBroadcastEvent {
  if (value === null || typeof value !== 'object') return false;
  const candidate = value as { slotId?: unknown };
  return typeof candidate.slotId === 'string' && candidate.slotId.length > 0;
}

/**
 * BroadcastChannel-backed SaveNotifier. It only publishes advisory notifications
 * after a successful commit (the coordinator calls publish); it never inspects
 * or mutates session state and never sets SESSION_STALE. Missing/disabled BC is
 * a no-op; there is no localStorage or polling fallback.
 */
export function createBroadcastSaveNotifier(
  options: CreateBroadcastSaveNotifierOptions = {},
): BroadcastSaveNotifier {
  const enabled = options.enabled !== false;
  const channelName = options.channelName ?? SAVE_BROADCAST_CHANNEL;
  let channel: BroadcastChannel | null = null;
  if (enabled) {
    try {
      if (typeof BroadcastChannel === 'function') {
        channel = new BroadcastChannel(channelName);
      }
    } catch {
      channel = null;
    }
  }
  const available = channel !== null;
  const listeners = new Set<(event: SaveBroadcastEvent) => void>();

  const onMessage = (messageEvent: MessageEvent): void => {
    if (!isSaveBroadcastEvent(messageEvent.data)) return;
    const event: SaveBroadcastEvent = {
      slotId: messageEvent.data.slotId,
      ...(messageEvent.data.revision !== undefined
        ? { revision: messageEvent.data.revision }
        : {}),
    };
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch {
        // A notification subscriber must never break the BC message pump.
      }
    }
  };
  if (channel) channel.addEventListener('message', onMessage);

  return {
    available,
    channelName,
    publish(event: SaveBroadcastEvent): void {
      if (!channel) return;
      if (!isSaveBroadcastEvent(event)) return;
      try {
        channel.postMessage({
          slotId: event.slotId,
          ...(event.revision !== undefined ? { revision: event.revision } : {}),
        });
      } catch {
        // Advisory notification failure must not affect the committed save.
      }
    },
    subscribe(listener: (event: { slotId: string }) => void): () => void {
      if (!channel) return () => undefined;
      const wrapped = (event: SaveBroadcastEvent): void => listener(event);
      listeners.add(wrapped);
      return () => {
        listeners.delete(wrapped);
      };
    },
    close(): void {
      listeners.clear();
      if (channel) {
        channel.removeEventListener('message', onMessage);
        try {
          channel.close();
        } catch {
          // Best-effort cleanup; a closed channel has no remaining resource.
        }
        channel = null;
      }
    },
  };
}
