import type { Review } from '../types';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Publishes a reply on the platform the review came from. The demo only waits
 * a moment and succeeds. In production this posts to your server, which picks
 * the Google, Yelp or Facebook adapter (see the comment at the top of App.tsx).
 */
export async function publishReply(_review: Review, _text: string): Promise<void> {
  await pause(450);
}
