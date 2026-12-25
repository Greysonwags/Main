# ReplyPulse

A demo of a review inbox, reply writer and lead tracker for local businesses.
All businesses, people and reviews in it are made up. Nothing is sent anywhere.

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # one file: dist/index.html
npm test
```

`dist/index.html` works by double-click, with no internet.

## A five-minute demo

1. Pick the profile closest to your prospect. In **Brand voice**, change the
   business name, sign-off and phone to theirs.
2. In **Inbox**, open the top complaint and click **Draft reply**. Switch tones.
3. Type "we'll give you a refund" into the reply. The voice check catches it.
4. Click **Approve & Post** and watch the numbers at the top change.
5. Turn on auto-pilot in **Brand voice**, then use **Demo > Receive a five-star
   review**. It answers itself.
6. Show **Leads**. The complaint you answered has already moved along.
7. **Demo > Reset** puts everything back.

## Where things are

| Path | What it does |
|---|---|
| `src/App.tsx` | Notes at the top on connecting Google, Yelp, Facebook and Claude |
| `src/services/` | The two functions to replace when going live |
| `src/lib/replyEngine.ts` | Demo reply templates |
| `src/lib/rules.ts` | Reads voice rules and checks replies against them |
| `src/lib/metrics.ts` | KPI math |
| `src/data/` | The three businesses and their reviews |
| `src/state/` | App state, saving, auto-pilot |

## Know before you sell it

- **Drafts come from templates, not AI.** They use details written by hand for
  each sample review, so they can't answer a prospect's real reviews yet.
- **Revenue saved is an estimate** built on three assumptions in Brand voice.
  Put in the prospect's own numbers and call it an estimate.
- **Google, Yelp and Facebook each limit access.** Google needs approval, Yelp
  replies need a partner agreement, and Meta has marked Page recommendations as
  deprecated. Details are in `src/App.tsx`.
- **Dental and medical replies carry legal risk.** HHS has settled with dental
  practices over review replies that revealed patient information. The
  privacy-safe rule lowers that risk. It is not legal advice or a guarantee.
