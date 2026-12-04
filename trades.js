/*
 * The Groovy Gufo: the trade record. Pairs a paper account's own FILLS into round-trip trades. Pure: no DOM, no
 * network, no storage. Loaded by index.html before app.js (window.GufoTrades) and by api-server/test/trades.test.js.
 *
 * A fill is {time (ISO), symbol, side, qty (filled, > 0), price (average fill price)}, as /api/performance sends them.
 * Per symbol, in time order, a round trip runs from flat to flat:
 *   - entering: SELL_SHORT / SELL / SELL_TO_OPEN while flat opens a SHORT; BUY / BUY_TO_OPEN opens a LONG;
 *     more fills in the same direction add to it (an entry filled in several orders is one trade);
 *   - exiting: fills in the other direction close it, first in first out (an exit in several orders is one trade);
 *     a fill bigger than what is open closes the trade and opens a new one with the rest, unless its side can only
 *     close (BUY_COVER, BUY_TO_CLOSE, SELL_TO_CLOSE), then the rest is set aside as unpaired;
 *   - an exit with no entry before it (the entry is older than the order history) is counted as unpaired, not traded.
 * Realized P&L per closed share: (exit − entry) for a long, (entry − exit) for a short. P&L % is against the entry
 * cost of the shares closed. A trade still open at the end is reported as open, with any part already closed counted
 * in realized P&L. Nothing is estimated: no fees are known, so none are taken off.
 */
(function (root) {
  'use strict';

  var EPS = 1e-9;
  var CLOSE_ONLY = ['BUY_COVER', 'BUY_TO_COVER', 'BUY_TO_CLOSE', 'SELL_TO_CLOSE'];
  var MARKET_TZ = 'America/New_York';

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function cents(n) { return Math.round(n * 100) / 100; }
  function price4(n) { return Math.round(n * 10000) / 10000; }

  function direction(side) {
    if (/^BUY/.test(side)) return 1;
    if (/^SELL/.test(side)) return -1;
    return 0;
  }

  // "2026-12-04" for the US market's calendar day of a time (the strategy trades New York hours).
  var dayFormat = null;
  function marketDay(time) {
    var d = new Date(typeof time === 'number' ? time : Date.parse(time));
    if (isNaN(d.getTime())) return '';
    try {
      if (!dayFormat) dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: MARKET_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
      var parts = {};
      dayFormat.formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });
      return parts.year + '-' + parts.month + '-' + parts.day;
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function cleanFills(fills) {
    var out = [];
    (Array.isArray(fills) ? fills : []).forEach(function (f, i) {
      if (!f || typeof f !== 'object') return;
      var t = Date.parse(f.time);
      var qty = num(f.qty);
      var price = num(f.price);
      var side = typeof f.side === 'string' ? f.side.toUpperCase() : '';
      var symbol = typeof f.symbol === 'string' ? f.symbol : '';
      if (!isFinite(t) || !symbol || qty === null || qty <= 0 || price === null || price <= 0 || !direction(side)) return;
      out.push({ t: t, time: new Date(t).toISOString(), symbol: symbol, side: side, qty: qty, price: price, i: i });
    });
    out.sort(function (a, b) { return a.t - b.t || a.i - b.i; });
    return out;
  }

  function openTrade(f, dir, qty) {
    return {
      symbol: f.symbol, dir: dir, openedAt: f.time, closedAt: null,
      lots: [{ qty: qty, price: f.price }], openQty: qty,
      entryQty: qty, entryValue: qty * f.price, exitQty: 0, exitValue: 0,
      realized: 0, closedCost: 0, events: [], fills: 1
    };
  }

  // Close qty of trade at the fill's price, first in first out.
  function closeLots(trade, f, qty) {
    var left = qty;
    var pnl = 0;
    var cost = 0;
    while (left > EPS && trade.lots.length) {
      var lot = trade.lots[0];
      var m = Math.min(lot.qty, left);
      pnl += (f.price - lot.price) * m * trade.dir;
      cost += lot.price * m;
      lot.qty -= m;
      left -= m;
      if (lot.qty <= EPS) trade.lots.shift();
    }
    trade.openQty -= qty - left;
    if (trade.openQty < EPS) trade.openQty = 0;
    trade.realized += pnl;
    trade.closedCost += cost;
    trade.exitQty += qty - left;
    trade.exitValue += (qty - left) * f.price;
    trade.closedAt = f.time;
    trade.fills++;
    trade.events.push({ time: f.time, pnl: pnl });
    return qty - left;
  }

  function view(trade, open) {
    var entryPrice = trade.entryQty ? trade.entryValue / trade.entryQty : null;
    var exitPrice = trade.exitQty ? trade.exitValue / trade.exitQty : null;
    return {
      symbol: trade.symbol,
      side: trade.dir < 0 ? 'short' : 'long',
      open: open,
      openedAt: trade.openedAt,
      closedAt: open ? null : trade.closedAt,
      qty: price4(trade.entryQty),
      openQty: price4(trade.openQty),
      entryPrice: entryPrice === null ? null : price4(entryPrice),
      exitPrice: exitPrice === null ? null : price4(exitPrice),
      realizedPnl: cents(trade.realized),
      realizedPnlPct: trade.closedCost > EPS ? Math.round((trade.realized / trade.closedCost) * 10000) / 100 : null,
      fills: trade.fills,
      events: trade.events.map(function (e) { return { time: e.time, pnl: cents(e.pnl) }; })
    };
  }

  /**
   * @returns {{trades: Array, open: Array, unpaired: number, totals: {trades, wins, losses, winPct, realizedPnl}}}
   *   trades: closed round trips, newest first; open: trades still open, newest first.
   */
  function pair(fills) {
    var current = {};
    var closed = [];
    var unpaired = 0;
    cleanFills(fills).forEach(function (f) {
      var dir = direction(f.side);
      var qty = f.qty;
      var trade = current[f.symbol];
      if (trade && dir === trade.dir) {
        trade.lots.push({ qty: qty, price: f.price });
        trade.openQty += qty;
        trade.entryQty += qty;
        trade.entryValue += qty * f.price;
        trade.fills++;
        return;
      }
      if (trade) {
        qty -= closeLots(trade, f, Math.min(qty, trade.openQty));
        if (trade.openQty <= EPS) {
          closed.push(trade);
          delete current[f.symbol];
        }
        if (qty <= EPS) return;
      }
      if (CLOSE_ONLY.indexOf(f.side) !== -1) { unpaired++; return; } // an exit without its entry
      current[f.symbol] = openTrade(f, dir, qty);
    });

    var byNewest = function (a, b) { return Date.parse(b.closedAt || b.openedAt) - Date.parse(a.closedAt || a.openedAt); };
    var trades = closed.map(function (t) { return view(t, false); }).sort(byNewest);
    var open = Object.keys(current).map(function (k) { return view(current[k], true); }).sort(byNewest);
    var wins = trades.filter(function (t) { return t.realizedPnl > 0.004; }).length;
    var losses = trades.filter(function (t) { return t.realizedPnl < -0.004; }).length;
    var realized = closed.reduce(function (s, t) { return s + t.realized; }, 0) +
      Object.keys(current).reduce(function (s, k) { return s + current[k].realized; }, 0);
    return {
      trades: trades,
      open: open,
      unpaired: unpaired,
      totals: {
        trades: trades.length,
        wins: wins,
        losses: losses,
        winPct: trades.length ? Math.round((wins / trades.length) * 1000) / 10 : null,
        realizedPnl: cents(realized)
      }
    };
  }

  /**
   * Day P&L, or null when it can't be known honestly.
   *   1. From the trades: today's realized P&L (market day, New York) plus today's open P&L. Only when everything that
   *      bears on today started today: every trade closed today was opened today, every open trade was opened today,
   *      and every open position is one of those open trades (so its whole open P&L is today's).
   *   2. Otherwise, from SnapTrade's estimated value history (beta add-on): the last point minus the one before.
   *   3. Otherwise null: not shown.
   * @param {{record, positions: Array|null, unrealizedPnl: number|null, history: {points}|null, now: number}} input
   */
  function dayPnl(input) {
    var record = input.record;
    var today = marketDay(input.now);
    var positions = Array.isArray(input.positions) ? input.positions : null;
    if (record && positions && today) {
      var clean = true;
      var realized = 0;
      record.trades.concat(record.open).forEach(function (t) {
        t.events.forEach(function (e) {
          if (marketDay(e.time) !== today) return;
          realized += e.pnl;
          if (marketDay(t.openedAt) !== today) clean = false;
        });
      });
      var openToday = record.open.filter(function (t) { return marketDay(t.openedAt) === today; });
      if (openToday.length !== record.open.length) clean = false;
      var openSymbols = openToday.map(function (t) { return t.symbol; });
      positions.forEach(function (p) { if (!p || openSymbols.indexOf(p.symbol) === -1) clean = false; });
      var unrealized = positions.length ? num(input.unrealizedPnl) : 0;
      if (unrealized === null) clean = false;
      if (clean) return { value: cents(realized + unrealized), source: 'trades', day: today };
    }
    var points = input.history && Array.isArray(input.history.points) ? input.history.points.filter(function (p) {
      return p && typeof p.date === 'string' && num(p.value) !== null;
    }) : [];
    if (points.length >= 2) {
      var last = points[points.length - 1];
      var prev = points[points.length - 2];
      return { value: cents(last.value - prev.value), source: 'history', from: prev.date, to: last.date };
    }
    return null;
  }

  /**
   * A round trip's key: "SYMBOL@<entry time in ms>" (its first fill). Trade alerts (api-server push.js) send the key
   * of the FILL that triggered them, "SYMBOL@<fill time in ms>", which findTrade resolves to its round trip.
   */
  function tradeKey(trade) {
    return trade.symbol + '@' + Date.parse(trade.openedAt);
  }

  var KEY_SLACK_MS = 120000; // a fill time from another source (e.g. a bot signal) may differ by a little

  /**
   * The round trip a key points at: the trade of that symbol whose span (entry to exit; open trades: to now) holds the
   * key's time, within KEY_SLACK_MS; the closest one wins. null when none does (e.g. not synced yet).
   */
  function findTrade(record, key) {
    if (!record || typeof key !== 'string') return null;
    var at = key.lastIndexOf('@');
    var symbol = at > 0 ? key.slice(0, at) : '';
    var t = Number(key.slice(at + 1));
    if (!symbol || !isFinite(t)) return null;
    var best = null;
    var bestGap = Infinity;
    record.open.concat(record.trades).forEach(function (tr) {
      if (tr.symbol !== symbol) return;
      var from = Date.parse(tr.openedAt);
      var to = tr.open ? Infinity : Date.parse(tr.closedAt);
      var gap = t < from ? from - t : t > to ? t - to : 0;
      if (gap <= KEY_SLACK_MS && gap < bestGap) { best = tr; bestGap = gap; }
    });
    return best;
  }

  var api = { pair: pair, dayPnl: dayPnl, marketDay: marketDay, tradeKey: tradeKey, findTrade: findTrade };
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.GufoTrades = api;
})(typeof self !== 'undefined' ? self : this);
