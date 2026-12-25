"""Risk limits. Deliberately aggressive: see RULES.md before raising anything."""

from dataclasses import dataclass


@dataclass
class RiskConfig:
    risk_per_trade: float = 0.02  # lose about 2% of the bot's money if a stop is hit
    max_position: float = 0.25  # of the bot's money in one stock
    max_positions: int = 6
    max_new_per_day: int = 3
    min_position: float = 0.02  # skip leftovers too small to matter
    caution_drawdown: float = 0.15  # below its peak: risk half as much per trade
    halt_drawdown: float = 0.35  # below its peak: stop buying until a person decides
    trail_after_r: float = 1.0  # start trailing once up by the amount first risked
    trail_atr: float = 4.0
    max_days: int = 55  # trading days; Alpaca drops the stop after about 90 calendar days


@dataclass
class SizedOrder:
    idea: object
    shares: int

    @property
    def cost(self) -> float:
        return self.shares * self.idea.limit

    @property
    def risk(self) -> float:
        return self.shares * (self.idea.limit - self.idea.stop)


def risk_scale(equity: float, peak: float, cfg: RiskConfig) -> float:
    """1 normally, 0.5 in a slump, 0 once losses reach the halt level."""
    drawdown = 1 - equity / peak
    if drawdown >= cfg.halt_drawdown:
        return 0.0
    return 0.5 if drawdown >= cfg.caution_drawdown else 1.0


def size_orders(ideas, equity: float, cash: float, held: set, slots: int,
                scale: float, cfg: RiskConfig) -> list:
    """Pick ideas in order and size each so hitting its stop costs a fixed share
    of the money. `slots` is how many more positions may be opened."""
    orders = []
    for idea in ideas:
        if len(orders) >= slots or scale <= 0:
            break
        if idea.symbol in held:
            continue
        shares = int(min(
            scale * cfg.risk_per_trade * equity / (idea.limit - idea.stop),
            cfg.max_position * equity / idea.limit,
            cash / idea.limit,
        ))
        if shares < 1 or shares * idea.limit < cfg.min_position * equity:
            continue
        orders.append(SizedOrder(idea, shares))
        cash -= shares * idea.limit
    return orders


def trailed_stop(entry: float, first_stop: float, current_stop: float,
                 highest_close: float, atr: float, cfg: RiskConfig) -> float:
    """The stop only ever moves up, and only once the trade is well ahead."""
    if highest_close < entry + cfg.trail_after_r * (entry - first_stop):
        return current_stop
    return max(current_stop, round(highest_close - cfg.trail_atr * atr, 2))
