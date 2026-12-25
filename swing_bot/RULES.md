# Swing bot rules

A riskier companion to the original paper-trading bot. It buys the strongest
volatile stocks and holds them for days to weeks. **Paper trading only. Never
switch it to live trading.**

The code decides what to trade. Claude downloads the data, runs the plan, places
exactly the orders it lists, and reports back.

## How it differs from the original bot

| | Original bot | Swing bot |
|---|---|---|
| Who decides | Claude's judgment | Fixed, backtested rules |
| Money | The whole account | Its own $30,000 share |
| Lost if one stop is hit | About 0.3% of the account | About 2% of its share |
| Biggest position | 5% | 25% |
| Cash kept aside | 20% | None (up to 6 stocks, fully invested) |
| Stop-loss | 5-8% below entry | 3x the stock's daily range, often 12-20% below |
| Kinds of stocks | Steadier large companies | Only ones moving 2.5%+ on a typical day |

## The strategy

- **Buy** stocks above their rising 50- and 150-day averages and up 10%+ in six
  months, strongest first, at most 3 new ones a day. Only while SPY is above its
  100-day average.
- **Sell** when a stock hits its stop, closes below its 50-day average, or has been
  held 55 trading days. Once a trade is up by the amount it risked, the stop
  follows the price up.
- **Brakes:** 15% below its peak, it risks half as much per trade. 35% below its
  peak, it stops buying until the user decides what to do.
- It holds through earnings reports, so a bad one can jump past the stop and lose
  more than planned.

## Backtest results

Each figure is the middle result of 24 runs that randomly skipped a quarter of
the candidates, because one run is mostly luck.

| Period | Swing bot | Range of most runs | Typical worst drop | Just holding SPY |
|---|---|---|---|---|
| 2022-2026 | +59% | +12% to +107% | 28% | +66% |
| 2025-2026 only | +20% | +10% to +28% | 27% | +30% |
| Aug 2016-2020 | +313% | +245% to +371% | 22% | +87% |

- **It has not beaten simply holding SPY since 2022**, and it had bigger drops.
- The 2016-2020 figure is inflated: the stock list was picked later, knowing which
  companies did well. Buying random uptrending stocks from the same list made about
  +220%, so choosing the strongest did help, just by much less than +313% suggests.
- The strategy was chosen using 2022-2026 results, so those are flattering too. The
  first strategy tried looked good on 2022-2024 and then lost 14% in 2025-2026.
- Risking 3% per trade made less than 2% did in 2022-2026, with deeper drops.

## Each evening check (after the market closes, trading days only)

1. `get_clock` and `get_calendar`: find the last finished trading day. That is `--asof`.
2. `python -m swing_bot symbols --asof DATE` prints the `get_stock_bars` downloads to make.
3. Download `get_orders` (status=all, nested=false, limit=500), `get_all_positions` and
   `get_account_info`. Large results are saved to a file: pass that path. If a result comes
   back in the chat instead, copy it into a file in `swing_data/` exactly, keeping every
   order. With 500 orders in one file, also download older ones with `before_order_id`.
4. Run the plan:

   ```sh
   python -m swing_bot plan --asof DATE --bars BARS1 BARS2 BARS3 \
     --orders ORDERS --positions POSITIONS --account ACCOUNT --out swing_data/plan.json
   ```

5. Carry out each action, in order, with the Alpaca paper tool and arguments it names.
   Change nothing. If a call times out, look the order up by `client_order_id` before
   sending it again.
6. Run steps 3-4 again. The new plan should have no actions left.
7. Add each buy and each finished trade to `swing_journal.csv`, commit and push. The repo is
   public: no keys, account numbers or personal details.
8. Report every buy, sale and stop change in plain words. If nothing happened, one line.

## Morning check (shortly after the open)

Repeat step 3, then run the plan with the same `--asof` as the evening before. Report
fills and stops that were hit. Only carry out actions if the evening check was missed.

## When something is wrong

- **A PROBLEM in the plan** blocks new buys. Fix it or tell the user. Never edit the
  downloaded data to make it go away.
- **No working stop-loss:** sell the shares at market with `client_order_id` = the buy's id
  plus `-exit`, so the plan can count it. Tell the user.
- **A buy is only partly filled:** its stop isn't active until the rest fills. If it's still
  partly filled at the next check, cancel it and sell the shares the same way.
- **Alpaca refuses a stop change:** the old stop still works. Try once more after the open.
- **Alpaca refuses a SELL price change:** after the open, cancel the stop and target, then sell
  at market with `client_order_id` = the buy's id plus `-exit`.
- **"STOPPED BUYING":** keep managing open trades, buy nothing, and ask the user.
- **Skip a buy only** if the stock is halted or has agreed to be bought out. Say so in the report.

## Sharing the account

Every buy's `client_order_id` starts with `swing-`. This bot only touches those trades and
their exits, never buys a stock the account already holds or has an order for, and leaves
20% of the whole account in cash as the original bot requires. The original bot must leave
`swing-` trades alone in return.
