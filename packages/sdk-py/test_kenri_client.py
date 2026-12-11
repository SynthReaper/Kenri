"""Tests for the zero-dependency Kenri SDK (SynthReaper/Kenri#200)."""

from __future__ import annotations

import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from kenri_client import KenriApiError, KenriClient


class _Handler(BaseHTTPRequestHandler):
    body = b""
    status = 200
    content_type = "application/json"

    def do_GET(self):  # noqa: N802 - http.server API
        self.send_response(self.status)
        self.send_header("Content-Type", self.content_type)
        self.send_header("Content-Length", str(len(self.body)))
        self.end_headers()
        self.wfile.write(self.body)

    def log_message(self, *args):  # keep the test output quiet
        pass


class KenriClientErrorTests(unittest.TestCase):
    def _serve(self, status: int, body: bytes, content_type: str = "application/json") -> str:
        handler = type("Handler", (_Handler,), {"body": body, "status": status, "content_type": content_type})
        server = HTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=server.handle_request, daemon=True).start()
        self.addCleanup(server.server_close)
        return f"http://127.0.0.1:{server.server_address[1]}"

    def test_error_details_are_preserved(self):
        body = json.dumps({"error": {"code": "invalid_rulepack", "message": "bad", "details": {"field": "as_of"}}}).encode()
        client = KenriClient(self._serve(400, body))
        with self.assertRaises(KenriApiError) as caught:
            client.list_schemes()
        self.assertEqual(caught.exception.code, "invalid_rulepack")
        self.assertEqual(caught.exception.details, {"field": "as_of"})

    def test_a_non_json_error_body_is_still_an_api_error(self):
        # A proxy or gateway answers with plain text or HTML on failure; the SDK
        # must report the HTTP error, not crash with a JSONDecodeError.
        client = KenriClient(self._serve(502, b"<html>Bad Gateway</html>", "text/html"))
        with self.assertRaises(KenriApiError) as caught:
            client.list_schemes()
        self.assertEqual(caught.exception.status, 502)
        self.assertEqual(caught.exception.code, "unknown_error")


if __name__ == "__main__":
    unittest.main()
