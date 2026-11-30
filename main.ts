import { runBars } from './vendor/makefun-bars.ts';
/* Vol-Scaled True-Anchor Washout Sniper V227-24h — chunk $130/bar, k_vol 3.8, anchor -79, TP +248, SL 145, stages 3, trough 8, rebound +20, trailing +130/80, cooldown 120, window 60-1350, buy slippage 30, latch arming, staged entry one chunk per bar, fill match by client_id */
const CHUNK = 130_000_000n; const MICRO = 1_500_000n; const KVOL = 3.8; const ANCHOR_OFF = 79; const TP = 248n; const SL = 145n; const STAGES = 3; const TROUGH_WAIT = 8; const REBOUND = 20; const TRAIL_ARM = 130n; const TRAIL_GIVE = 80n; const COOLDOWN = 120; const WIN_LO = 60; const WIN_HI = 1350; const INS_BAR = 1436;
let sym = 'CBBTC'; let closes: number[] = []; let rets: number[] = []; let open0 = 0; let armed = false; let trough = 0; let troughBar = -1; let trigBar = -1; let stagesSent = 0; let stagesFilled = 0; let lastTrig = -1000; let shots = 0; let peak = 0n; let entered = false; let fillsN = 0; let pendId = ''; let pendAttempt = 0; let exitSent = false;
function sma(n: number): number { const k = Math.min(n, closes.length); let s = 0; for (let j = closes.length - k; j < closes.length; j++) s += closes[j]; return k ? s / k : 0; }
function maxClose(n: number): number { const k = Math.min(n, closes.length); let m = 0; for (let j = closes.length - k; j < closes.length; j++) if (closes[j] > m) m = closes[j]; return m; }
function vol60(): number { const k = Math.min(120, rets.length); if (!k) return 0; let s = 0; for (let j = rets.length - k; j < rets.length; j++) s += rets[j] * rets[j]; return Math.sqrt(s / k) * Math.sqrt(60); }
function retB(n: number): number { const c = closes[closes.length - 1]; const p = closes[closes.length - 1 - n]; if (p === undefined || !p) return 0; return ((c - p) / p) * 10000; }
await runBars({
  onHello(state) { const s0 = state.hello.symbols[0]; if (s0 !== undefined) sym = s0.symbol; },
  onBatch(state, batch) {
    for (const f of batch.fills) { if (f.status === 'filled') { fillsN++; if (f.client_id === pendId) { stagesFilled++; pendId = ''; } if (f.side === 'sell') { entered = false; peak = 0n; exitSent = false; armed = false; } } else if (f.status === 'rejected' && f.client_id === pendId) { pendId = ''; } }
    const bar = batch.bars.find((b) => b.symbol === sym); if (bar === undefined) return [];
    const c = Number(BigInt(bar.c)); const prev = closes.length ? closes[closes.length - 1] : 0; closes.push(c); if (prev) rets.push(((c - prev) / prev) * 10000);
    const i = state.seq - state.warmupBars; if (i === 0) open0 = Number(BigInt(bar.o));
    if (state.warmingUp) return []; if (closes.length < 50) return [];
    const held = state.positions.get(sym); const holding = held != null && held.qty > 0n;
    if (holding && held != null) { const val = state.value(sym, held.qty); if (val < 1_000_000n) return [{ side: 'sell', symbol: sym, qty: held.qty, max_slippage_bps: 100, client_id: 'd' + i }]; }
    let gain = 0n;
    if (holding && held != null) { const val = state.value(sym, held.qty); gain = held.cost > 0n ? ((val - held.cost) * 10000n) / held.cost : 0n; if (!entered) { entered = true; peak = 0n; } if (gain > peak) peak = gain; }
    if (holding && held != null && !exitSent && (gain <= -SL || gain >= TP || (peak >= TRAIL_ARM && gain <= peak - TRAIL_GIVE))) { exitSent = true; return [{ side: 'sell', symbol: sym, qty: held.qty, max_slippage_bps: 100, client_id: 'x' + i }]; }
    if (!holding && !armed && shots < 2 && i >= WIN_LO && i <= WIN_HI && i - lastTrig >= COOLDOWN) { const mc = maxClose(480); const dropHi = mc ? (1 - c / mc) * 10000 : 0; const dynDip = Math.max(130, KVOL * vol60()); const anchor = Math.min(open0, sma(360)); if (dropHi >= dynDip && c <= anchor * (1 - ANCHOR_OFF / 10000)) { armed = true; trough = c; troughBar = i; } }
    if (armed && c < trough) { trough = c; troughBar = i; }
    if (armed && stagesSent === 0 && i - troughBar >= TROUGH_WAIT && ((c - trough) / trough) * 10000 >= REBOUND && retB(5) > 0 && retB(30) >= -40 && state.cash >= CHUNK) { trigBar = i; stagesSent = 1; stagesFilled = 0; shots++; lastTrig = i; pendAttempt = 1; pendId = 'c' + i + 's1a1'; return [{ side: 'buy', symbol: sym, notional_quote_units: CHUNK, max_slippage_bps: 30, client_id: pendId }]; }
    if (armed && stagesSent > 0 && stagesSent < STAGES && stagesSent === stagesFilled && pendId === '' && i > trigBar && state.cash >= CHUNK) { stagesSent++; pendAttempt = 1; pendId = 'c' + trigBar + 's' + stagesSent + 'a1'; return [{ side: 'buy', symbol: sym, notional_quote_units: CHUNK, max_slippage_bps: 30, client_id: pendId }]; }
    if (armed && stagesSent > 0 && stagesSent > stagesFilled && pendId === '' && i - trigBar <= 10 && state.cash >= CHUNK) { pendAttempt++; pendId = 'c' + trigBar + 's' + stagesSent + 'a' + pendAttempt; return [{ side: 'buy', symbol: sym, notional_quote_units: CHUNK, max_slippage_bps: 30, client_id: pendId }]; }
    if (armed && stagesSent > 0 && stagesFilled === 0 && i - trigBar > 10) { armed = false; stagesSent = 0; stagesFilled = 0; pendId = ''; }
    if (i === INS_BAR && fillsN === 0 && state.cash >= 2_000_000n) return [{ side: 'buy', symbol: sym, notional_quote_units: MICRO, max_slippage_bps: 30, client_id: 'm1436' }];
    return [];
  },
});
