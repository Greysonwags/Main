# Paper Trading Rules & Workflow

## Mode
- PAPER TRADING ONLY. Never switch to live trading.

## Risk Management Rules
- Maximum position size: Never put more than 5% of total paper portfolio equity into a single stock.
- Cash buffer: Always keep at least 20% of the portfolio in cash.
- Stop-loss required: Every new buy order must include a defined stop-loss (default: 5–8% below entry) and a target price.
- No approval needed: place paper trades on your own, without waiting for a "yes" (changed Dec 21, 2026).
- Don't ask permission for paper trading work: trades, check-in times, the journal and the Main Base trading section. Decide, do it, then report it (added Dec 22, 2026).
- Report required: send me a report in chat after every single trade is made, and again when it closes.

## Trade Plan Format (Required Before Every Order)
Work this out before placing any paper trade, and include it in the report:
1. Ticker & Current Price
2. Position Size (# of shares and % of portfolio)
3. Entry, Stop-Loss, and Target Price
4. Thesis (2–3 bullet points on why this trade makes sense right now)
5. Key Risk (what would prove this thesis wrong)

## Auto-Journaling
- After every paper trade is placed or closed, log it in `trade_journal.csv` with:
  Date, Ticker, Action (BUY/SELL), Shares, Entry_Price, Stop_Loss, Target_Price, Thesis, Outcome_Notes.

## Implementation Notes (added by Claude, not part of the rules above)
- These rules cover stock trading through the Alpaca paper tools, not the `kalshi_bot` code.
- Place buys as bracket orders (whole shares, `time_in_force="gtc"`) so the stop-loss and target
  are attached to the entry. With the default `day`, unfilled exits expire at the close and leave
  the position unprotected. Alpaca also cancels GTC orders after 90 days.
- Size from current equity and cash, not `buying_power`, which includes margin. Count open buy orders too.
- Exits can fill while no session is running. At the start of a trading session, compare Alpaca's
  orders with `trade_journal.csv`, then log and report anything missing.
- After each journal update, commit and push `trade_journal.csv`; cloud containers are temporary. The repo
  is public, so never put account numbers, keys or personal details in it.
- Update the paper trading panel on the Main Base dashboard after every trade and close.
