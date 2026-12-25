"""Replays past prices through the same strategy and risk code the bot uses.

Signals use a day's close; orders go in for the next day. When a day's range
touches both the stop and the target, the stop is assumed to come first. Market
exits and stops lose an extra 0.1% to slippage. Interest on idle cash, taxes
and borrowing are ignored.
"""

import statistics
from dataclasses import dataclass

from .risk import RiskConfig, risk_scale, size_orders, trailed_stop
from .strategy import MARKET, StrategyConfig, find_ideas, market_ok, trend_broken

SLIPPAGE = 0.001


@dataclass
class Trade:
    symbol: str
    opened: str
    entry: float
    shares: int
    first_stop: float
    stop: float
    target: float
    highest_close: float
    days: int = 0
    leaving: bool = False
    closed: str = ""
    exit: float = 0.0
    why: str = ""

    @property
    def pnl(self):
        return self.shares * (self.exit - self.entry)

    @property
    def r(self):
        return (self.exit - self.entry) / (self.entry - self.first_stop)


@dataclass
class Result:
    start_cash: float
    curve: list  # account value at each close
    trades: list  # finished trades
    invested: float  # average share of the account in stocks
    halted_days: int

    @property
    def total_return(self):
        return self.curve[-1] / self.start_cash - 1

    @property
    def max_drawdown(self):
        peak, worst = self.start_cash, 0.0
        for value in self.curve:
            peak = max(peak, value)
            worst = max(worst, 1 - value / peak)
        return worst


def run(data: dict, start: str, end: str, strategy=None, risk=None, cash=30_000.0, skip=None) -> Result:
    """`skip(symbol)` can randomly drop candidates, to see how much luck matters."""
    strategy, risk = strategy or StrategyConfig(), risk or RiskConfig()
    spy = data[MARKET]
    days = [d for d in spy.dates if start <= d <= end]
    if not days:
        raise ValueError(f"No {MARKET} prices between {start} and {end}.")
    start_cash = realized = peak = cash
    held, waiting, finished, curve = {}, [], [], []
    invested = halted = 0

    def close(t, day, price, why):
        nonlocal cash, realized
        t.closed, t.exit, t.why = day, price, why
        cash += t.shares * price
        realized += t.pnl
        finished.append(held.pop(t.symbol))

    for day in days:
        # Morning: planned exits, then yesterday's buy orders.
        for t in list(held.values()):
            s = data[t.symbol]
            if day > s.dates[-1]:
                close(t, day, s.close[-1], "stopped trading")
            elif t.leaving and day in s.index:
                close(t, day, s.open[s.index[day]] * (1 - SLIPPAGE), "trend over")
        for order in waiting:
            idea, s = order.idea, data[order.idea.symbol]
            i = s.index.get(day)
            if i is None or s.low[i] > idea.limit:
                continue
            price = min(idea.limit, s.open[i] * (1 + SLIPPAGE))
            if price <= idea.stop:
                continue
            cash -= order.shares * price
            held[idea.symbol] = Trade(idea.symbol, day, price, order.shares, idea.stop,
                                      idea.stop, idea.target, highest_close=price)
        # During the day: stops and targets.
        for t in list(held.values()):
            s = data[t.symbol]
            i = s.index.get(day)
            if i is None:
                continue
            # On the entry day the opening price came before we owned it.
            gap = s.open[i] if t.opened != day else None
            if s.low[i] <= t.stop:
                price = t.stop if gap is None else min(gap, t.stop)
                close(t, day, price * (1 - SLIPPAGE), "stop")
            elif s.high[i] >= t.target:
                close(t, day, t.target if gap is None else max(gap, t.target), "target")
        # After the close: value the account, move stops, plan tomorrow.
        value = 0.0
        for t in held.values():
            s = data[t.symbol]
            i = s.index.get(day)
            if i is None:
                value += t.shares * t.entry
                continue
            value += t.shares * s.close[i]
            t.days += 1
            t.highest_close = max(t.highest_close, s.close[i])
            t.stop = trailed_stop(t.entry, t.first_stop, t.stop, t.highest_close, s.atr()[i], risk)
            t.leaving = t.leaving or t.days >= risk.max_days or trend_broken(s, i, strategy)
        equity = cash + value
        curve.append(equity)
        invested += value / equity
        peak = max(peak, realized)
        scale = risk_scale(equity, peak, risk)
        halted += scale == 0
        waiting = []
        if scale and market_ok(spy, spy.index[day], strategy):
            ideas, _ = find_ideas(data, day, strategy)
            if skip:
                ideas = [x for x in ideas if not skip(x.symbol)]
            slots = min(risk.max_new_per_day, risk.max_positions - len(held))
            waiting = size_orders(ideas, equity, cash, set(held), slots, scale, risk)
    return Result(start_cash, curve, finished, invested / len(days), halted)


def buy_and_hold(series, start: str, end: str):
    prices = [c for d, c in zip(series.dates, series.close) if start <= d <= end]
    return prices[-1] / prices[0] - 1 if prices else None


def summary(result: Result) -> str:
    trades = result.trades
    lines = [f"Return:          {result.total_return:+.1%}",
             f"Worst drop:      -{result.max_drawdown:.1%} from a peak",
             f"Money invested:  {result.invested:.0%} on average",
             f"Finished trades: {len(trades)}"]
    if trades:
        wins = [t.pnl for t in trades if t.pnl > 0]
        losses = [-t.pnl for t in trades if t.pnl <= 0]
        lines += [f"Winners:         {len(wins) / len(trades):.0%}",
                  f"Average win/loss: ${statistics.mean(wins or [0]):,.0f} / "
                  f"-${statistics.mean(losses or [0]):,.0f}",
                  f"Held for:        {statistics.median(t.days for t in trades)} trading days (median)"]
    if result.halted_days:
        lines.append(f"Halted by losses for {result.halted_days} days")
    return "\n".join(lines)
