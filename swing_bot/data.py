"""Daily price bars: loading Alpaca JSON and computing indicators."""

import json


class DataError(Exception):
    pass


class Series:
    """One stock's daily bars, oldest first. Indicators are computed once and
    cached; each returns a list lined up with the bars (None until warmed up)."""

    def __init__(self, symbol: str, bars: list):
        bars = sorted(bars, key=lambda b: b["t"])
        self.symbol = symbol
        self.dates = [b["t"][:10] for b in bars]
        self.open, self.high, self.low, self.close, self.volume = (
            [float(b[k]) for b in bars] for k in "ohlcv")
        self.index = {d: i for i, d in enumerate(self.dates)}
        self._cache = {}

    def __len__(self):
        return len(self.dates)

    def _cached(self, key, build):
        if key not in self._cache:
            self._cache[key] = build()
        return self._cache[key]

    @staticmethod
    def _rolling_mean(values, n):
        out, total = [], 0.0
        for i, v in enumerate(values):
            total += v
            if i >= n:
                total -= values[i - n]
            out.append(total / n if i >= n - 1 else None)
        return out

    def sma(self, n):
        return self._cached(("sma", n), lambda: self._rolling_mean(self.close, n))

    def avg_volume(self, n):
        return self._cached(("vol", n), lambda: self._rolling_mean(self.volume, n))

    def atr(self, n=14):
        """Average true range: how many dollars the stock moves on a typical day."""
        def build():
            tr = [self.high[0] - self.low[0]] if len(self) else []
            for i in range(1, len(self)):
                prev = self.close[i - 1]
                tr.append(max(self.high[i], prev) - min(self.low[i], prev))
            return self._rolling_mean(tr, n)
        return self._cached(("atr", n), build)


def load_bars(paths) -> dict:
    """Read one or more JSON files of Alpaca bars into {symbol: Series}.

    Accepts the REST shape {"bars": {...}} or the connector's {"data": {"bars": ...}}.
    Files are merged, so history can be split over several downloads.
    """
    merged = {}
    for path in paths:
        payload = read_json(path)
        if payload.get("next_page_token"):
            raise DataError(f"{path} is only the first page of a longer download. "
                            "Ask for fewer symbols or a shorter period.")
        for symbol, bars in (payload.get("bars") or {}).items():
            merged.setdefault(symbol, {}).update({b["t"][:10]: b for b in bars})
    if not merged:
        raise DataError("No price bars found in the files given.")
    return {s: Series(s, list(days.values())) for s, days in merged.items()}


def read_json(path):
    """Load a file, unwrapping the connector's {"data": ...} envelope if present."""
    with open(path) as f:
        payload = json.load(f)
    if isinstance(payload, dict) and "data" in payload:
        payload = payload["data"]
    return payload


def read_list(paths, page_size=None) -> list:
    """Load files that hold a list (orders, positions), merged into one. If every
    file is a full page of `page_size` rows, there must be more to download."""
    pages = []
    for path in paths:
        payload = read_json(path)
        pages.append(payload if isinstance(payload, list) else payload["result"])
    if page_size and pages and min(len(p) for p in pages) >= page_size:
        raise DataError(f"The list is cut off at {page_size} rows. Download the older ones too "
                        "(before_order_id = the last id) and pass every file.")
    return [row for page in pages for row in page]
