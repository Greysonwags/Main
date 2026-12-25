"""python -m nfl_sim          get the newest lineups and lines, then open the game
python -m nfl_sim build    only refresh the data files"""
import argparse
import functools
import http.server
import socketserver
import threading
import webbrowser
from pathlib import Path

from . import data

WEB = Path(__file__).parent / "web"


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can map .js to text/plain, which browsers refuse to run as a module.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".json": "application/json"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def main():
    p = argparse.ArgumentParser(prog="python -m nfl_sim", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("command", nargs="?", choices=["play", "build"], default="play")
    p.add_argument("--port", type=int, default=8765, help="the season is saved per port, so keep the same one")
    p.add_argument("--no-refresh", action="store_true", help="use the data already on disk")
    p.add_argument("--force", action="store_true", help="download again even if the copy is under 45 minutes old")
    p.add_argument("--no-browser", action="store_true")
    a = p.parse_args()

    if not a.no_refresh or not (data.OUT / "meta.json").exists():
        print("Getting the latest lineups and lines")
        info = data.build(max_age=0 if a.force else data.FRESH_SECONDS)
        print(f"  {info['final']} of {info['games']} games are final; {info['lined']} have a line")
        for problem in info["problems"]:
            print("  warning:", problem)
        if a.command == "build":
            raise SystemExit(1 if info["problems"] else 0)
    if a.command == "build":
        return
    socketserver.TCPServer.allow_reuse_address = True
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", a.port), functools.partial(Handler, directory=str(WEB)))
    except OSError:
        raise SystemExit(f"Port {a.port} is in use. The game may already be open at http://127.0.0.1:{a.port}")
    url = f"http://127.0.0.1:{a.port}"
    print(f"Playing at {url}  (press Ctrl+C to stop)")
    if not a.no_browser:
        threading.Timer(.4, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()


main()
