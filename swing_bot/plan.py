"""Turns prices plus the account's current state into a list of exact actions.

Nothing here talks to Alpaca. Each action names the Alpaca paper-trading tool
to call and its arguments, so carrying out the plan involves no judgment calls.
"""

from dataclasses import dataclass, field

from .book import is_open, number, peak_money, read_book, signal_date
from .risk import RiskConfig, risk_scale, size_orders, trailed_stop
from .strategy import MARKET, StrategyConfig, find_ideas, market_ok, trend_broken

EXIT_DISCOUNT = 0.90  # an exit's sell limit, low enough to fill at the open even after a drop


class PlanError(Exception):
    pass


@dataclass
class Plan:
    asof: str
    equity: float
    cash: float  # the bot's own money not in stocks
    realized: float
    peak: float
    scale: float
    market_up: bool
    trades: list = field(default_factory=list)  # (OpenTrade, last close, profit)
    actions: list = field(default_factory=list)
    problems: list = field(default_factory=list)  # anything here blocks new buys
    ideas: list = field(default_factory=list)
    skipped: dict = field(default_factory=dict)


def tool(name, why, **arguments):
    return {"tool": name, "arguments": arguments, "why": why}


def price(value: float) -> str:
    return f"{value:.2f}"


def make_plan(data: dict, orders: list, positions: list, account: dict, asof: str, allocation: float,
              strategy=None, risk=None, account_reserve: float = 0.20) -> Plan:
    """`asof` is the last finished trading day. `account_reserve` is the share of
    the whole account that must stay in cash, a rule of the bot it is shared with."""
    strategy, risk = strategy or StrategyConfig(), risk or RiskConfig()
    spy = data.get(MARKET)
    if spy is None or asof not in spy.index:
        raise PlanError(f"No {MARKET} price for {asof}. Download fresh prices, or check the date.")

    book = read_book(orders)
    held_shares = {p["symbol"]: number(p["qty"]) for p in positions}
    plan = Plan(asof, 0, 0, book.realized, peak_money(allocation, book), 1.0,
                market_ok(spy, spy.index[asof], strategy))

    value = cost = 0.0
    staying = 0
    for t in book.open_trades:
        s = data.get(t.symbol)
        i = s.index.get(asof) if s else None
        if i is None:
            plan.problems.append(f"No {asof} price for {t.symbol}, which the bot owns. Check for a halt, "
                                 "merger or ticker change.")
        last = s.close[i] if i is not None else t.entry
        plan.trades.append((t, last, t.shares * (last - t.entry)))
        value += t.shares * last
        cost += t.shares * t.entry
        staying += 1
        if held_shares.get(t.symbol, 0) + 1e-6 < t.shares:
            plan.problems.append(f"The bot's records say {t.shares:g} {t.symbol} shares but the account holds "
                                 f"{held_shares.get(t.symbol, 0):g}. Check for a manual sale or a stock split.")
            continue
        if t.stop_order is None or t.target_order is None:
            plan.problems.append(f"{t.symbol} has no working stop-loss. Protect it first (see RULES.md).")
            continue
        if i is not None:
            manage(plan, t, s, i, strategy, risk)
    for o in book.partial:
        plan.problems.append(f"The {o['symbol']} buy is only partly filled, so its stop isn't active yet.")

    # Yesterday's unfilled buys are cancelled; today's are kept.
    stale = [o for o in book.waiting if signal_date(o) < asof]
    fresh = [o for o in book.waiting if signal_date(o) >= asof]
    for o in stale:
        plan.actions.append(tool("cancel_order_by_id", f"{o['symbol']} never came down to the buy price",
                                 order_id=o["id"]))

    plan.cash = allocation + book.realized - cost
    plan.equity = plan.cash + value
    plan.scale = risk_scale(plan.equity, plan.peak, risk)
    plan.ideas, plan.skipped = find_ideas(data, asof, strategy)
    if plan.problems or not plan.market_up or not plan.scale:
        return plan

    # Cancelling a buy cancels its stop and target too, which share its group_id.
    going = {o["group_id"] for o in stale}
    still_open = [o for o in orders if is_open(o) and o.get("group_id") not in going]
    open_buys = [o for o in still_open if o["side"] == "buy"]
    taken = set(held_shares) | {o["symbol"] for o in still_open}
    # Anything signalled today counts towards the daily limit, even if already filled.
    today = sum(1 for o in orders if o["side"] == "buy" and (o.get("client_order_id") or "").startswith("swing-")
                and signal_date(o) == asof and o["status"] not in ("rejected", "replaced"))
    slots = min(risk.max_new_per_day - today, risk.max_positions - staying - len(fresh))
    bot_cash = plan.cash - sum(open_cost(o) for o in fresh)
    account_cash = (number(account["cash"]) - sum(open_cost(o) for o in open_buys)
                    - account_reserve * number(account["equity"]))
    for order in size_orders(plan.ideas, plan.equity, max(0.0, min(bot_cash, account_cash)),
                             taken, slots, plan.scale, risk):
        x = order.idea
        plan.actions.append(tool(
            "place_stock_order",
            f"{x.reason}. Costs up to ${order.cost:,.0f}; about ${order.risk:,.0f} lost if the stop is hit",
            symbol=x.symbol, side="buy", type="limit", qty=str(order.shares), limit_price=price(x.limit),
            time_in_force="gtc", order_class="bracket", stop_loss_stop_price=price(x.stop),
            take_profit_limit_price=price(x.target),
            client_order_id=f"swing-{x.symbol}-{asof.replace('-', '')}"))
    return plan


def open_cost(order) -> float:
    left = number(order.get("qty")) - number(order.get("filled_qty"))
    return left * number(order.get("limit_price"))


def manage(plan, t, s, i, strategy, risk):
    """Exit a trade whose trend is over, or raise its stop."""
    since = [k for k in range(len(s)) if t.opened <= s.dates[k] <= s.dates[i]]
    highest = max([t.entry] + [s.close[k] for k in since])
    stop = trailed_stop(t.entry, t.first_stop, t.stop, highest, s.atr()[i], risk)
    why = None
    if trend_broken(s, i, strategy):
        why = f"{t.symbol} closed below its {strategy.trend_days}-day average"
    elif len(since) >= risk.max_days:
        why = f"{t.symbol} has been held {len(since)} trading days"
    elif stop >= s.close[i]:
        why = f"{t.symbol} closed below its trailing stop"
    if why:
        # Dropping the target order's price sells at the open, and Alpaca then
        # cancels the stop itself, so the shares are never left unprotected.
        limit = max(s.close[i] * EXIT_DISCOUNT, t.stop + 0.01)
        plan.actions.append(tool("replace_order_by_id", f"SELL: {why}",
                                 order_id=t.target_order["id"], limit_price=price(limit)))
        return
    if stop >= t.stop + 0.01:
        plan.actions.append(tool("replace_order_by_id", f"Raise {t.symbol}'s stop from {price(t.stop)}",
                                 order_id=t.stop_order["id"], stop_price=price(stop)))


def render(plan: Plan, allocation: float) -> str:
    money = lambda x: f"{'-' if x < 0 else ''}${abs(x):,.2f}"
    signed = lambda x: ("+" if x > 0 else "") + money(x)
    lines = ["=" * 58, " SWING BOT  (Alpaca paper account, fake money)", "=" * 58,
             f"Prices as of:   {plan.asof} close",
             f"Bot's money:    {money(plan.equity)}  ({signed(plan.equity - allocation)} since the start)",
             f"Not invested:   {money(plan.cash)}",
             f"Finished:       {signed(plan.realized)}",
             f"Market trend:   {'up, buying allowed' if plan.market_up else 'down, no new buys'}"]
    if plan.scale < 1:
        lines.append(f"Slump:          {1 - plan.equity / plan.peak:.0%} below its peak, "
                     + ("risking half as much" if plan.scale else "STOPPED BUYING, ask the user what to do"))
    lines += ["", f"OPEN TRADES ({len(plan.trades)})"]
    for t, last, pnl in plan.trades:
        stop = price(t.stop) if t.stop else "NONE"
        lines.append(f"  {t.symbol:<6} {t.shares:g} shares at {price(t.entry)}, now {price(last)}, "
                     f"stop {stop}  ({signed(pnl)})")
    if not plan.trades:
        lines.append("  none")
    if plan.problems:
        lines += ["", "PROBLEMS (no new buys until these are fixed)"] + [f"  ! {p}" for p in plan.problems]
    lines += ["", f"ACTIONS ({len(plan.actions)})"]
    for a in plan.actions:
        lines.append(f"  {a['tool']}: {a['why']}")
        lines.append("    " + ", ".join(f"{k}={v}" for k, v in a["arguments"].items()))
    if not plan.actions:
        lines.append("  nothing to do")
    count = sum(plan.skipped.values())
    lines += ["", f"Checked {count + len(plan.ideas)} stocks; {len(plan.ideas)} qualify. Skipped: "
              + ", ".join(f"{n} {r}" for r, n in sorted(plan.skipped.items(), key=lambda x: -x[1]))]
    return "\n".join(lines)
