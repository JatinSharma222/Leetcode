import type { RedisClientType } from "redis";
import { redisClient } from "./redis";

/**
 * One shared Redis subscriber connection for the whole process, fanning
 * messages out to in-memory listeners keyed by channel.
 *
 * Request handlers must never unsubscribe/disconnect a Redis client from inside
 * its own message callback: with node-redis 6 on Bun that spins the event loop
 * forever. Listeners here only touch an in-memory map, so it is safe to remove
 * them from within a callback.
 */
const PATTERNS = ["submission_events:*", "run_results:*"];

type Listener = (message: string) => void;
const listeners = new Map<string, Set<Listener>>();
let ready: Promise<void> | null = null;

function ensureSubscriber(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const subscriber = redisClient.duplicate() as RedisClientType;
      subscriber.on("error", (err) => console.error("PubSub Redis Client Error:", err));
      await subscriber.connect();
      await subscriber.pSubscribe(PATTERNS, (message, channel) => {
        const set = listeners.get(channel);
        if (!set) return;
        for (const listener of [...set]) {
          try {
            listener(message);
          } catch (err) {
            console.error(`PubSub listener for ${channel} threw:`, err);
          }
        }
      });
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

/**
 * Registers a listener for a channel and resolves once the shared subscriber is
 * active, so a message published after this resolves will be delivered.
 * Returns a function that removes the listener.
 */
export async function listen(channel: string, listener: Listener): Promise<() => void> {
  await ensureSubscriber();
  let set = listeners.get(channel);
  if (!set) {
    set = new Set();
    listeners.set(channel, set);
  }
  set.add(listener);

  return () => {
    const current = listeners.get(channel);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) listeners.delete(channel);
  };
}
