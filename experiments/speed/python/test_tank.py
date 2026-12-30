"""Run: python3 -m unittest. Input and expected output lines are separated by ' | '.

Each case starts with a beginning, whose output is not part of the expected lines.
"""
import unittest

from tank import run

START = '0 | 0 valve_closed'  # mode starting, valve confirmed closed, level unknown
FILLING = START + ' | 0 level 100 | 60000 level 100 | 60000 flow 600 | 68000 valve_opened'

CASES = [
    # name, beginning, input, output
    ('R4 start', '', '5', '5 valve close | 5 mode starting'),
    ('R15 filling waits for the rest time', START, '0 level 120 | 60000',
     '0 mode idle | 60000 valve open | 60000 mode opening'),
    ('R19 filling ends at the target', FILLING, '69000 target 100 | 70000 level 150 | 75000 valve_closed',
     '69000 target 150 | 70000 valve close | 70000 mode closing | 75000 mode idle'),
    ('R17 no flow: next attempt after the retry wait', FILLING,
     '70000 flow 49 | 85000 valve_closed | 140000 level 100 | 205000',
     '85000 valve close | 85000 mode waiting | 205000 valve open | 205000 mode opening'),
    ('R18 no rise', FILLING, ' | '.join(f'{t} level 101' for t in range(70000, 518000, 64000)) + ' | 518000',
     '518000 alarm no_rise on | 518000 horn on | 518000 valve close | 518000 mode fault'),
    ('R5 valve does not close', '0', '20000',
     '20000 alarm valve_stuck on | 20000 horn on | 20000 mode fault'),
    ('R8 jump is a warning', START, '0 level 200 | 1 level 251 | 2 ack',
     '0 mode idle | 1 alarm level_jump on | 1 horn on | 2 alarm level_jump off | 2 horn off'),
    ('R9 level timeout', START, '0 level 200 | 90000 ack | 90001 level 300 | 90002 ack',
     '0 mode idle | 90000 alarm no_level on | 90000 horn on | 90000 mode fault | 90000 horn off'
     ' | 90002 alarm no_level off | 90002 mode idle'),
    ('R10 overflow comes before the end of the filling', FILLING,
     '69000 target 377 | ' + ' | '.join(f'70000 level {cm}' for cm in (150, 200, 250, 300, 350, 380)),
     '69000 target 377 | 70000 alarm overflow on | 70000 horn on | 70000 valve close | 70000 mode fault'),
    ('R11 R14 leak: ack only after dry', FILLING, '69000 leak wet | 70000 ack | 71000 leak dry | 72000 ack',
     '69000 alarm leak on | 69000 horn on | 69000 valve close | 69000 mode fault | 70000 horn off'
     ' | 72000 alarm leak off | 72000 valve close | 72000 mode starting'),
    ('R20 buttons', START, '0 switch manual | 59999 button open | 60000 button open | 60001 button close | 60002 switch auto',
     '0 mode manual | 60000 valve open | 60001 valve close | 60002 valve close | 60002 mode starting'),
    ('R21 target limits', START, '1 target 0 | 2 target 400', '1 target 150 | 2 target 377'),
]


def lines(text):
    return text.split(' | ') if text else []


class TankTest(unittest.TestCase):
    maxDiff = None

    def test_cases(self):
        for name, beginning, events, expected in CASES:
            with self.subTest(name):
                skip = len(list(run(lines(beginning))))
                self.assertEqual(list(run(lines(beginning) + lines(events)))[skip:], lines(expected))

    def test_report(self):  # R22, R23
        events = ['0', '0 switch manual', '0 valve_closed', '0 flow 7']
        events += [f'{t} level 200' for t in range(0, 3600000, 60000)] + ['3600000']
        self.assertEqual(list(run(events))[-1], '3600000 report 200 42')


if __name__ == '__main__':
    unittest.main()
