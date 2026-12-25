"""Works out the swing bot's own trades from the paper account's order history.

The account is shared with another bot, so this only counts orders whose
client_order_id starts with "swing-". Everything (money made, open trades,
current stops) is rebuilt from Alpaca's records each time, so there is no
separate file that can drift out of date.
"""

from dataclasses import dataclass

PREFIX = "swing-"
EXIT_SUFFIX = "-exit"
OPEN = {"new", "accepted", "held", "partially_filled", "pending_new", "accepted_for_bidding",
        "pending_replace", "pending_review", "stopped", "calculated", "suspended", "done_for_day"}


class BookError(Exception):
    pass


def number(value) -> float:
    return float(value) if value not in (None, "") else 0.0


def is_open(order) -> bool:
    return order["status"] in OPEN


@dataclass
class OpenTrade:
    id: str  # the buy's client_order_id
    symbol: str
    shares: float
    entry: float
    opened: str
    first_stop: float
    stop_order: dict  # the live stop-loss order, or None if unprotected
    target_order: dict

    @property
    def stop(self):
        return number(self.stop_order["stop_price"]) if self.stop_order else None


@dataclass
class Book:
    open_trades: list
    waiting: list  # buy orders not filled at all yet
    closed: list  # (closed date, trade id, profit)
    realized: float  # includes the sold part of trades still open
    partial: list  # buys only partly filled, so their stop isn't active yet


def bot_order(order) -> bool:
    return (order.get("client_order_id") or "").startswith(PREFIX)


def signal_date(order) -> str:
    """The day whose closing prices led to this buy: swing-NVDA-20261224 -> 2026-12-24."""
    stamp = order["client_order_id"].rsplit("-", 1)[1]
    return f"{stamp[:4]}-{stamp[4:6]}-{stamp[6:]}"


def read_book(orders: list) -> Book:
    orders = list({o["id"]: o for o in orders}.values())
    entries = [o for o in orders if bot_order(o) and o["side"] == "buy"]
    by_group, manual_exits = {}, {}
    for o in orders:
        if o.get("group_id"):
            by_group.setdefault(o["group_id"], []).append(o)
        if bot_order(o) and o["side"] == "sell" and o["client_order_id"].endswith(EXIT_SUFFIX):
            manual_exits.setdefault(o["client_order_id"][:-len(EXIT_SUFFIX)], []).append(o)

    book = Book([], [], [], 0.0, [])
    for entry in entries:
        bought = number(entry.get("filled_qty"))
        if entry["status"] == "replaced" and not bought:
            continue
        if not bought:
            if is_open(entry):
                book.waiting.append(entry)
            continue
        if entry["status"] == "partially_filled":
            book.partial.append(entry)
        legs = by_group.get(entry.get("group_id"), [])
        stops = sorted((o for o in legs if o.get("group_role") == "stop_loss"), key=lambda o: o["created_at"])
        targets = [o for o in legs if o.get("group_role") == "take_profit"]
        if not stops or not targets:
            raise BookError(f"{entry['client_order_id']} was bought but its stop-loss and target orders are "
                            "missing from the order list. Download every order again (status=all, nested=false).")
        price = number(entry["filled_avg_price"])
        sold = pnl = 0.0
        last_sale = ""
        for o in stops + targets + manual_exits.get(entry["client_order_id"], []):
            qty = number(o.get("filled_qty"))
            if qty:
                sold += qty
                pnl += qty * (number(o["filled_avg_price"]) - price)
                last_sale = max(last_sale, (o.get("filled_at") or o.get("updated_at") or "")[:10])
        book.realized += pnl
        left = bought - sold
        if left < -1e-6:
            raise BookError(f"{entry['client_order_id']} shows more shares sold than bought.")
        if left <= 1e-6:
            book.closed.append((last_sale, entry["client_order_id"], pnl))
            continue
        book.open_trades.append(OpenTrade(
            id=entry["client_order_id"], symbol=entry["symbol"], shares=left, entry=price,
            opened=(entry.get("filled_at") or entry["created_at"])[:10],
            first_stop=number(stops[0]["stop_price"]),
            stop_order=next((o for o in reversed(stops) if is_open(o)), None),
            target_order=next((o for o in targets if is_open(o)), None)))
    book.closed.sort()
    return book


def peak_money(allocation: float, book: Book) -> float:
    """Highest the bot's money has been at the end of a day, counting finished trades only."""
    by_day = {}
    for day, _, pnl in book.closed:
        by_day[day] = by_day.get(day, 0) + pnl
    peak = total = allocation
    for day in sorted(by_day):
        total += by_day[day]
        peak = max(peak, total)
    return peak
