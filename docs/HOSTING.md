# Putting the Spacer server on the internet

The dashboard, the problem form, the answers page and the car API all need the Node server. Vercel can only serve the static pages (the landing page and the Lab). So: **run the server on a host that keeps a Node process running, and keep Vercel for the static copy.**

Nothing here has been deployed. These files are ready to use; deploying needs an account and a card, which is your call.

## What is in the repo
- `Dockerfile`: runs the server (Node 22, `HOSTED=1`, data in `/data`).
- `render.yaml`: a Render blueprint (one service plus a 1 GB disk). Render is one option; the same Dockerfile works on Railway, Fly.io or a plain VPS. I have not compared their prices or limits for your case.
- `docs/HOSTING.md`: this page.

## Settings (environment variables)
| Name | What it does |
|---|---|
| `API_KEYS` | One key per car or person, like `r1:abc123,r2:def456,phone:xyz789`. Take one out of the list and only that one stops working. `API_KEY` (a single shared key) still works too. Set at least one when the server is public. |
| `HOSTED=1` | Set by the Dockerfile. Tells the server it is behind a proxy: it no longer treats any request as "this computer", and it limits each real client separately. |
| `DB_PATH`, `PROBLEMS_FILE` | Where the map history and form answers are stored. Put both on a disk that survives restarts (`/data` in the Dockerfile). |
| `LIMIT_READINGS`, `LIMIT_OBSERVATIONS` | Requests per minute per client (300 and 60 by default). |
| `SPACER_AI_MODEL` | Leave unset on a host. The local-model feature talks to a model on the same computer, which a host will not have. |

## Steps (Render example)
1. Push the repo when you are ready to (nothing is pushed yet).
2. Render: New, Blueprint, pick the repo. It reads `render.yaml`.
3. In the service's Environment tab, set `API_KEYS`.
4. Open the service URL. `/api/config` should answer, and `/` is the site.
5. On each car: `SPACER_SERVER=https://<your-service>.onrender.com SPACER_API_KEY=<that car's key> CAR_ID=R1 SPACER_BENCH=0`.

## Things to know
- The cars talk plain HTTP POST, so a normal `https://` host works. A car needs internet, not just the room's Wi-Fi.
- Cars stop after 5 seconds without the server (built in), so a slow connection means a stopped car, not a runaway one. Test on the bench first.
- The answers page and `GET /api/problems` need a key on a hosted server. The dashboard page itself is public unless you add a login in front.
- The local-model command box does not work on a host; the typed phrases still do.
- For a demo with no hosting at all: run `npm start` on one laptop and put the cars and the laptop on the same phone hotspot.
