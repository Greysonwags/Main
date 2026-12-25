"""Swing strategy: buy the strongest stocks in an uptrend and ride them for weeks.

A stock qualifies when it is liquid, volatile, above its rising averages and up
at least 10% over about six months. The strongest qualify first. A trade ends
at its stop, when the stock closes below its 50-day average, or after 55 trading days.

See RULES.md for how this did in backtests, including what it failed to beat.
"""

from dataclasses import dataclass

MARKET = "SPY"  # used to judge the overall market, never bought


@dataclass
class StrategyConfig:
    min_price: float = 5.0
    min_dollar_volume: float = 100e6  # average dollars traded per day
    min_atr_pct: float = 0.025  # moves at least 2.5% on a typical day
    trend_days: int = 50
    long_trend_days: int = 150
    momentum_days: int = 126  # about six months
    min_momentum: float = 0.10
    market_trend_days: int = 100  # only buy while SPY is above this average
    chase_atr: float = 0.25  # pay at most this far above the last close
    stop_atr: float = 3.0  # first stop, this far below the last close
    target_r: float = 10.0  # far away on purpose: exits come from the trend, not a target


@dataclass
class TradeIdea:
    symbol: str
    limit: float  # most to pay per share
    stop: float
    target: float
    momentum: float
    reason: str


def market_ok(spy, i: int, cfg: StrategyConfig) -> bool:
    average = spy.sma(cfg.market_trend_days)[i]
    return average is not None and spy.close[i] > average


def check(s, i: int, cfg: StrategyConfig):
    """Return (TradeIdea, None) if the stock qualifies on bar i, else (None, reason)."""
    trend, long_trend = s.sma(cfg.trend_days)[i], s.sma(cfg.long_trend_days)[i]
    atr, volume = s.atr()[i], s.avg_volume(20)[i]
    if None in (trend, long_trend, atr, volume) or i < cfg.momentum_days:
        return None, "not enough history"
    close = s.close[i]
    if close < cfg.min_price or volume * close < cfg.min_dollar_volume:
        return None, "too thinly traded"
    if atr / close < cfg.min_atr_pct:
        return None, "too calm"
    if not close > trend > long_trend:
        return None, "not in an uptrend"
    momentum = close / s.close[i - cfg.momentum_days] - 1
    if momentum < cfg.min_momentum:
        return None, "momentum too weak"
    limit = round(close + cfg.chase_atr * atr, 2)
    stop = round(close - cfg.stop_atr * atr, 2)
    if stop <= 0:
        return None, "too wild to place a stop"
    return TradeIdea(
        symbol=s.symbol, limit=limit, stop=stop,
        target=round(limit + cfg.target_r * (limit - stop), 2), momentum=momentum,
        reason=f"up {momentum:.0%} in 6 months, above its 50- and 150-day averages, "
               f"typical daily move {atr / close:.1%}",
    ), None


def find_ideas(data: dict, date: str, cfg: StrategyConfig):
    """Return (ideas strongest first, {reason: count of stocks skipped})."""
    ideas, skipped = [], {}
    for symbol, s in data.items():
        if symbol == MARKET:
            continue
        i = s.index.get(date)
        idea, reason = check(s, i, cfg) if i is not None else (None, "no price that day")
        if idea:
            ideas.append(idea)
        else:
            skipped[reason] = skipped.get(reason, 0) + 1
    return sorted(ideas, key=lambda x: (-x.momentum, x.symbol)), skipped


def trend_broken(s, i: int, cfg: StrategyConfig) -> bool:
    average = s.sma(cfg.trend_days)[i]
    return average is not None and s.close[i] < average
