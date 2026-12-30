"""Serve the local preview. Leave room for simultaneous modules, audio and art."""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

class PreviewServer(ThreadingHTTPServer):
    request_queue_size = 64

if __name__ == '__main__':
    os.chdir(Path(__file__).resolve().parents[1] / 'sites' / 'everus' / 'dist')
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 4727
    with PreviewServer(('127.0.0.1', port), SimpleHTTPRequestHandler) as server:
        print(f'http://127.0.0.1:{port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
