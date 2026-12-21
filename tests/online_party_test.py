"""Verify the long-party harness with explicit socket and host fixtures."""
import json
import unittest

from online_party import PartyConnections, room_host, assisted_rejoin


class Socket:
    def __init__(self):
        self.listeners = {}

    def on(self, event, listener):
        self.listeners[event] = listener

    def remove_listener(self, event, listener):
        assert self.listeners.pop(event) is listener

    def emit(self, event, **packet):
        listener = self.listeners.get(event)
        if listener:
            listener(json.dumps(packet))


class PartyHarnessTests(unittest.TestCase):
    def setUp(self):
        self.now = 0
        self.errors = []
        self.party = PartyConnections(self.errors, clock=lambda: self.now)

    def connect(self, seat=0, **request):
        socket = Socket()
        self.party.track(seat, socket)
        socket.emit("framesent", **request)
        return socket

    def confirm(self, socket, seat=0):
        socket.emit("framereceived", type="welcome", seat=seat)
        socket.emit("framereceived", type="room", members=["here"] * 4)

    def test_recovered_missing_requires_a_later_same_seat_snapshot(self):
        initial = self.connect(type="create")
        self.confirm(initial)
        miss = self.connect(type="resume", renew=True)
        miss.emit("framereceived", type="error", code="missing")
        self.party.check()
        with self.assertRaises(AssertionError):
            self.party.check(done=True)

        self.now = 3
        welcome = self.connect(type="resume", renew=True)
        welcome.emit("framereceived", type="welcome", seat=0)
        with self.assertRaises(AssertionError):
            self.party.check(done=True)
        welcome.emit("framereceived", type="room", members=["here"] * 4)
        self.party.check(done=True)
        self.assertEqual(self.party.welcomes[0], 2)

    def test_repeated_missing_cannot_extend_the_bound(self):
        initial = self.connect(type="create")
        self.confirm(initial)
        for when in (1, 41):
            self.now = when
            miss = self.connect(type="resume", renew=True)
            miss.emit("framereceived", type="error", code="missing")
        self.now = 44
        welcome = self.connect(type="resume", renew=True)
        self.confirm(welcome)
        with self.assertRaises(AssertionError):
            self.party.check(done=True)

    def test_initial_missing_terminal_and_wrong_seat_fail(self):
        for packet in (
            {"type": "error", "code": "missing"},
            {"type": "error", "code": "expired"},
            {"type": "welcome", "seat": 1},
        ):
            with self.subTest(packet=packet):
                initial = self.connect(type="join")
                initial.emit("framereceived", **packet)
        self.assertEqual(len(self.errors), 3)

    def test_terminal_or_wrong_seat_on_renewal_remains_fatal(self):
        initial = self.connect(type="create")
        self.confirm(initial)
        for packet in ({"type": "error", "code": "expired"}, {"type": "welcome", "seat": 1}):
            resumed = self.connect(type="resume", renew=True)
            resumed.emit("framereceived", **packet)
        self.assertEqual(len(self.errors), 2)

    def test_terminal_reply_after_welcome_before_room_remains_fatal(self):
        initial = self.connect(type="create")
        self.confirm(initial)
        resumed = self.connect(type="resume", renew=True)
        resumed.emit("framereceived", type="welcome", seat=0)
        resumed.emit("framereceived", type="error", code="expired")
        with self.assertRaises(AssertionError):
            self.party.check(done=True)

    def test_host_controls_follow_the_confirmed_seat(self):
        class Page:
            def __init__(self, seat):
                self.seat = seat

            def evaluate(self, _):
                return [1, "result", 17]

        self.assertEqual(room_host([Page(i) for i in range(4)], "result").seat, 1)

    def test_three_views_find_the_host_after_the_fourth_page_reloads(self):
        class Page:
            def evaluate(self, _):
                return [1, "final", 18]

        reloaded = object()  # The role is visible, but the page has no test handle.
        pages = [Page(), reloaded, Page(), Page()]
        self.assertIs(room_host(pages, "final", observers=[pages[0], *pages[2:]]), reloaded)

    def test_assisted_rejoin_waits_for_a_room_after_open(self):
        class Page:
            def evaluate(self, *_):
                pass

            def wait_for_function(self, predicate, **_):
                if "WebSocket.OPEN" in predicate:
                    self.predicate = predicate

        host, guest = Page(), Page()
        assisted_rejoin(host, guest, 3)
        self.assertIn("room?.members[seat]", guest.predicate)
        self.assertIn("!testSeat.deadline", guest.predicate)


if __name__ == "__main__":
    unittest.main()
