/*
 * The Groovy Gufo: public settings, loaded before app.js.
 *
 * channel: which of Sam's two apps this copy is. Always 'stable' here: Gufo, https://09bensam.github.io/gufo/.
 *   The publish step sets 'lab' for Gufo Lab, https://09bensam.github.io/gufo-lab/, which gets every change first
 *   (scripts/publish-pages.sh: "lab" is the default; "stable" only when Sam says promote). Gufo Lab ignores
 *   gufoApiBase and alpacaClientId: its account link is a demo, its Performance numbers are labelled samples, and it
 *   calls no server, with ONE exception: its demo trade chart (chart.js, GG-23) asks gufoApiBase's
 *   /api/demo/trade-chart, with the invite code. Both apps share one origin, so Lab keeps its own storage keys and
 *   caches. Never commit 'lab'.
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
  vapidPublicKey: 'BI92LVN4FtCrcDb_tihGJfXfUSOolElABHd1LIvtim6zoCV1rZ2SyJyDkVIWMvlyz2fnxMK_dg-RMCLt_Bhe95s'
};
