"""Turn the public nflverse files into the small JSON files the game reads.

Everything a week's lineup contains is measured only from games played before
that week, so starting the season in Week 5 uses what was known in Week 5.

Standard library only.
"""
import csv
import datetime as dt
import gzip
import io
import json
import math
import time
import urllib.request
from collections import defaultdict
from pathlib import Path

RELEASES = "https://github.com/nflverse/nflverse-data/releases/download"
GAMES_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
CACHE = Path(__file__).parent / "cache"
OUT = Path(__file__).parent / "web" / "data"
SEASON = 2026
FINAL_WEEK = 18
FRESH_SECONDS = 45 * 60

TEAMS = {
    "ARI": ("Arizona", "Cardinals", "NFC West", "#97233F", "#FFB612"),
    "ATL": ("Atlanta", "Falcons", "NFC South", "#A71930", "#A5ACAF"),
    "BAL": ("Baltimore", "Ravens", "AFC North", "#241773", "#C9A227"),
    "BUF": ("Buffalo", "Bills", "AFC East", "#00338D", "#C60C30"),
    "CAR": ("Carolina", "Panthers", "NFC South", "#0085CA", "#101820"),
    "CHI": ("Chicago", "Bears", "NFC North", "#0B162A", "#E64100"),
    "CIN": ("Cincinnati", "Bengals", "AFC North", "#FB4F14", "#000000"),
    "CLE": ("Cleveland", "Browns", "AFC North", "#4A2A12", "#FF3C00"),
    "DAL": ("Dallas", "Cowboys", "NFC East", "#002244", "#B0B7BC"),
    "DEN": ("Denver", "Broncos", "AFC West", "#FB4F14", "#002244"),
    "DET": ("Detroit", "Lions", "NFC North", "#0076B6", "#B0B7BC"),
    "GB": ("Green Bay", "Packers", "NFC North", "#203731", "#FFB612"),
    "HOU": ("Houston", "Texans", "AFC South", "#03202F", "#A71930"),
    "IND": ("Indianapolis", "Colts", "AFC South", "#002C5F", "#A5ACAF"),
    "JAX": ("Jacksonville", "Jaguars", "AFC South", "#006778", "#D7A22A"),
    "KC": ("Kansas City", "Chiefs", "AFC West", "#E31837", "#FFB612"),
    "LA": ("Los Angeles", "Rams", "NFC West", "#003594", "#FFD100"),
    "LAC": ("Los Angeles", "Chargers", "AFC West", "#0080C6", "#FFC20E"),
    "LV": ("Las Vegas", "Raiders", "AFC West", "#111111", "#A5ACAF"),
    "MIA": ("Miami", "Dolphins", "AFC East", "#008E97", "#F58220"),
    "MIN": ("Minnesota", "Vikings", "NFC North", "#4F2683", "#FFC62F"),
    "NE": ("New England", "Patriots", "AFC East", "#002244", "#C60C30"),
    "NO": ("New Orleans", "Saints", "NFC South", "#D3BC8D", "#101820"),
    "NYG": ("New York", "Giants", "NFC East", "#0B2265", "#A71930"),
    "NYJ": ("New York", "Jets", "AFC East", "#115740", "#101820"),
    "PHI": ("Philadelphia", "Eagles", "NFC East", "#004C54", "#A5ACAF"),
    "PIT": ("Pittsburgh", "Steelers", "AFC North", "#101820", "#FFB612"),
    "SEA": ("Seattle", "Seahawks", "NFC West", "#002244", "#69BE28"),
    "SF": ("San Francisco", "49ers", "NFC West", "#AA0000", "#B3995D"),
    "TB": ("Tampa Bay", "Buccaneers", "NFC South", "#B1190E", "#34302B"),
    "TEN": ("Tennessee", "Titans", "AFC South", "#4495D2", "#0C2340"),
    "WAS": ("Washington", "Commanders", "NFC East", "#5A1414", "#FFB612"),
}

# ---------------------------------------------------------------- downloads


def fetch(url, name, max_age, log=print):
    """Return the local path of a download, reusing a recent copy."""
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / name
    if path.exists() and (max_age is None or time.time() - path.stat().st_mtime < max_age):
        return path
    log(f"  downloading {name}")
    tmp = path.with_suffix(path.suffix + ".part")
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "nfl-sim"})
        with urllib.request.urlopen(req, timeout=120) as r, open(tmp, "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        tmp.replace(path)
    except OSError as err:
        tmp.unlink(missing_ok=True)
        if path.exists():
            log(f"  could not refresh {name} ({err}); using the copy from "
                f"{dt.datetime.fromtimestamp(path.stat().st_mtime):%b %d %H:%M}")
        else:
            raise SystemExit(f"Could not download {name}: {err}")
    return path


def rows(path, columns=None):
    """Yield dicts of only the wanted columns; far faster than DictReader here."""
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rb") as raw:
        reader = csv.reader(io.TextIOWrapper(raw, "utf-8", newline=""))
        head = next(reader)
        want = [(c, head.index(c)) for c in (columns or head) if c in head]
        for r in reader:
            yield {c: r[i] for c, i in want}


def num(v, default=0.0):
    try:
        f = float(v)
        return default if math.isnan(f) else f
    except (TypeError, ValueError):
        return default


def integer(v):
    return int(round(num(v)))


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def logit(p):
    p = clamp(p, 1e-4, 1 - 1e-4)
    return math.log(p / (1 - p))


# ---------------------------------------------------------------- positions

OFFENSE = {"QB": "QB", "RB": "RB", "HB": "RB", "FB": "FB", "WR": "WR", "TE": "TE"}
DEFENSE = {"DE": "DL", "DT": "DL", "NT": "DL", "DL": "DL", "EDGE": "DL",
           "LB": "LB", "ILB": "LB", "OLB": "LB", "MLB": "LB",
           "CB": "CB", "DB": "CB", "S": "S", "SS": "S", "FS": "S", "SAF": "S"}
OL_SPOTS = ("LT", "LG", "C", "RG", "RT")

# Expected share of team carries and targets by depth-chart rank, used until a
# player has games of his own.
CARRY_PRIOR = {"RB": [.56, .24, .08, .02], "FB": [.01], "WR": [.012, .012, .008, .004], "TE": [.002], "QB": [.06]}
TARGET_PRIOR = {"RB": [.11, .06, .02, .01], "FB": [.012], "TE": [.16, .055, .02, .005],
                "WR": [.235, .18, .12, .05, .025, .01]}
GROUP_CARRY = {"RB": .87, "FB": .01, "WR": .035, "TE": .005, "QB": .08}
GROUP_TARGET = {"RB": .175, "FB": .01, "WR": .58, "TE": .235}
KEEP = {"RB": 4, "FB": 1, "WR": 6, "TE": 3}
# League rates by position (2026 play-by-play, Weeks 1-15).
CATCH = {"RB": .775, "FB": .74, "TE": .70, "WR": .618}
YPR = {"RB": 7.45, "FB": 7.0, "TE": 10.3, "WR": 13.2}
DEF_SNAP = {1: .74, 2: .30, 3: .10}
#            tackles sack  hit   int    pd   per defensive snap
DEF_RATE = {"DL": (.048, .0085, .021, .0003, .0030),
            "LB": (.092, .0032, .008, .0012, .0040),
            "CB": (.066, .0004, .001, .0026, .0125),
            "S": (.079, .0008, .002, .0026, .0078)}


class Season:
    def __init__(self, log=print, max_age=FRESH_SECONDS):
        self.log = log
        s, p = SEASON, SEASON - 1
        def cur(folder, stem):
            return fetch(f"{RELEASES}/{folder}/{stem}_{s}.csv.gz", f"{stem}_{s}.csv.gz", max_age, log)
        def old(folder, stem):
            return fetch(f"{RELEASES}/{folder}/{stem}_{p}.csv.gz", f"{stem}_{p}.csv.gz", None, log)
        self.f_games = fetch(GAMES_URL, "games.csv", max_age, log)
        self.f_roster = cur("weekly_rosters", "roster_weekly")
        self.f_depth = cur("depth_charts", "depth_charts")
        self.f_inj = cur("injuries", "injuries")
        self.f_stats = {s: cur("stats_player", "stats_player_week"), p: old("stats_player", "stats_player_week")}
        self.f_snaps = {s: cur("snap_counts", "snap_counts"), p: old("snap_counts", "snap_counts")}
        self.f_pbp = cur("pbp", "play_by_play")
        self.players = {}      # gsis id -> [name, position, jersey]
        self.index = {}        # gsis id -> output position in players.json
        self.order = []

    # ---- loading

    def load(self):
        self.load_games()
        self.load_rosters()
        self.load_injuries()
        self.load_stats()
        self.load_pbp()
        self.load_depth()
        self.rate_teams()

    def load_games(self):
        self.games = [g for g in rows(self.f_games) if g["season"] == str(SEASON)]
        for g in self.games:
            g["wk"] = int(g["week"])
        self.games.sort(key=lambda g: (g["wk"], g["gameday"], g["gametime"], g["game_id"]))
        self.team_game = {}
        for g in self.games:
            self.team_game[g["home_team"], g["wk"]] = g
            self.team_game[g["away_team"], g["wk"]] = g
        done = [g for g in self.games if g["home_score"] != ""]
        self.last_final_week = max((g["wk"] for g in done), default=0)

    def load_rosters(self):
        self.status = defaultdict(dict)   # (week, team) -> gsis -> status
        self.pos = {}
        self.pfr = {}
        cols = ["week", "team", "position", "depth_chart_position", "jersey_number", "status", "full_name",
                "gsis_id", "pfr_id", "game_type"]
        seen = {}
        for r in rows(self.f_roster, cols):
            pid = r["gsis_id"]
            if not pid or r["game_type"] not in ("REG", ""):
                continue
            wk = int(r["week"])
            self.status[wk, r["team"]][pid] = r["status"]
            if r["pfr_id"]:
                self.pfr[r["pfr_id"]] = pid
            if wk >= seen.get(pid, 0):
                seen[pid] = wk
                fine = r["depth_chart_position"] or r["position"]
                self.pos[pid] = fine if (fine in OFFENSE or fine in DEFENSE) else r["position"]
                self.players[pid] = [r["full_name"], self.pos[pid], integer(r["jersey_number"])]
        self.roster_week = max(w for w, _ in self.status)

    def load_injuries(self):
        self.injuries = defaultdict(dict)
        for r in rows(self.f_inj):
            if r["report_status"]:
                self.injuries[int(r["week"]), r["team"]][r["gsis_id"]] = (
                    r["report_status"], r["report_primary_injury"])

    def load_stats(self):
        """Per-player game lines, plus snaps, keyed for as-of-week averages."""
        self.stats = {}
        self.history = defaultdict(list)       # gsis -> list of game dicts
        self.team_tot = defaultdict(lambda: defaultdict(float))
        for season in (SEASON - 1, SEASON):
            snaps = {}
            for r in rows(self.f_snaps[season]):
                pid = self.pfr.get(r["pfr_player_id"])
                if pid and r["game_type"] == "REG":
                    snaps[int(r["week"]), pid] = (num(r["offense_pct"]), num(r["defense_pct"]),
                                                  num(r["offense_snaps"]), num(r["defense_snaps"]), r["team"])
            seen = set()
            for r in rows(self.f_stats[season]):
                if r["season_type"] != "REG" or not r["player_id"]:
                    continue
                wk, pid = int(r["week"]), r["player_id"]
                seen.add((wk, pid))
                sn = snaps.get((wk, pid), (0, 0, 0, 0, r["team"]))
                g = {"s": season, "w": wk, "t": r["team"], "op": sn[0], "dp": sn[1], "on": sn[2], "dn": sn[3], "r": r}
                self.history[pid].append(g)
                self.stats[season, wk, pid] = r
                tt = self.team_tot[season, wk, r["team"]]
                pos = OFFENSE.get(r["position"], "")
                car, tgt = num(r["carries"]), num(r["targets"])
                if pos == "QB":
                    g["qr"] = car
                    car = max(0.0, car - 1.0) * .45
                g["car"], g["tgt"] = car, tgt
                tt["car"] += car
                tt["tgt"] += tgt
                tt["c:" + pos] += car
                tt["t:" + pos] += tgt
                tt["att"] += num(r["attempts"])
                tt["sacked"] += num(r["sacks_suffered"])
                tt["dsack"] += num(r["def_sacks"])
                tt["dint"] += num(r["def_interceptions"])
                tt["pen"] += num(r["penalties"])
                self.team_tot[season, wk, r["opponent_team"]]["oppdb"] += num(r["attempts"]) + num(r["sacks_suffered"])
            for (wk, pid), sn in snaps.items():
                if (wk, pid) not in seen and sn[2] + sn[3] > 0:
                    self.history[pid].append({"s": season, "w": wk, "t": sn[4], "op": sn[0], "dp": sn[1],
                                              "on": sn[2], "dn": sn[3], "r": None, "car": 0.0, "tgt": 0.0})
        for h in self.history.values():
            h.sort(key=lambda g: (g["s"], g["w"]))

    PBP = ("game_id week play_id qtr time posteam defteam play_type down ydstogo yardline_100 yards_gained "
           "qb_dropback qb_scramble qb_kneel sack complete_pass touchdown td_team td_player_id field_goal_result "
           "kick_distance extra_point_result two_point_conv_result two_point_attempt safety defensive_two_point_conv "
           "total_home_score total_away_score home_team away_team passer_player_id receiver_player_id "
           "rusher_player_id kicker_player_id punt_returner_player_id kickoff_returner_player_id "
           "interception interception_player_id fumble_lost return_yards score_differential half_seconds_remaining "
           "first_down_rush first_down_pass first_down_penalty third_down_converted third_down_failed "
           "fourth_down_converted fourth_down_failed fixed_drive fixed_drive_result drive_play_count "
           "drive_time_of_possession drive_inside20 drive_quarter_start drive_game_clock_start "
           "drive_start_yard_line penalty penalty_team penalty_yards sp passing_yards rushing_yards "
           "receiving_yards blocked_player_id game_type season_type").split()

    def load_pbp(self):
        self.plays = defaultdict(list)
        for r in rows(self.f_pbp, self.PBP):
            if r["season_type"] == "REG":
                self.plays[r["game_id"]].append(r)
        self.scr = defaultdict(float)          # (week, passer) -> scrambles
        self.dropbacks = defaultdict(float)
        self.neutral = defaultdict(lambda: [0.0, 0.0])
        started = {}                           # (game, team) -> first quarterback to drop back
        for plays in self.plays.values():
            for p in plays:
                wk = int(p["week"])
                if num(p["qb_dropback"]) == 1:
                    who = p["passer_player_id"] or p["rusher_player_id"]
                    self.dropbacks[wk, who] += 1
                    if self.pos.get(who) == "QB":
                        started.setdefault((p["game_id"], p["posteam"]), who)
                    if num(p["qb_scramble"]) == 1:
                        self.scr[wk, p["rusher_player_id"]] += 1
                if (p["play_type"] in ("run", "pass") and p["down"] in ("1", "2", "1.0", "2.0")
                        and abs(num(p["score_differential"])) <= 8 and num(p["half_seconds_remaining"]) > 120):
                    cell = self.neutral[wk, p["posteam"]]
                    cell[0] += num(p["qb_dropback"])
                    cell[1] += 1
        # The schedule sometimes names a starter who never played, so finished games go by the plays.
        for g in self.games:
            for side in ("home", "away"):
                g[side + "_qb_id"] = started.get((g["game_id"], g[side + "_team"]), g[side + "_qb_id"])
        tot = [sum(c[i] for c in self.neutral.values()) for i in (0, 1)]
        self.league_pass = tot[0] / tot[1] if tot[1] else .53

    def load_depth(self):
        """Keep the last depth chart posted before each team's game that week."""
        week_dates = {}
        for wk in range(1, FINAL_WEEK + 1):
            days = [g["gameday"] for g in self.games if g["wk"] == wk]
            week_dates[wk] = min(days) if days else "9999"
        want = {}
        posted = defaultdict(set)
        with gzip.open(self.f_depth, "rt", encoding="utf-8") as f:
            next(f)
            for line in f:
                a = line.index(",")
                posted[line[a + 1:line.index(",", a + 1)]].add(line[:a])
        chosen = defaultdict(set)
        for team in TEAMS:
            stamps = sorted(posted.get(team, ()))
            for wk in range(1, FINAL_WEEK + 1):
                g = self.team_game.get((team, wk))
                cutoff = (g["gameday"] if g else week_dates[wk]) + "T23:59:59Z"
                ok = [s for s in stamps if s <= cutoff]
                if ok:
                    want[team, wk] = ok[-1]
                    chosen[team].add(ok[-1])
        charts = defaultdict(list)
        with gzip.open(self.f_depth, "rt", encoding="utf-8", newline="") as f:
            reader = csv.reader(f)
            head = next(reader)
            it, ig, ia, isl, ir = (head.index(c) for c in ("team", "gsis_id", "pos_abb", "pos_slot", "pos_rank"))
            for r in reader:
                if r[0] in chosen.get(r[it], ()):
                    charts[r[it], r[0]].append((r[ia], integer(r[isl]), integer(r[ir]), r[ig]))
        self.depth = {key: sorted(charts[key[0], stamp], key=lambda x: (x[2], x[1]))
                      for key, stamp in want.items()}
        self.depth_stamp = max(want.values(), default="")

    # ---- team strength from the betting lines

    def rate_teams(self):
        """Points above average on offense and defense, read off spreads and totals.

        Lines near a week count most, so a quarterback change shows up quickly.
        """
        names = list(TEAMS)
        at = {t: i for i, t in enumerate(names)}
        n = len(names)
        lined = [g for g in self.games if g["spread_line"] != "" and g["total_line"] != ""]
        self.rating, self.league = {}, {}
        for wk in range(1, FINAL_WEEK + 1):
            size = 2 * n + 2                         # offense, defense, average, home edge
            A = [[0.0] * size for _ in range(size)]
            b = [0.0] * size
            for i in range(2 * n):
                A[i][i] += .12
            A[-1][-1] += 6
            b[-1] += 6 * 1.6
            for g in lined:
                w = .72 ** abs(g["wk"] - wk)
                s, t = num(g["spread_line"]), num(g["total_line"])
                h, a = at[g["home_team"]], at[g["away_team"]]
                hf = 0 if g["location"] == "Neutral" else .5
                for off, dfn, pts, edge in ((h, a, (t + s) / 2, hf), (a, h, (t - s) / 2, -hf)):
                    terms = ((off, 1.0), (n + dfn, -1.0), (2 * n, 1.0), (2 * n + 1, edge))
                    for i, x in terms:
                        b[i] += w * x * pts
                        for j, y in terms:
                            A[i][j] += w * x * y
            x = solve(A, b)
            self.league[wk] = (round(x[2 * n], 2), round(x[2 * n + 1], 2))
            for t in names:
                self.rating[t, wk] = (round(x[at[t]], 2), round(x[n + at[t]], 2))

    # ---- as-of-week measures

    def past(self, pid, wk):
        """(weight, game) pairs from before this week, newest counting most."""
        out = []
        for g in self.history.get(pid, ()):
            if g["s"] == SEASON:
                if g["w"] < wk:
                    out.append((.88 ** (wk - 1 - g["w"]), g))
            else:
                out.append((.88 ** (wk - 1) * .45 * .96 ** (18 - g["w"]), g))
        return out

    def sums(self, pid, wk, *cols):
        total = [0.0] * len(cols)
        for g in self.history.get(pid, ()):
            if g["r"] and (g["s"] < SEASON or g["w"] < wk):
                w = .6 if g["s"] < SEASON else 1.0
                for i, c in enumerate(cols):
                    total[i] += w * num(g["r"].get(c))
        return total

    def team_past(self, team, wk):
        for (s, w, t), tot in self.team_tot.items():
            if t == team:
                if s == SEASON and w < wk:
                    yield .92 ** (wk - 1 - w), tot
                elif s < SEASON:
                    yield .92 ** (wk - 1) * .35 * .96 ** (18 - w), tot

    def roster_wk(self, team, wk):
        """Latest week with a roster for this team; byes and future weeks look back."""
        return next((w for w in range(min(wk, self.roster_week), 0, -1) if (w, team) in self.status), 1)

    def active(self, team, wk):
        rw = self.roster_wk(team, wk)
        status = self.status.get((rw, team), {})
        hurt = self.injuries.get((rw, team), {})
        return {p for p, s in status.items()
                if s == "ACT" and hurt.get(p, ("",))[0] not in ("Out", "Doubtful")}

    def ranks(self, team, wk, ids, slots):
        """Depth-chart order of the healthy players at a position."""
        order = [pid for spot, _, _, pid in self.depth.get((team, wk), ()) if spot in slots and pid in ids]
        order = list(dict.fromkeys(order))
        rest = sorted(ids - set(order), key=lambda p: -sum(w * (g["op"] + g["dp"]) for w, g in self.past(p, wk)))
        return order + rest

    def lineup(self, team, wk):
        act = self.active(team, wk)
        group = defaultdict(set)
        for p in act:
            pos = self.pos.get(p, "")
            if pos in OFFENSE:
                group[OFFENSE[pos]].add(p)
            elif pos in DEFENSE:
                group[DEFENSE[pos]].add(p)
            else:
                group[pos].add(p)

        # Quarterback: whoever started, or for a game to come the top healthy name on the depth chart.
        # The schedule names starters for coming games too, but the chart has been right more often.
        g = self.team_game.get((team, wk))
        qb = None
        if g and g["home_score"] != "":
            qb = g["home_qb_id"] if g["home_team"] == team else g["away_qb_id"]
        if not qb:
            qb = next((pid for spot, _, _, pid in self.depth.get((team, wk), ()) if spot == "QB" and pid in act), None)
        if not qb:
            for w in range(wk, 0, -1):
                g2 = self.team_game.get((team, w))
                q = g2 and (g2["home_qb_id"] if g2["home_team"] == team else g2["away_qb_id"])
                if q and q in act:
                    qb = q
                    break
        if not qb or qb not in self.players:
            qb = (self.ranks(team, wk, group["QB"], {"QB"}) or [None])[0]

        tp = list(self.team_past(team, wk))
        def share(key, base, prior, k):
            top = sum(w * t[key] for w, t in tp) + k * prior * 30
            return top / (sum(w * t[base] for w, t in tp) + k * 30)

        # usage: team's split between positions, then players within a position
        skill = []
        for pos in ("RB", "FB", "WR", "TE"):
            order = self.ranks(team, wk, group[pos], {"RB", "FB"} if pos in ("RB", "FB") else {pos})
            gc = share("c:" + pos, "car", GROUP_CARRY[pos], 2) if order else 0
            gt = share("t:" + pos, "tgt", GROUP_TARGET[pos], 2) if order else 0
            est = []
            for i, pid in enumerate(order):
                cp, tpz = CARRY_PRIOR[pos], TARGET_PRIOR[pos]
                k = 1.1
                c, t, sw = k * cp[min(i, len(cp) - 1)], k * tpz[min(i, len(tpz) - 1)], k
                for w, gm in self.past(pid, wk):
                    if gm["op"] <= 0 and gm["car"] + gm["tgt"] == 0:
                        continue
                    if gm["t"] != team:
                        w *= .5
                    tot = self.team_tot[gm["s"], gm["w"], gm["t"]]
                    w *= .35 + .65 * min(1, gm["op"] / .35)
                    c += w * gm["car"] / max(tot["car"], 12)
                    t += w * gm["tgt"] / max(tot["tgt"], 15)
                    sw += w
                est.append((pid, c / sw, t / sw))
            est.sort(key=lambda e: -(e[1] + e[2]))
            est = est[:KEEP[pos]]
            sc, st = sum(e[1] for e in est) or 1, sum(e[2] for e in est) or 1
            for pid, c, t in est:
                skill.append([pid, pos, gc * c / sc, gt * t / st])
        # designed quarterback runs
        qc = sum(w * gm["car"] for w, gm in self.past(qb, wk)) if qb else 0
        qw = sum(w for w, gm in self.past(qb, wk) if gm["op"] > .3) if qb else 0
        qcar = (qc + 1.6 * 1.5) / (qw + 1.5) / 25.5
        ct, tt = sum(s[2] for s in skill) or 1, sum(s[3] for s in skill) or 1
        out_skill = []
        for pid, pos, c, t in skill:
            car, ry, rec, tgt, ryd = self.sums(pid, wk, "carries", "rushing_yards", "receptions", "targets",
                                               "receiving_yards")
            ypc = (ry + 110 * 4.25) / (car + 110) / 4.25
            cr = (rec + 45 * CATCH[pos]) / (tgt + 45)
            ypr = (ryd + 28 * YPR[pos]) / (rec + 28) / YPR[pos]
            out_skill.append([self.pid(pid), pos, r3(c / ct * (1 - qcar)), r3(t / tt), r3(clamp(ypc, .75, 1.3)),
                              r3(clamp(logit(cr) - logit(CATCH[pos]), -.6, .6)), r3(clamp(ypr, .72, 1.4))])
        out_skill = [s for s in out_skill if s[2] >= .004 or s[3] >= .004]

        return {
            "t": team, "w": wk,
            "qb": self.quarterback(qb, wk, qcar),
            "sk": out_skill,
            "df": self.defenders(team, wk, group),
            "k": self.kicker(team, wk, group["K"]),
            "p": self.punter(team, wk, group["P"]),
            "kr": self.returners(team, wk, act, "kickoff_returns", "KR", 2),
            "pr": self.returners(team, wk, act, "punt_returns", "PR", 1),
            "st": self.style(team, wk),
            "r": list(self.rating[team, wk]),
            "s": self.starters(team, wk, act, qb),
            "o": self.absences(team, wk),
        }

    def quarterback(self, qb, wk, qcar):
        cmp_, att, yds, ints, sk, car, ry = self.sums(
            qb, wk, "completions", "attempts", "passing_yards", "passing_interceptions", "sacks_suffered",
            "carries", "rushing_yards")
        db = att + sk
        cp = (cmp_ + 170 * .635) / (att + 170)
        ypc = (yds + 110 * 11.2) / (cmp_ + 110)
        sr = (sk + 220 * .066) / (db + 220)
        ir = (ints + 420 * .0225) / (att + 420)
        scr, sdb = 0.0, 0.0
        for w in range(1, wk):
            scr += self.scr.get((w, qb), 0)
            sdb += self.dropbacks.get((w, qb), 0)
        old = [g for g in self.history.get(qb, ()) if g["s"] < SEASON]
        old_db = sum(num(g["r"]["attempts"]) + num(g["r"]["sacks_suffered"]) for g in old if g["r"]) * .5
        old_scr = sum(max(0, g.get("qr", 0) - 1) * .55 for g in old if g["r"]) * .5
        sc = (scr + old_scr + 110 * .049) / (sdb + old_db + 110)
        ypr = (ry + 40 * 4.6) / (car + 40) / 4.6
        return [self.pid(qb), r3(logit(cp) - logit(.642)), r3(clamp(ypc / 11.26, .85, 1.18)),
                r3(clamp(sr / .0658, .5, 1.9)), r3(clamp(ir / .023, .6, 1.6)), r3(clamp(sc, .008, .13)),
                r3(clamp(qcar, .015, .24)), r3(clamp(ypr, .75, 1.35))]

    def style(self, team, wk):
        """Pass lean (log-odds), and how often the defense gets sacks and picks."""
        d = n = 0.0
        for w in range(1, wk):
            c = self.neutral.get((w, team))
            if c:
                d += c[0]
                n += c[1]
        lean = logit((d + 90 * self.league_pass) / (n + 90)) - logit(self.league_pass)
        sack = ints = opp = pen = games = 0.0
        for w, t in self.team_past(team, wk):
            sack += w * t["dsack"]
            ints += w * t["dint"]
            opp += w * t["oppdb"]
            pen += w * t["pen"]
            games += w
        sk = (sack + 230 * .066) / (opp + 230) / .066
        it = (ints + 420 * .021) / (opp + 420) / .021
        pn = (pen + 6 * 6.6) / (games + 6) / 6.6
        return [r3(clamp(lean, -.7, .7)), r3(clamp(sk, .6, 1.6)), r3(clamp(it, .6, 1.6)), r3(clamp(pn, .75, 1.3))]

    def defenders(self, team, wk, group):
        slots = {"DL": {"LDE", "RDE", "LDT", "RDT", "NT", "WLB", "SLB"}, "LB": {"WLB", "MLB", "SLB", "LILB", "RILB"},
                 "CB": {"LCB", "RCB", "NB"}, "S": {"SS", "FS", "NB"}}
        rank = {}
        for spot, _, r, pid in self.depth.get((team, wk), ()):
            if pid not in rank and any(spot in s for s in slots.values()):
                rank[pid] = r
        # move backups up when the man ahead of them is out
        by_spot = defaultdict(list)
        for spot, _, r, pid in self.depth.get((team, wk), ()):
            by_spot[spot].append(pid)
        out = []
        for g, ids in ((g, group[g]) for g in ("DL", "LB", "CB", "S")):
            for pid in ids:
                r = rank.get(pid, 4)
                for spot, chain in by_spot.items():
                    if pid in chain:
                        r = min(r, 1 + sum(1 for q in chain[:chain.index(pid)] if q in ids))
                snap, sw = 1.4 * DEF_SNAP.get(r, .05), 1.4
                n = [0.0] * 5
                sn = 0.0
                for w, gm in self.past(pid, wk):
                    if gm["dn"] <= 0:
                        continue
                    ww = w * (.5 if gm["t"] != team else 1)
                    snap += ww * gm["dp"]
                    sw += ww
                for gm in self.history.get(pid, ()):
                    if gm["s"] < SEASON or gm["w"] < wk:
                        k = .6 if gm["s"] < SEASON else 1.0
                        sn += k * gm["dn"]
                        if gm["r"]:
                            q = gm["r"]
                            v = (num(q["def_tackles_solo"]) + .5 * (num(q["def_tackles_with_assist"])
                                 + num(q["def_tackle_assists"])), num(q["def_sacks"]), num(q["def_qb_hits"]),
                                 num(q["def_interceptions"]), num(q["def_pass_defended"]))
                            n = [a + k * b for a, b in zip(n, v)]
                snap /= sw
                k = (220, 420, 350, 900, 450)
                rates = [(n[i] + k[i] * DEF_RATE[g][i]) / (sn + k[i]) * snap for i in range(5)]
                out.append([pid, g, snap] + rates)
        out.sort(key=lambda d: -d[2])
        out = out[:21]
        for d in out:
            d[3] **= 1.35            # tackles pile up on the best tacklers more than averages suggest
        # weights only: scale each column to sum to 1000
        tot = [sum(d[i] for d in out) or 1 for i in range(3, 8)]
        return [[self.pid(d[0]), d[1], round(d[2] * 100)] + [round(1000 * d[i + 3] / tot[i]) for i in range(5)]
                for d in out]

    def pick_specialist(self, team, wk, ids, col, slots):
        if not ids:
            for w in range(wk, 0, -1):                 # a sub signed that week may be missing
                for pid, s in self.status.get((self.roster_wk(team, w), team), {}).items():
                    if self.pos.get(pid) == next(iter(slots)) and s in ("ACT", "DEV"):
                        return pid
            return None
        order = self.ranks(team, wk, ids, slots)
        return max(order, key=lambda p: (sum(w * num(g["r"][col]) for w, g in self.past(p, wk)
                                             if g["r"] and g["t"] == team), -order.index(p)))

    def kicker(self, team, wk, ids):
        pid = self.pick_specialist(team, wk, ids, "pat_att", {"K", "PK"})
        if not pid:
            return None
        made = exp = 0.0
        for g in self.history.get(pid, ()):
            r = g["r"]
            if r and (g["s"] < SEASON or g["w"] < wk):
                made += num(r["fg_made"])
                for lo, p in (("0_19", .99), ("20_29", .98), ("30_39", .95), ("40_49", .81), ("50_59", .71), ("60_", .35)):
                    exp += p * (num(r["fg_made_" + lo]) + num(r["fg_missed_" + lo]))
                exp += .8 * num(r["fg_blocked"])
        return [self.pid(pid), r3(clamp((made + 30) / (exp + 30), .85, 1.12))]

    def punter(self, team, wk, ids):
        pid = self.pick_specialist(team, wk, ids, "pt_att", {"P"})
        if not pid:
            return None
        n, y = self.sums(pid, wk, "pt_att", "pt_yards")
        return [self.pid(pid), r3(clamp((y + 45 * 47.6) / (n + 45) / 47.6, .9, 1.1))]

    def returners(self, team, wk, act, col, slot, keep):
        order = [pid for spot, _, _, pid in self.depth.get((team, wk), ()) if spot == slot and pid in act]
        score = defaultdict(float)
        for i, pid in enumerate(dict.fromkeys(order)):
            score[pid] += (1.2, .4, .1)[min(i, 2)]
        for pid in act:
            for w, g in self.past(pid, wk):
                if g["r"] and g["t"] == team and num(g["r"][col]):
                    score[pid] += w * w * num(g["r"][col])
        best = sorted(score.items(), key=lambda x: -x[1])[:keep]
        if not best:
            pool = [p for p in act if self.pos.get(p) in ("WR", "RB", "CB")]
            best = [(pool[0], 1.0)] if pool else []
        tot = sum(v for _, v in best) or 1
        return [[self.pid(p), r3(v / tot)] for p, v in best]

    def starters(self, team, wk, act, qb):
        chart = self.depth.get((team, wk), ())
        used, out = set(), []
        def take(label, spots, count=1):
            got = 0
            for spot, _, _, pid in chart:
                if got == count:
                    break
                if spot in spots and pid in act and pid not in used:
                    used.add(pid)
                    out.append([label, self.pid(pid)])
                    got += 1
        if qb:
            used.add(qb)
            out.append(["QB", self.pid(qb)])
        take("RB", {"RB"})
        take("WR", {"WR"}, 3)
        take("TE", {"TE"})
        for spot in OL_SPOTS:
            take(spot, {spot})
        offense = len(out)
        for spot in ("LDE", "LDT", "NT", "RDT", "RDE", "WLB", "LILB", "MLB", "RILB", "SLB", "LCB", "RCB", "NB", "SS", "FS"):
            if any(s == spot for s, *_ in chart):
                take({"LILB": "ILB", "RILB": "ILB", "LCB": "CB", "RCB": "CB"}.get(spot, spot), {spot})
        return [offense, out]

    def absences(self, team, wk):
        """Players ruled out, plus regulars on injured reserve."""
        rw = self.roster_wk(team, wk)
        out = []
        for pid, (status, why) in self.injuries.get((rw, team), {}).items():
            if status in ("Out", "Doubtful") and pid in self.players:
                out.append((-self.regular(pid, rw), [self.pid(pid), status, why]))
        listed = {o[1][0] for o in out}
        for pid, s in self.status.get((rw, team), {}).items():
            if s == "RES" and self.regular(pid, rw) >= .5 and self.pid(pid) not in listed:
                out.append((-self.regular(pid, rw), [self.pid(pid), "Reserve", ""]))
        return [o[1] for o in sorted(out, key=lambda o: (o[0], o[1][0]))][:12]

    def regular(self, pid, wk):
        """Best recent snap share, to tell regulars from depth players."""
        v = sorted((max(g["op"], g["dp"]) for _, g in self.past(pid, wk)), reverse=True)[:6]
        return sum(v) / 6

    def pid(self, gsis):
        if gsis not in self.index:
            self.index[gsis] = len(self.order)
            self.order.append(gsis)
        return self.index[gsis]

    # ---- real box scores

    def real_game(self, g):
        gid, wk = g["game_id"], g["wk"]
        plays = self.plays.get(gid)
        if not plays:
            return None
        home, away = g["home_team"], g["away_team"]
        nm = lambda p: self.players.get(p, ["Unknown"])[0]
        longs = defaultdict(int)
        quarter = {}
        scoring, drives, order = [], {}, []
        team = {t: defaultdict(float) for t in (home, away)}
        prev = (0, 0)
        for p in plays:
            q, h, a = integer(p["qtr"]), integer(p["total_home_score"]), integer(p["total_away_score"])
            quarter[q] = (a, h)
            pos = p["posteam"]
            if p["complete_pass"].startswith("1"):
                y = integer(p["yards_gained"])
                longs["p", p["passer_player_id"]] = max(longs["p", p["passer_player_id"]], y)
                longs["c", p["receiver_player_id"]] = max(longs["c", p["receiver_player_id"]], y)
            elif p["play_type"] == "run":
                k = "r", p["rusher_player_id"]
                longs[k] = max(longs[k], integer(p["yards_gained"]))
            elif p["play_type"] in ("kickoff", "punt"):
                k = ("k", p["kickoff_returner_player_id"]) if p["play_type"] == "kickoff" else ("u", p["punt_returner_player_id"])
                longs[k] = max(longs[k], integer(p["return_yards"]))
                if k[1] and p["td_player_id"] == k[1]:
                    longs[k[0] + "td", k[1]] += 1
            if pos in team and p["two_point_attempt"][:1] != "1":
                t = team[pos]
                for c in ("first_down_rush", "first_down_pass", "first_down_penalty", "third_down_converted",
                          "third_down_failed", "fourth_down_converted", "fourth_down_failed"):
                    t[c] += num(p[c])
                if p["play_type"] in ("run", "pass", "qb_kneel", "qb_spike"):
                    t["plays"] += 1
            d = p["fixed_drive"]
            if d and pos in team and p["play_type"] not in ("kickoff", "") and d not in drives:
                drives[d] = p
                order.append(d)
            if (a, h) != prev:
                self.score_line(scoring, p, prev, (a, h), away, home, nm)
                prev = (a, h)
        line, last = [], (0, 0)
        for q in sorted(quarter):
            line.append([quarter[q][0] - last[0], quarter[q][1] - last[1]])
            last = quarter[q]
        dr = []
        for d in order:
            p = drives[d]
            pos = p["posteam"]
            top = p["drive_time_of_possession"] or "0:00"
            m, s = (top.split(":") + ["0"])[:2]
            secs = integer(m) * 60 + integer(s)
            team[pos]["top"] += secs
            if num(p["drive_inside20"]):
                team[pos]["rz"] += 1
                team[pos]["rztd"] += p["fixed_drive_result"] == "Touchdown"
            yards = sum(integer(x["yards_gained"]) for x in plays
                        if x["fixed_drive"] == d and x["play_type"] in ("run", "pass", "qb_kneel"))
            dr.append([1 if pos == home else 0, integer(p["drive_quarter_start"]), clock_text(p["drive_game_clock_start"]),
                       p["drive_start_yard_line"], integer(p["drive_play_count"]), yards, secs, p["fixed_drive_result"]])
        box = {"g": gid, "q": line, "sc": scoring, "dr": dr}
        for side, t in (("a", away), ("h", home)):
            box[side] = self.real_box(t, wk, longs, team[t])
        return box

    def score_line(self, out, p, before, after, away, home, nm):
        da, dh = after[0] - before[0], after[1] - before[1]
        who = home if dh > 0 else away
        q, clock = integer(p["qtr"]), clock_text(p["time"])
        if p["touchdown"][:1] == "1":
            y = integer(p["yards_gained"])
            if p["td_team"] == p["posteam"] and p["complete_pass"][:1] == "1":
                txt = f"{nm(p['td_player_id'])} {y} yd pass from {nm(p['passer_player_id'])}"
            elif p["td_team"] == p["posteam"] and p["play_type"] == "run":
                txt = f"{nm(p['td_player_id'])} {y} yd run"
            else:
                kind = ("interception return" if p["interception"][:1] == "1" else
                        "kickoff return" if p["play_type"] == "kickoff" else
                        "punt return" if p["play_type"] == "punt" else "return")
                ry = integer(p["return_yards"])
                txt = f"{nm(p['td_player_id'])} {f'{ry} yd ' if ry and kind != 'return' else ''}{kind}"
            out.append([q, clock, 1 if who == home else 0, "TD", txt, after[0], after[1]])
        elif p["field_goal_result"] == "made":
            out.append([q, clock, 1 if who == home else 0, "FG",
                        f"{nm(p['kicker_player_id'])} {integer(p['kick_distance'])} yd field goal", after[0], after[1]])
        elif p["safety"][:1] == "1":
            out.append([q, clock, 1 if who == home else 0, "SF", "Safety", after[0], after[1]])
        elif out:
            if p["extra_point_result"] == "good":
                note = f"{nm(p['kicker_player_id'])} kick"
            elif p["two_point_conv_result"] == "success":
                if p["receiver_player_id"]:
                    note = f"{nm(p['passer_player_id'])} pass to {nm(p['receiver_player_id'])} for two"
                else:
                    note = f"{nm(p['rusher_player_id'])} run for two"
            else:
                note = "two-point return"
            out[-1][4] += f" ({note})"
            out[-1][5:] = [after[0], after[1]]

    def real_box(self, team, wk, longs, tt):
        B = {k: [] for k in ("pa", "ru", "rc", "fu", "df", "ki", "pu", "kr", "pr")}
        T = defaultdict(float)
        for (s, w, pid), r in self.stats.items():
            if s != SEASON or w != wk or r["team"] != team:
                continue
            n = lambda c: integer(r[c])
            if pid not in self.players:
                self.players[pid] = [r["player_display_name"], r["position"], 0]
            i = self.pid(pid)
            if n("attempts") or n("sacks_suffered"):
                B["pa"].append([i, n("completions"), n("attempts"), n("passing_yards"), n("passing_tds"),
                                n("passing_interceptions"), n("sacks_suffered"), abs(n("sack_yards_lost")), longs["p", pid]])
            if n("carries"):
                B["ru"].append([i, n("carries"), n("rushing_yards"), n("rushing_tds"), longs["r", pid]])
            if n("targets") or n("receptions"):
                B["rc"].append([i, n("receptions"), n("targets"), n("receiving_yards"), n("receiving_tds"), longs["c", pid]])
            if n("fumbles_total"):
                B["fu"].append([i, n("fumbles_total"), n("fumbles_lost_total")])
            solo, ast = n("def_tackles_solo") + n("def_tackles_with_assist"), n("def_tackle_assists")
            d = [solo + ast, solo, num(r["def_sacks"]), n("def_tackles_for_loss"), n("def_qb_hits"), n("def_pass_defended"),
                 n("def_interceptions"), n("def_interception_yards"), n("def_fumbles_forced"), n("fumble_recovery_opp"), n("def_tds")]
            if any(d) and self.pos.get(pid) not in ("QB",):
                B["df"].append([i] + [int(x) if x == int(x) else x for x in d])
            if n("fg_att") or n("pat_att"):
                B["ki"].append([i, n("fg_made"), n("fg_att"), n("fg_long"), n("pat_made"), n("pat_att")])
            if n("pt_att"):
                B["pu"].append([i, n("pt_att"), n("pt_yards"), n("pt_long"), n("pt_inside_20"), n("pt_touchback")])
            if n("kickoff_returns"):
                B["kr"].append([i, n("kickoff_returns"), n("kickoff_return_yards"), longs["k", pid], longs["ktd", pid]])
            if n("punt_returns"):
                B["pr"].append([i, n("punt_returns"), n("punt_return_yards"), longs["u", pid], longs["utd", pid]])
            for c in ("passing_yards", "sack_yards_lost", "sacks_suffered", "rushing_yards", "penalties", "penalty_yards",
                      "passing_interceptions", "fumbles_lost_total"):
                T[c] += num(r[c])
        B["pa"].sort(key=lambda x: -x[2])
        B["ru"].sort(key=lambda x: (-x[1], -x[2]))
        B["rc"].sort(key=lambda x: (-x[3], -x[1]))
        B["df"].sort(key=lambda x: (-x[1], -x[2]))
        ry, sy = int(T["rushing_yards"]), abs(int(T["sack_yards_lost"]))
        # first downs by rush/pass/penalty, 3rd and 4th downs, plays, net passing, rushing, sacks taken,
        # penalties, turnovers, red-zone touchdowns and trips, seconds of possession (same order as engine.js)
        B["tm"] = [int(tt["first_down_rush"]), int(tt["first_down_pass"]), int(tt["first_down_penalty"]),
                   int(tt["third_down_converted"]), int(tt["third_down_converted"] + tt["third_down_failed"]),
                   int(tt["fourth_down_converted"]), int(tt["fourth_down_converted"] + tt["fourth_down_failed"]),
                   int(tt["plays"]), int(T["passing_yards"]) - sy, ry, int(T["sacks_suffered"]), sy,
                   int(T["penalties"]), int(T["penalty_yards"]),
                   int(T["passing_interceptions"] + T["fumbles_lost_total"]), int(tt["rztd"]), int(tt["rz"]), int(tt["top"])]
        return B

    # ---- output

    def write(self, out=OUT):
        out.mkdir(parents=True, exist_ok=True)
        lineups, missing = [], []
        for team in TEAMS:
            for wk in range(1, FINAL_WEEK + 1):
                lu = self.lineup(team, wk)
                if not (lu["qb"] and lu["k"] and lu["p"] and lu["df"] and lu["sk"]):
                    missing.append(f"{team} week {wk}")
                lineups.append(lu)
        if missing:
            raise SystemExit("Incomplete lineups: " + ", ".join(missing))
        boxes = []
        games = []
        for g in self.games:
            done = g["home_score"] != ""
            box = self.real_game(g) if done else None
            if box:
                boxes.append(box)
            games.append({
                "id": g["game_id"], "w": g["wk"], "d": g["gameday"], "tm": g["gametime"], "a": g["away_team"],
                "h": g["home_team"], "n": int(g["location"] == "Neutral"), "v": g["stadium"],
                "sp": num(g["spread_line"], None), "to": num(g["total_line"], None),
                "f": [integer(g["away_score"]), integer(g["home_score"]), int(g["overtime"] == "1")] if done else None,
                "b": int(box is not None)})
        players = [self.players.get(p, ["Unknown", "", 0]) for p in self.order]
        teams = [{"id": k, "city": v[0], "name": v[1], "div": v[2], "c": v[3], "c2": v[4]} for k, v in TEAMS.items()]
        stamp = max(f.stat().st_mtime for f in (self.f_games, self.f_roster, self.f_inj))
        meta = [{"season": SEASON, "built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                 "fetched": dt.datetime.fromtimestamp(stamp, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                 "depth": self.depth_stamp, "rosterWeek": self.roster_week,
                 "league": [self.league[w] for w in range(1, FINAL_WEEK + 1)]}]
        for name, data in (("teams", teams), ("games", games), ("players", players), ("lineups", lineups),
                           ("boxes", boxes), ("meta", meta)):
            text = "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in data) + "\n]\n"
            (out / f"{name}.json").write_text(text, encoding="utf-8")
        return {"games": len(games), "final": sum(1 for g in games if g["f"]), "boxes": len(boxes),
                "lined": sum(1 for g in games if g["sp"] is not None), "players": len(players)}


def clock_text(v):
    m, _, s = (v or "0:00").partition(":")
    return f"{integer(m)}:{s or '00'}"


def r3(x):
    return round(x, 3)


def solve(A, b):
    """Gaussian elimination with partial pivoting."""
    n = len(b)
    M = [row[:] + [v] for row, v in zip(A, b)]
    for i in range(n):
        piv = max(range(i, n), key=lambda r: abs(M[r][i]))
        M[i], M[piv] = M[piv], M[i]
        for r in range(i + 1, n):
            f = M[r][i] / M[i][i]
            if f:
                for c in range(i, n + 1):
                    M[r][c] -= f * M[i][c]
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        x[i] = (M[i][n] - sum(M[i][c] * x[c] for c in range(i + 1, n))) / M[i][i]
    return x


def check(out=OUT):
    """Look for anything that would make the game wrong. Returns a list of problems."""
    read = lambda name: json.loads((Path(out) / f"{name}.json").read_text(encoding="utf-8"))
    games, lineups, boxes, players = (read(n) for n in ("games", "lineups", "boxes", "players"))
    bad = []
    if len(games) != 272:
        bad.append(f"expected 272 games, found {len(games)}")
    if len(lineups) != len(TEAMS) * FINAL_WEEK:
        bad.append(f"expected {len(TEAMS) * FINAL_WEEK} lineups, found {len(lineups)}")
    for lu in lineups:
        who = f"{lu['t']} week {lu['w']}"
        carries = lu["qb"][6] + sum(s[2] for s in lu["sk"])
        targets = sum(s[3] for s in lu["sk"])
        if abs(carries - 1) > .06 or abs(targets - 1) > .06:
            bad.append(f"{who}: carry shares add to {carries:.2f}, target shares to {targets:.2f}")
        if len(lu["df"]) < 15 or lu["s"][0] < 10 or len(lu["s"][1]) < 21:
            bad.append(f"{who}: only {len(lu['df'])} defenders and {len(lu['s'][1])} starters")
        if not lu["kr"] or not lu["pr"]:
            bad.append(f"{who}: no returner")
    final = {g["id"]: g for g in games if g["f"]}
    starter = {(lu["t"], lu["w"]): lu["qb"][0] for lu in lineups}
    for b in boxes:
        game = final[b["g"]]
        want = game["f"][:2]
        if [sum(q[i] for q in b["q"]) for i in (0, 1)] != want or (b["sc"] and b["sc"][-1][5:] != want):
            bad.append(f"{b['g']}: box score does not add up to the final")
        for side in "ah":
            rows = [r[0] for k, v in b[side].items() if k != "tm" for r in v]
            if any(not 0 <= i < len(players) for i in rows):
                bad.append(f"{b['g']}: unknown player")
            if starter[game[side], game["w"]] not in [r[0] for r in b[side]["pa"]]:
                bad.append(f"{b['g']}: {game[side]}'s listed quarterback never threw a pass")
    return bad


def build(out=OUT, max_age=FRESH_SECONDS, log=print):
    s = Season(log, max_age)
    log("  reading rosters, injuries, depth charts and plays")
    s.load()
    info = s.write(Path(out))
    info["problems"] = check(out)
    return info
