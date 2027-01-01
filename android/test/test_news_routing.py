"""Source-level guard for quiet note routing; device behavior needs Android tests."""
import pathlib
import re
import unittest

SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'app/src/main/java/dev/ofir/companion/CompanionService.java'

class NewsRoutingTest(unittest.TestCase):
    def test_quiet_precedes_live_conversation_and_leaves_unread(self):
        source = SOURCE.read_text()
        body = source.split('private void bringUp(org.json.JSONObject n) {', 1)[1].split('/** A notification.', 1)[0]
        quiet = re.search(r'if\s*\(how\.equals\("quiet"\)\)\s*\{([^{}]*)\}', body)
        live = re.search(r'if\s*\(talk\s*!=\s*null\s*&&\s*!calm\)', body)
        self.assertIsNotNone(quiet)
        self.assertIsNotNone(live)
        self.assertLess(quiet.start(), live.start())
        self.assertRegex(quiet.group(1), r'message\(n,\s*true\)\s*;\s*return\s*;')
        self.assertNotIn('seen(', quiet.group(1))
        self.assertNotIn('tell(', quiet.group(1))

if __name__ == '__main__':
    unittest.main()
