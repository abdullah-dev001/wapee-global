/**
 * Stand-in for @supabase/realtime-js in the web build (see metro.config.js). supabase-js
 * creates the client and hands it the auth token; nothing may open a channel.
 */
export class RealtimeClient {
  setAuth() {
    return Promise.resolve();
  }

  channel() {
    throw new Error('Realtime is not used in this app.');
  }

  getChannels() {
    return [];
  }

  removeChannel() {
    return Promise.resolve('ok');
  }

  removeAllChannels() {
    return Promise.resolve([]);
  }
}
