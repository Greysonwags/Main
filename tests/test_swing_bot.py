import json
import random
from datetime import date, timedelta

import pytest

from swing_bot import backtest
from swing_bot.__main__ import main, universe
from swing_bot.book import BookError, read_book
from swing_bot.data import DataError, Series, load_bars, read_list
from swing_bot.plan import PlanError, make_plan
from swing_bot.risk import RiskConfig, risk_scale, size_orders, trailed_stop
from swing_bot.strategy import StrategyConfig, TradeIdea, check, find_ideas

RISK = RiskConfig()


def bar(day, o, h, l, c, v=20_000_000):
    return {"t": f"{day}T05:00:00Z", "o": o, "h": h, "l": l, "c": c, "v": v}


def weekdays(n, start=date(2024, 1, 1)):
    days = []
    while len(days) < n:
        if start.weekday() < 5:
            days.append(start.isoformat())
        start += timedelta(days=1)
    return days


def trend(symbol, n=200, daily=0.004, swing=0.04, price=50.0):
    """A stock that climbs steadily and moves `swing` of its price each day."""
    bars = []
    for day in weekdays(n):
        new = price * (1 + daily)
        bars.append(bar(day, price, new * (1 + swing / 2), price * (1 - swing / 2), new))
        price = new
    return Series(symbol, bars)


def random_market(stocks=12, days=520, seed=7):
    rng, data = random.Random(seed), {}
    for name in ["SPY"] + [f"S{k}" for k in range(stocks)]:
        vol, drift = (0.004, 0.0008) if name == "SPY" else (rng.uniform(0.018, 0.035), rng.uniform(0, 0.003))
        price, bars = 100.0, []
        for day in weekdays(days):
            o = price * (1 + rng.gauss(0, vol / 3))
            c = o * (1 + rng.gauss(drift, vol))
            bars.append(bar(day, round(o, 2), round(max(o, c) * (1 + abs(rng.gauss(0, vol / 2))), 2),
                            round(min(o, c) * (1 - abs(rng.gauss(0, vol / 2))), 2), round(c, 2)))
            price = c
        data[name] = Series(name, bars)
    return data


# --- strategy ---------------------------------------------------------------

def test_buys_strong_uptrend():
    s = trend("UP")
    idea, _ = check(s, len(s) - 1, StrategyConfig())
    atr = s.atr()[-1]
    assert idea.stop == pytest.approx(s.close[-1] - 3 * atr, abs=0.01)
    assert idea.limit == pytest.approx(s.close[-1] + 0.25 * atr, abs=0.01)
    assert idea.stop < s.close[-1] < idea.limit < idea.target


@pytest.mark.parametrize("series, reason", [
    (trend("DOWN", daily=-0.002), "not in an uptrend"),
    (trend("CALM", swing=0.005), "too calm"),
    (trend("NEW", n=100), "not enough history"),
    (trend("SLOW", daily=0.0005), "momentum too weak"),
    (trend("PENNY", price=0.5), "too thinly traded"),
])
def test_skips_weak_stocks(series, reason):
    assert check(series, len(series) - 1, StrategyConfig()) == (None, reason)


def test_strongest_first_and_never_spy():
    data = {"SPY": trend("SPY"), "A": trend("A", daily=0.003), "B": trend("B", daily=0.006)}
    ideas, _ = find_ideas(data, data["SPY"].dates[-1], StrategyConfig())
    assert [i.symbol for i in ideas] == ["B", "A"]


# --- risk -------------------------------------------------------------------

def idea(symbol, limit=100.0, stop=90.0):
    return TradeIdea(symbol, limit, stop, limit + 100, 0.5, "")


def test_size_is_capped_by_risk_position_size_and_cash():
    def shares(x, cash=30_000, scale=1.0):
        return [o.shares for o in size_orders([x], 30_000, cash, set(), 3, scale, RISK)]
    assert shares(idea("A")) == [60]  # 2% of $30k = $600, at $10 risk a share
    assert shares(idea("A"), scale=0.5) == [30]
    assert shares(idea("A", stop=99)) == [75]  # 25% cap = $7,500
    assert shares(idea("A"), cash=2_000) == [20]
    assert shares(idea("A"), cash=100) == []  # a $100 leftover isn't worth a trade
    assert shares(idea("A"), scale=0) == []


def test_size_skips_held_and_respects_slots():
    orders = size_orders([idea(x) for x in "ABCD"], 30_000, 30_000, {"A"}, 2, 1, RISK)
    assert [o.idea.symbol for o in orders] == ["B", "C"]
    assert size_orders([idea("A")], 30_000, 30_000, set(), -1, 1, RISK) == []


def test_drawdown_halves_then_halts():
    assert [risk_scale(e, 100, RISK) for e in (100, 86, 85, 66, 65)] == [1, 1, 0.5, 0.5, 0]


def test_stop_only_moves_up():
    assert trailed_stop(100, 90, 90, highest_close=109, atr=2, cfg=RISK) == 90  # not far enough ahead
    assert trailed_stop(100, 90, 90, highest_close=120, atr=2, cfg=RISK) == 112
    assert trailed_stop(100, 90, 115, highest_close=120, atr=2, cfg=RISK) == 115


# --- backtest ---------------------------------------------------------------

def test_backtest_does_not_peek_at_the_future():
    data = random_market()
    days = data["SPY"].dates
    cut = days[400]
    past = {k: Series(k, [bar(d, s.open[i], s.high[i], s.low[i], s.close[i], s.volume[i])
                          for i, d in enumerate(s.dates) if d <= cut]) for k, s in data.items()}
    full = backtest.run(data, days[160], days[-1])
    short = backtest.run(past, days[160], cut)
    assert len(short.trades) > 10
    assert full.curve[:len(short.curve)] == short.curve


def test_backtest_gap_through_stop_fills_at_the_open():
    up = trend("UP")
    spy = trend("SPY")
    crash_day = up.dates[190]
    k = up.index[crash_day]
    up.open[k], up.high[k], up.low[k], up.close[k] = 20, 21, 19, 20
    result = backtest.run({"SPY": spy, "UP": up}, up.dates[180], up.dates[195])
    trade = result.trades[0]
    assert (trade.closed, trade.why) == (crash_day, "stop")
    assert trade.exit == pytest.approx(20 * 0.999)
    assert trade.r < -1  # a gap can lose more than planned


# --- reading the account and planning ---------------------------------------

class PaperBroker:
    """Carries out a plan's actions the way Alpaca's paper account would."""

    def __init__(self, data, cash=30_000.0):
        self.data, self.cash, self.start = data, cash, cash
        self.orders, self.n = [], 0

    def order(self, **fields):
        self.n += 1
        o = {"id": f"id{self.n}", "client_order_id": f"auto{self.n}", "created_at": f"{self.n:09d}",
             "filled_qty": "0", "filled_avg_price": None, "filled_at": None,
             "limit_price": None, "stop_price": None, **fields}
        self.orders.append(o)
        return o

    def carry_out(self, actions):
        for a in actions:
            x = a["arguments"]
            if a["tool"] == "place_stock_order":
                assert not any(o["client_order_id"] == x["client_order_id"] for o in self.orders)
                same = dict(symbol=x["symbol"], qty=x["qty"], group_id=x["client_order_id"])
                self.order(side="buy", status="accepted", limit_price=x["limit_price"], group_role="entry",
                           **{**same, "client_order_id": x["client_order_id"]})
                self.order(side="sell", status="held", limit_price=x["take_profit_limit_price"],
                           group_role="take_profit", **same)
                self.order(side="sell", status="held", stop_price=x["stop_loss_stop_price"],
                           group_role="stop_loss", **same)
                continue
            old = next(o for o in self.orders if o["id"] == x["order_id"])
            assert old["status"] in ("new", "held", "accepted")
            if a["tool"] == "cancel_order_by_id":
                for o in self.orders:
                    if o["group_id"] == old["group_id"]:
                        o["status"] = "canceled"
            else:
                new = {k: old[k] for k in ("symbol", "qty", "group_id", "group_role", "side", "limit_price",
                                           "stop_price")}
                new.update({k: v for k, v in x.items() if k != "order_id"})
                self.order(status=old["status"], **new)
                old["status"] = "replaced"

    def fill(self, o, day, price):
        o.update(status="filled", filled_qty=o["qty"], filled_avg_price=str(price), filled_at=f"{day}T15:00:00Z")
        self.cash += (-1 if o["side"] == "buy" else 1) * float(o["qty"]) * price

    def live(self, role):
        return [o for o in self.orders if o["group_role"] == role and o["status"] in ("new", "held", "accepted")]

    def legs(self, group):
        return (next(o for o in self.live(role) if o["group_id"] == group) for role in ("take_profit", "stop_loss"))

    def trade_day(self, day):
        bought = {o["group_id"]: o for o in self.orders if o["group_role"] == "entry" and o["status"] == "filled"}
        slip = backtest.SLIPPAGE

        def leave(target, stop, fills, price):
            self.fill(fills, day, price)
            (stop if fills is target else target)["status"] = "canceled"

        for target in self.live("take_profit"):  # marketable at the open
            i = self.data[target["symbol"]].index[day]
            open_ = self.data[target["symbol"]].open[i]
            if target["group_id"] in bought and float(target["limit_price"]) <= open_:
                target, stop = self.legs(target["group_id"])
                leave(target, stop, target, open_ * (1 - slip))
        for entry in self.live("entry"):
            s = self.data[entry["symbol"]]
            i, limit = s.index[day], float(entry["limit_price"])
            _, stop = self.legs(entry["group_id"])
            price = min(limit, s.open[i] * (1 + slip))
            if s.low[i] <= limit and price > float(stop["stop_price"]):
                self.fill(entry, day, price)
                bought[entry["group_id"]] = entry
        for stop in self.live("stop_loss"):
            if stop["group_id"] not in bought:
                continue
            s = self.data[stop["symbol"]]
            i = s.index[day]
            level = float(stop["stop_price"])
            target, stop = self.legs(stop["group_id"])
            if s.low[i] <= level:
                new = bought[stop["group_id"]]["filled_at"][:10] == day
                leave(target, stop, stop, (level if new else min(s.open[i], level)) * (1 - slip))

    def positions(self):
        held = {}
        for o in self.orders:
            if o["status"] == "filled":
                held[o["symbol"]] = held.get(o["symbol"], 0) + (1 if o["side"] == "buy" else -1) * float(o["qty"])
        return [{"symbol": s, "qty": str(q)} for s, q in held.items() if q]


def replay(data, days, cash=30_000.0):
    """Plan every evening, trade every day. Returns the broker and daily values."""
    broker, curve = PaperBroker(data, cash), []
    for day in days:
        broker.trade_day(day)
        plan = make_plan(data, broker.orders, broker.positions(), {"cash": "9e9", "equity": "1"}, day, cash)
        assert not plan.problems
        curve.append(plan.equity)
        broker.carry_out(plan.actions)
    return broker, curve


def test_live_planning_matches_the_backtest():
    data = random_market()
    days = data["SPY"].dates[160:]
    expected = backtest.run(data, days[0], days[-1])
    broker, curve = replay(data, days)
    closed = read_book(broker.orders).closed
    assert len(expected.trades) > 20
    assert {t.why for t in expected.trades} >= {"stop", "trend over"}
    assert sorted((t.closed, t.symbol) for t in expected.trades) == sorted(
        (day, trade_id.split("-")[1]) for day, trade_id, _ in closed)
    assert curve == pytest.approx(expected.curve, rel=1e-3)


@pytest.fixture
def market():
    data = {"SPY": trend("SPY"), "A": trend("A", daily=0.006), "B": trend("B", daily=0.005),
            "C": trend("C", daily=0.004)}
    return data, data["SPY"].dates[-1]


ACCOUNT = {"cash": "76000", "equity": "100000"}


def buys(plan):
    return [a["arguments"]["symbol"] for a in plan.actions if a["tool"] == "place_stock_order"]


def bracket(symbol, day, qty="10", price="50", stop="45", status="filled", **entry):
    """A bot trade as Alpaca lists it: the buy plus its two exits."""
    filled = {"filled_qty": qty, "filled_avg_price": price, "filled_at": f"{day}T15:00:00Z"} \
        if status == "filled" else {"filled_qty": "0"}
    cid = f"swing-{symbol}-{day.replace('-', '')}"
    common = {"symbol": symbol, "qty": qty, "group_id": cid, "filled_qty": "0", "created_at": day}
    return [{**common, "id": cid + "e", "client_order_id": cid, "side": "buy", "status": status,
             "group_role": "entry", "limit_price": price, **filled, **entry},
            {**common, "id": cid + "t", "side": "sell", "status": "new", "group_role": "take_profit",
             "limit_price": "9999", "client_order_id": "x1"},
            {**common, "id": cid + "s", "side": "sell", "status": "held", "group_role": "stop_loss",
             "stop_price": stop, "client_order_id": "x2"}]


def test_plan_buys_with_a_stop_attached(market):
    data, day = market
    plan = make_plan(data, [], [], ACCOUNT, day, 30_000)
    assert buys(plan) == ["A", "B", "C"]
    order = plan.actions[0]["arguments"]
    assert order["order_class"] == "bracket" and order["time_in_force"] == "gtc" and order["type"] == "limit"
    assert float(order["stop_loss_stop_price"]) < float(order["limit_price"]) < float(order["take_profit_limit_price"])
    assert order["client_order_id"] == f"swing-A-{day.replace('-', '')}"
    risked = int(order["qty"]) * (float(order["limit_price"]) - float(order["stop_loss_stop_price"]))
    assert risked <= 600


def test_plan_leaves_the_other_bot_alone(market):
    data, day = market
    other = [{"id": "o1", "client_order_id": "paper-A-buy-1", "symbol": "A", "side": "buy", "status": "filled",
              "qty": "9", "filled_qty": "9", "filled_avg_price": "1", "created_at": day},
             {"id": "o2", "client_order_id": "paper-B-buy-1", "symbol": "B", "side": "buy", "status": "accepted",
              "qty": "9", "filled_qty": "0", "limit_price": "100", "created_at": day}]
    plan = make_plan(data, other, [{"symbol": "A", "qty": "9"}], ACCOUNT, day, 30_000)
    assert buys(plan) == ["C"]
    assert (plan.equity, plan.trades) == (30_000, [])


def test_plan_keeps_the_shared_accounts_cash_reserve(market):
    data, day = market
    plan = make_plan(data, [], [], {"cash": "22000", "equity": "100000"}, day, 30_000)
    spent = sum(int(a["arguments"]["qty"]) * float(a["arguments"]["limit_price"]) for a in plan.actions)
    assert 0 < spent <= 2_000


def test_running_the_plan_twice_buys_nothing_more(market):
    data, day = market
    broker = PaperBroker(data)
    broker.carry_out(make_plan(data, broker.orders, [], ACCOUNT, day, 30_000).actions)
    assert make_plan(data, broker.orders, [], ACCOUNT, day, 30_000).actions == []


def test_unfilled_buy_is_cancelled_the_next_day(market):
    data, day = market
    old = bracket("A", data["SPY"].dates[-2], status="accepted")
    plan = make_plan(data, old, [], ACCOUNT, day, 30_000)
    first = plan.actions[0]
    assert (first["tool"], first["arguments"]) == ("cancel_order_by_id", {"order_id": old[0]["id"]})
    assert buys(plan) == ["A", "B", "C"]  # still the strongest, so it's ordered again at today's price


def test_winner_gets_a_higher_stop(market):
    data, day = market
    opened = data["A"].dates[-30]
    entry = data["A"].close[-30]
    rows = bracket("A", opened, price=str(entry), stop=str(round(entry * 0.95, 2)))
    plan = make_plan(data, rows, [{"symbol": "A", "qty": "10"}], ACCOUNT, day, 30_000)
    move = plan.actions[0]
    assert move["tool"] == "replace_order_by_id" and move["arguments"]["order_id"] == rows[2]["id"]
    a = data["A"]
    assert float(move["arguments"]["stop_price"]) == round(a.close[-1] - 4 * a.atr()[-1], 2) > entry * 0.95


def test_broken_trend_sells_through_the_target_order(market):
    data, day = market
    a = data["A"] = trend("A", daily=0.006)
    a.close[-1] = a.close[-1] * 0.7
    rows = bracket("A", a.dates[-3], price=str(a.close[-3]), stop="20")
    plan = make_plan(data, rows, [{"symbol": "A", "qty": "10"}], ACCOUNT, day, 30_000)
    sell = plan.actions[0]
    assert sell["arguments"]["order_id"] == rows[1]["id"] and sell["why"].startswith("SELL")
    assert 20 < float(sell["arguments"]["limit_price"]) < a.close[-1]


@pytest.mark.parametrize("change, message", [
    (lambda rows, pos: rows[2].update(status="canceled"), "no working stop-loss"),
    (lambda rows, pos: rows[0].update(status="partially_filled", filled_qty="4"), "partly filled"),
    (lambda rows, pos: pos.clear(), "account holds 0"),
])
def test_problems_block_new_buys(market, change, message):
    data, day = market
    rows, pos = bracket("A", data["A"].dates[-5], price="150", stop="100"), [{"symbol": "A", "qty": "10"}]
    change(rows, pos)
    plan = make_plan(data, rows, pos, ACCOUNT, day, 30_000)
    assert message in " ".join(plan.problems)
    assert buys(plan) == []


def test_big_losses_stop_new_buys(market):
    data, day = market
    rows = bracket("Z", data["A"].dates[-9], qty="1000", price="50", stop="45")
    rows[2].update(status="filled", filled_qty="1000", filled_avg_price="39", filled_at=f"{day}T15:00:00Z")
    rows[1]["status"] = "canceled"
    plan = make_plan(data, rows, [], ACCOUNT, day, 30_000)
    assert (plan.equity, plan.realized, plan.scale) == (19_000, -11_000, 0)
    assert plan.actions == []


def test_manual_exit_is_counted(market):
    data, _ = market
    rows = bracket("A", data["A"].dates[-5])
    for o in rows[1:]:
        o["status"] = "canceled"
    rows.append({"id": "m", "client_order_id": rows[0]["client_order_id"] + "-exit", "symbol": "A", "side": "sell",
                 "status": "filled", "qty": "10", "filled_qty": "10", "filled_avg_price": "55",
                 "filled_at": "2024-10-01T15:00:00Z", "created_at": "2024-10-01"})
    book = read_book(rows)
    assert (book.realized, book.open_trades) == (50, [])


def test_bad_or_partial_downloads_are_refused(market, tmp_path):
    data, day = market
    with pytest.raises(PlanError, match="No SPY price"):
        make_plan(data, [], [], ACCOUNT, "2030-01-01", 30_000)
    full, rest = tmp_path / "full.json", tmp_path / "rest.json"
    full.write_text(json.dumps({"data": {"result": [{"id": str(i)} for i in range(500)]}}))
    rest.write_text(json.dumps({"data": {"result": []}}))
    with pytest.raises(DataError, match="cut off"):
        read_list([full], page_size=500)
    assert len(read_list([full, rest], page_size=500)) == 500
    with pytest.raises(BookError, match="missing"):
        read_book(bracket("A", day)[:1])
    cut = tmp_path / "bars.json"
    cut.write_text(json.dumps({"data": {"bars": {"A": []}, "next_page_token": "more"}}))
    with pytest.raises(DataError, match="first page"):
        load_bars([cut])


def test_command_line_plan(market, tmp_path, capsys):
    data, day = market

    def save(name, value):
        path = tmp_path / name
        path.write_text(json.dumps({"_alpaca_mcp_security": {}, "data": value}))
        return str(path)

    bars = {k: [bar(d, s.open[i], s.high[i], s.low[i], s.close[i], s.volume[i]) for i, d in enumerate(s.dates)]
            for k, s in data.items()}
    out = tmp_path / "plan.json"
    main(["plan", "--asof", day, "--bars", save("b", {"bars": bars, "next_page_token": None}),
          "--orders", save("o", {"result": []}), "--positions", save("p", {"result": []}),
          "--account", save("a", ACCOUNT), "--out", str(out)])
    assert "ACTIONS (3)" in capsys.readouterr().out
    assert len(json.loads(out.read_text())["actions"]) == 3


def test_universe_is_clean():
    symbols = universe()
    assert len(symbols) == len(set(symbols)) > 100
    assert "SPY" not in symbols
