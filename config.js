/*
 * The Groovy Gufo: public settings, loaded before app.js.
 *
 * channel: which of Sam's three apps this copy is. Always 'stable' here: Gufo, https://09bensam.github.io/gufo/.
 *   The publish step sets 'lab' for Gufo Lab, https://09bensam.github.io/gufo-lab/, which gets every change first
 *   (scripts/publish-pages.sh: "lab" is the default; "stable" only when Sam says promote), and 'beta' for Gufo Beta,
 *   https://09bensam.github.io/gufo-beta/ (GG-26: testers' own free Alpaca paper accounts; it uses gufoApiBase like
 *   Gufo, with its own setup steps, and keeps its own storage keys and caches). Gufo Lab ignores
 *   gufoApiBase and alpacaClientId: its account link is a demo, its Performance numbers are labelled samples, and it
 *   calls no server, with ONE exception: its demo trade chart (chart.js, GG-23) asks gufoApiBase's
 *   /api/demo/trade-chart, with the invite code. Both apps share one origin, so Lab keeps its own storage keys and
 *   caches. Never commit 'lab' or 'beta'. Gufo (stable) and Gufo Beta also ask gufoApiBase for trade charts
 *   (/api/charts/list and /api/charts/trade, GG-23); the server answers those for Sam's own invite code only.
 * alpacaClientId: the Alpaca Connect (OAuth) app's client_id. It is a PUBLIC identifier (it travels in
 *   the address bar to Alpaca's sign-in page), not a secret. Empty = the "Connect your paper account"
 *   button stays switched off and the Connect step works exactly as before.
 *   The client_secret NEVER goes here or anywhere in app/: this is a public static site.
 * redirectUri: must match, character for character, a redirect URI whitelisted on the Alpaca app.
 * alpacaScope: what the Gufo asks Alpaca for (space-separated). Alpaca always gets env=paper (set in app.js).
 * gufoApiBase: the Gufo's own small link server (api-server/, Vercel project groovy-gufo-api), e.g.
 *   'https://groovy-gufo-api.vercel.app'. Empty = the SnapTrade link is switched off and the Connect step works
 *   exactly as before. When set, it wins over alpacaClientId: "Link your Alpaca paper account" goes through
 *   SnapTrade, READ-ONLY (the Gufo can see the account, never trade it). Only an https:// address counts
 *   (or http://127.0.0.1 for local tests; never commit that).
 * startingBalances: what a linked paper account started with, keyed by the last 4 characters of its number (as the
 *   app shows it, e.g. ••AB12). When the account on show matches, Performance adds "Since <label> started (<date>):
 *   equity − start" and a start line on the value chart; with no entry, neither is shown (nothing is assumed).
 *   balance: dollars; since: 'YYYY-MM-DD'; label: a short name. Example:
 *     startingBalances: { 'AB12': { balance: 30000, since: '2026-12-04', label: 'Run 2' } }
 *   Gufo uses startingBalances; Gufo Beta uses betaStartingBalances instead (the same shape; empty for now, so Beta
 *   shows no "Since ... started" until a tester's start is known). Gufo Lab uses its own sample start (app.js).
 * betaKeyIntakeUrl: Gufo Beta only (GG-26). The address of bot-builder's own secure page where a tester hands her
 *   Alpaca PAPER API keys to the trading engine. The Gufo only LINKS to it: keys never pass through, get typed into or
 *   get stored by the Gufo. Empty (today: the page doesn't exist yet) = setup step 4 says "Coming soon" with its
 *   button switched off. Only an https:// address counts.
 * betaHandoff: Gufo Beta only (Build 32; Sam, DECISIONS 2026-12-14 17:24: one code per tester). true = once step 3 has
 *   linked her account, "Open the engine's key page" first asks gufoApiBase's /api/push/handoff for a short-lived token
 *   signed by the Gufo's server (her account's last 4 and who she is; never a key or her code) and opens
 *   betaKeyIntakeUrl#handoff=<token>, so the key page knows her without a second code. The token is never saved. If
 *   the server can't give one, the page opens bare and asks for its own code, as before. false = always the bare page
 *   (Build 31's step 4, with "Enter the invite code Sam gave you"). false for now: bot-builder's key page doesn't read
 *   #handoff= yet; set true once it does.
 *
 * vapidPublicKey: the PUBLIC half of the Gufo's Web Push (VAPID) key pair, base64url (87 characters), as printed by
 *   scripts/gen-push-secrets.js. Not a secret (every browser that subscribes sees it). Empty = the "Trade alerts" card
 *   stays hidden in Gufo (stable). Gufo Lab ignores it: its alert is a local demo.
 *
 * Changing this file? Bump VERSION in sw.js too, or installed phones keep the old copy.
 */
window.GUFO_CONFIG = {
  channel: 'lab',
  gufoApiBase: 'https://groovy-gufo-api.vercel.app',
  alpacaClientId: '',
  redirectUri: 'https://09bensam.github.io/gufo/',
  alpacaScope: 'account:write trading',
  startingBalances: { 'U5L7': { balance: 25000, since: '2026-12-04', label: 'Run 2' } },
  betaStartingBalances: {},
  betaKeyIntakeUrl: 'https://bot-builder-inky.vercel.app/intake',
  betaHandoff: true,
  vapidPublicKey: 'BI92LVN4FtCrcDb_tihGJfXfUSOolElABHd1LIvtim6zoCV1rZ2SyJyDkVIWMvlyz2fnxMK_dg-RMCLt_Bhe95s'
};
