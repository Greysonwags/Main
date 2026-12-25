"""Command line: python -m swing_bot {symbols,plan,backtest}

`symbols` lists what prices to download, `plan` turns prices and the account's
current state into exact orders, and `backtest` replays history. None of them
can place an order: Claude carries out the plan with the Alpaca paper tools,
following RULES.md.
"""

import argparse
import json
from datetime import date, timedelta
from pathlib import Path

from . import backtest
from .book import BookError
from .data import DataError, load_bars, read_json, read_list
from .plan import PlanError, make_plan, render
from .risk import RiskConfig
from .strategy import MARKET, StrategyConfig

ALLOCATION = 30_000  # paper dollars this bot trades with
DOWNLOAD_DAYS = 240  # calendar days; the 150-day average needs about 218
BATCH = 56  # keeps each download under Alpaca's 10,000-bar limit

ORDERS_PAGE = 500  # the most get_orders returns at once


def universe() -> list:
    lines = Path(__file__).with_name("universe.txt").read_text().splitlines()
    return [x.strip().upper() for x in lines if x.strip() and not x.startswith("#")]


def cmd_symbols(args):
    symbols = [MARKET] + universe()
    start = date.fromisoformat(args.asof) - timedelta(days=DOWNLOAD_DAYS)
    print(f"get_stock_bars: timeframe=1Day, adjustment=split, limit=10000, "
          f"start={start}T00:00:00Z, end={args.asof}T23:59:59Z")
    for i in range(0, len(symbols), BATCH):
        print(f"\nsymbols (download {i // BATCH + 1}):\n{','.join(symbols[i:i + BATCH])}")


def cmd_plan(args):
    plan = make_plan(load_bars(args.bars), read_list(args.orders, page_size=ORDERS_PAGE),
                     read_list(args.positions), read_json(args.account), args.asof, args.allocation)
    print(render(plan, args.allocation))
    if args.out:
        Path(args.out).write_text(json.dumps(
            {"asof": plan.asof, "equity": round(plan.equity, 2), "problems": plan.problems,
             "actions": plan.actions}, indent=2) + "\n")


def cmd_backtest(args):
    data = load_bars(args.bars)
    if MARKET not in data:
        raise DataError(f"The price files need {MARKET} too.")
    risk = RiskConfig(risk_per_trade=args.risk / 100)
    result = backtest.run(data, args.start, args.end, risk=risk, cash=args.allocation)
    print(f"{args.start} to {args.end}, risking {args.risk:g}% per trade")
    print(backtest.summary(result))
    print(f"Just holding {MARKET}: {backtest.buy_and_hold(data[MARKET], args.start, args.end):+.1%}")


def main(argv=None):
    parser = argparse.ArgumentParser(prog="swing_bot", description="Swing trading bot for Alpaca paper trading")
    sub = parser.add_subparsers(dest="command", required=True)
    s = sub.add_parser("symbols", help="list the price downloads a plan needs")
    p = sub.add_parser("plan", help="work out today's orders from downloaded data")
    for x in (s, p):
        x.add_argument("--asof", required=True, help="last finished trading day, YYYY-MM-DD")
    p.add_argument("--bars", nargs="+", required=True, help="get_stock_bars results")
    p.add_argument("--orders", nargs="+", required=True, help="get_orders results (status=all, nested=false)")
    p.add_argument("--positions", nargs="+", required=True, help="get_all_positions result")
    p.add_argument("--account", required=True, help="get_account_info result")
    p.add_argument("--out", help="also save the actions as JSON")
    b = sub.add_parser("backtest", help="replay past prices")
    b.add_argument("--bars", nargs="+", required=True)
    b.add_argument("--start", required=True)
    b.add_argument("--end", required=True)
    b.add_argument("--risk", type=float, default=RiskConfig().risk_per_trade * 100, help="percent risked per trade")
    for x in (p, b):
        x.add_argument("--allocation", type=float, default=ALLOCATION, help="dollars the bot trades with")
    args = parser.parse_args(argv)
    try:
        {"symbols": cmd_symbols, "plan": cmd_plan, "backtest": cmd_backtest}[args.command](args)
    except (DataError, BookError, PlanError, OSError) as e:
        raise SystemExit(f"Error: {e}")


if __name__ == "__main__":
    main()
