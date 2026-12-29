import http.server, sys, os
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT = os.path.realpath(os.path.join(os.path.dirname(__file__), ".."))
# Only the app's own files are served, so exports kept in this folder and .git stay out of reach.
TYPES = (".html", ".js", ".css", ".json", ".tsv", ".svg", ".png", ".woff2", ".txt")
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()
    def send_head(self):
        # Another site can point its own name at 127.0.0.1, so answer only to local names.
        if self.headers.get("Host", "") not in (f"localhost:{PORT}", f"127.0.0.1:{PORT}"):
            return self.send_error(403)
        path = os.path.realpath(self.translate_path(self.path))
        rel = os.path.relpath(path, ROOT)
        if rel != "." and (any(p.startswith(".") for p in rel.split(os.sep)) or not path.lower().endswith(TYPES)):
            return self.send_error(404)
        return super().send_head()
os.chdir(ROOT)
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
