"""No external downloads in the retry tests."""
import io, sys, unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.request import Request
from http.client import IncompleteRead
import ssl

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
import bathymetry as b

class NativeRetry(unittest.TestCase):
    def setUp(self):
        self.req=Request("https://example.invalid/native.csv")

    def test_connection_refused_then_success(self):
        with patch.object(b,"urlopen",side_effect=[URLError(ConnectionRefusedError(111,"refused")),io.BytesIO(b"valid")]) as op, patch.object(b.time,"sleep") as sleep:
            self.assertEqual(b.download_native(self.req),b"valid")
            self.assertEqual(op.call_count,2)
            sleep.assert_called_once_with(10)

    def test_timeout_and_partial_read_then_success(self):
        with patch.object(b,"urlopen",side_effect=[TimeoutError(),IncompleteRead(b"partial"),io.BytesIO(b"whole")]) as op, patch.object(b.time,"sleep") as sleep:
            self.assertEqual(b.download_native(self.req),b"whole")
            self.assertEqual(op.call_count,3)
            self.assertEqual([x.args[0] for x in sleep.call_args_list],[10,30])

    def test_exhausted(self):
        with patch.object(b,"urlopen",side_effect=URLError(TimeoutError())) as op, patch.object(b.time,"sleep") as sleep:
            with self.assertRaises(URLError):b.download_native(self.req)
            self.assertEqual(op.call_count,3)
            self.assertEqual(sleep.call_count,2)

    def test_retry_after(self):
        e=HTTPError(self.req.full_url,429,"limited",{"Retry-After":"45"},io.BytesIO())
        with patch.object(b,"urlopen",side_effect=[e,io.BytesIO(b"ok")]), patch.object(b.time,"sleep") as sleep:
            self.assertEqual(b.download_native(self.req),b"ok")
            sleep.assert_called_once_with(45)

    def test_permanent_or_long_cooldown(self):
        errors=[HTTPError(self.req.full_url,404,"not found",{},io.BytesIO()),
                HTTPError(self.req.full_url,429,"limited",{"Retry-After":"120"},io.BytesIO()),
                URLError(ssl.SSLCertVerificationError("untrusted"))]
        for e in errors:
            with self.subTest(e=e), patch.object(b,"urlopen",side_effect=e) as op, patch.object(b.time,"sleep") as sleep:
                with self.assertRaises(type(e)):b.download_native(self.req)
                self.assertEqual(op.call_count,1)
                sleep.assert_not_called()

if __name__=="__main__":unittest.main()
