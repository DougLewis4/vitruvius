"""Serves Vitruvius on this Mac the way Cloudflare will: at the top of an address, with the rules in _headers.

Run:  python3 tools/preview.py [port] [folder]     then open http://localhost:<port>/
"""
import http.server, os, sys
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8775
root = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), ".."))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=root, **k)

    def end_headers(self):
        with open(os.path.join(root, "_headers")) as f:
            for line in f:
                if line.startswith("  ") and "Strict-Transport" not in line:   # that one is for https only
                    name, value = line.strip().split(": ", 1)
                    self.send_header(name, value)
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *a):
        pass


http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
