/**
 * ReplyPulse: review inbox, reply studio and lead tracker for local businesses.
 *
 * This build is a demo. The businesses are made up, state lives in localStorage,
 * and replies are not posted anywhere. With Claude connected, a review's text is
 * sent to Claude when a reply is drafted. The rest of the app only talks
 * to src/services and src/state, so going live means changing those.
 *
 * =============================================================================
 * WHERE TO PLUG IN THE REAL APIS
 * =============================================================================
 * The platform calls need secrets, so each belongs on YOUR server. The browser
 * calls your server, your server calls the platform. Never ship a key in here.
 * Platform rules were looked up in December 2026. Re-check them before you
 * build, since access terms change.
 *
 * 1. GOOGLE BUSINESS PROFILE  ->  services/reviews.ts, publishReply()
 *    - Apply for access first. The API is not open to the public, and each
 *      business owner must also connect their own profile through OAuth.
 *    - Current API: businessprofilereviews.googleapis.com
 *      (locations.reviews.list, locations.reviews.updateReply).
 *      Older one:   mybusiness.googleapis.com/v4/accounts/{a}/locations/{l}/reviews
 *    - https://developers.google.com/my-business/content/reviews-api
 *
 * 2. YELP  ->  services/reviews.ts, publishReply()
 *    - Yelp Fusion (now part of Yelp's Places API) only returns up to three
 *      shortened review excerpts per business. It cannot fill this inbox or
 *      post replies.
 *    - Full use needs Yelp's partner-only "Respond to Reviews" API, plus OAuth
 *      from each owner. Without it, show the draft with Copy and a link to
 *      biz.yelp.com so the owner can paste it in.
 *    - https://docs.developer.yelp.com/docs/respond-to-reviews-api-v2
 *
 * 3. FACEBOOK PAGES  ->  services/reviews.ts, publishReply()
 *    - Facebook uses "recommends" or "doesn't recommend", not stars. Map those
 *      to 5 and 1.
 *    - Meta's v22.0 changelog says Page recommendations are deprecated, while
 *      other reference pages still list GET /{page-id}/ratings. Confirm it
 *      works with a real Page before you promise Facebook to a customer.
 *    - https://developers.facebook.com/docs/graph-api/changelog/version22.0
 *
 * 4. CLAUDE API (live reply drafting)  ->  already connected
 *    - services/replies.ts picks who writes: Claude through server/index.ts,
 *      Claude through the hosted page, or the offline templates.
 *    - lib/prompt.ts is the prompt. Edit it there and both routes change.
 *    - server/app.ts makes the API call. It answers this computer only. Before
 *      you host it for customers, add sign-in and a spending limit per account.
 *    - lib/rules.ts checkDraft() stays in front of posting. It checks the final
 *      text no matter who or what wrote it.
 *
 * 5. STORAGE AND AUTO-PILOT
 *    - Replace lib/storage.ts with your database and add sign-in.
 *    - Move state/useAutoPilot.ts to a server job so it runs when no one has
 *      the app open.
 * =============================================================================
 */
import { useEffect, useState } from 'react';
import { InboxView } from './components/inbox/InboxView';
import { KpiBar } from './components/KpiBar';
import { LeadBoard } from './components/leads/LeadBoard';
import { BrandVoiceView } from './components/settings/BrandVoiceView';
import { TopBar, type View } from './components/TopBar';
import { NO_FILTERS, type Filters } from './lib/filters';
import { useStore } from './state/store';
import { useAutoPilot } from './state/useAutoPilot';

const readView = (): View => {
  const hash = window.location.hash.slice(1);
  return hash === 'leads' || hash === 'brand-voice' ? hash : 'inbox';
};

export function App() {
  const { state } = useStore();
  const [view, setView] = useState<View>(readView);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useAutoPilot();

  useEffect(() => {
    const onHash = () => setView(readView());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Each business opens on its own full inbox.
  useEffect(() => {
    setFilters(NO_FILTERS);
    setSelectedId(null);
  }, [state.activeBusinessId]);

  const openInbox = (nextFilters: Partial<Filters>, reviewId: string | null = null) => {
    setFilters({ ...NO_FILTERS, ...nextFilters });
    setSelectedId(reviewId);
    window.location.hash = 'inbox';
  };

  return (
    <div className="flex min-h-full flex-col lg:h-full">
      <TopBar view={view} />
      {view !== 'brand-voice' && (
        <KpiBar onPickRating={(rating) => openInbox({ rating: `${rating}` })} onPickUnreplied={() => openInbox({ status: 'needs_reply' })} />
      )}
      <main className="flex min-h-0 flex-1 flex-col">
        {view === 'inbox' && <InboxView key={state.activeBusinessId} filters={filters} setFilters={setFilters} selectedId={selectedId} onSelect={setSelectedId} />}
        {view === 'leads' && <LeadBoard onOpenReview={(id) => openInbox({}, id)} />}
        {view === 'brand-voice' && <BrandVoiceView />}
      </main>
    </div>
  );
}
