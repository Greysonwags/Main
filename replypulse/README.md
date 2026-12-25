# ReplyPulse

A demo of a review inbox, reply writer and lead tracker for local businesses.
The businesses, people and sample reviews are made up. Replies are not posted
anywhere.

## Run it with Claude

Needs Node 22.18 or newer.

```sh
npm install
cp .env.example .env   # then fill in CLAUDE_MODEL
ant auth login         # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm start              # http://localhost:8787
```

The terminal says "Claude is connected" when it works, or what to fix. Each
draft is a paid API call, sometimes two, because a draft that breaks a voice
rule is rewritten once.

## Run it without Claude

`npm run build` makes `dist/index.html`. It opens by double-click, needs no
internet, and writes replies from templates. **Demo > Write drafts with Claude**
switches between the two when Claude is connected.

## Work on it

```sh
npm run server   # the API, in one terminal
npm run dev      # the app, in another: http://localhost:5173
npm test
```

## A five-minute demo

1. Pick the profile closest to your prospect. In **Brand voice**, change the
   business name, sign-off and phone to theirs.
2. In **Inbox**, open the top complaint and click **Draft reply**. Switch tones.
3. Click **Paste a review** and paste one of the prospect's own public reviews.
   Draft the reply in front of them.
4. Type "we'll give you a refund" into the reply. The voice check catches it.
5. Click **Approve & Post** and watch the numbers at the top change.
6. Turn on auto-pilot in **Brand voice**, then use **Demo > Receive a five-star
   review**. It answers itself.
7. Show **Leads**. The complaint you answered has already moved along.
8. **Demo > Reset** puts everything back.

## Where things are

| Path | What it does |
|---|---|
| `src/App.tsx` | Notes at the top on connecting Google, Yelp and Facebook |
| `src/lib/prompt.ts` | What Claude is told. Edit this to change how it writes |
| `src/services/replies.ts` | Picks Claude or templates, and asks for one rewrite if a rule is broken |
| `src/services/reviews.ts` | Posting a reply. Simulated for now |
| `server/` | Small local server that holds the API key and calls Claude |
| `src/lib/replyEngine.ts` | Reply templates for offline use |
| `src/lib/rules.ts` | Reads voice rules and checks replies against them |
| `src/lib/metrics.ts` | KPI math |
| `src/data/` | The three businesses and their reviews |
| `src/state/` | App state, saving, auto-pilot |

## Know before you sell it

- **Read what Claude writes before it posts.** The voice check catches missing
  phone numbers, refund talk and similar. It can't tell whether a reply is true.
  Watch a good number of drafts before you trust auto-pilot with real customers.
- **The server is for your own computer.** It has no sign-in, so it only answers
  requests from the machine it runs on. Add accounts and spending limits before
  you host it for customers.
- **Tell prospects that review text goes to Anthropic** when Claude writes the
  reply.
- **Revenue saved is an estimate** built on three assumptions in Brand voice.
  Put in the prospect's own numbers and call it an estimate.
- **Google, Yelp and Facebook each limit access.** Google needs approval, Yelp
  replies need a partner agreement, and Meta has marked Page recommendations as
  deprecated. Details are in `src/App.tsx`.
- **Dental and medical replies carry legal risk.** HHS has settled with dental
  practices over review replies that revealed patient information. The
  privacy-safe rule lowers that risk. It is not legal advice or a guarantee.
