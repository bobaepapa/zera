"""Water tank fill controller. Requirements (R1..R24): requirements.md. Times are in ms, levels in cm, flows in dL/min."""
import sys
from math import ceil

S = 1000
MIN = 60 * S
H = 60 * MIN

TRAVEL_LIMIT = 20 * S  # Chosen. The valve needs about 8 s; more than twice that means it is stuck.
REST_TIME = 3 * TRAVEL_LIMIT  # The valve drive cools down.
OPEN_LIMIT = 4 * H  # Chosen. The longest filling takes less than 3 h 40 min at the usual inflow of 1.2 cm/min.
LEVEL_TIMEOUT = 90 * S  # Chosen. The sensor sends every 25 s, so two measurements may be lost.
JUMP_LIMIT = 50  # Chosen. The level cannot change that much within LEVEL_TIMEOUT.
OVERFLOW_LEVEL = 380  # Chosen. 20 cm below the rim.
LOW_LEVEL = 120  # Chosen. Below this a filling is worth a movement of the valve.
START_TARGET = 300  # Chosen. Three quarters of the tank.
LOWEST_TARGET = LOW_LEVEL + 30  # A filling is never very short.
FASTEST_INFLOW = 2  # cm/min
HIGHEST_TARGET = OVERFLOW_LEVEL - ceil(FASTEST_INFLOW * LEVEL_TIMEOUT / MIN)  # No overflow while the sensor is silent.
LOWEST_FLOW = 50  # Chosen. Less is a dripping supply.
FLOW_CHECK_TIME = 15 * S  # Chosen. The supply pipe needs up to 10 s to fill.
RETRY_WAIT = 2 * REST_TIME  # The supply can recover.
ATTEMPT_LIMIT = 3  # Chosen. More attempts only wear the valve.
RISE_CHECK_TIME = 5 * LEVEL_TIMEOUT  # Several measurements lie within it.
LEAST_RISE = 2  # Chosen. More than waves, less than a slow filling adds in RISE_CHECK_TIME.
REPORT_INTERVAL = 1 * H  # Chosen.

# In the order in which ack switches them off.
STOPPING = ('overflow', 'leak', 'no_level', 'valve_stuck', 'open_too_long', 'no_flow', 'no_rise')
ALARMS = STOPPING + ('level_jump',)

# Each timer calls the method of its name. Timers due at the same moment run in this order (R2).
TIMERS = ('level_timeout', 'travel_limit', 'open_limit', 'flow_check', 'rise_check', 'retry', 'rest_over', 'report')
MODE_TIMERS = ('flow_check', 'rise_check', 'retry', 'rest_over')  # stopped by every change of mode


class Tank:
    def __init__(self, now):
        self.now = now
        self.out = []
        self.due = {}  # running timers: name -> time
        self.mode = None
        self.switch = 'auto'
        self.level = None  # None: unknown
        self.target = START_TARGET
        self.alarms = set()  # alarms that are on
        self.causes = set()  # alarms whose cause is not gone; only overflow, leak and no_level have a lasting cause
        self.horn = False
        self.flow = 0
        self.flow_since = now
        self.volume = 0  # flow * ms since the last report, up to flow_since
        self.attempts = 0
        self.close_valve(again=True)
        self.set_mode('starting')
        self.start('level_timeout', LEVEL_TIMEOUT)
        self.start('report', REPORT_INTERVAL)

    # --- Helpers

    def emit(self, *fields):
        self.out.append(' '.join(map(str, (self.now, *fields))))

    def start(self, timer, delay):
        self.due[timer] = self.now + delay

    def stop(self, *timers):
        for timer in timers:
            self.due.pop(timer, None)

    def advance(self, time):
        """Run all timers due up to and including time."""
        while (first := min((due, TIMERS.index(name)) for name, due in self.due.items()))[0] <= time:
            self.now, index = first
            name = TIMERS[index]
            del self.due[name]
            getattr(self, name)()
            self.settle()
        self.now = time

    def set_mode(self, mode):
        if mode != self.mode:
            self.mode = mode
            self.stop(*MODE_TIMERS)
            self.emit('mode', mode)

    def command(self, command):
        self.last_command = command
        self.confirmed = False
        self.start('travel_limit', TRAVEL_LIMIT)
        self.emit('valve', command)

    def open_valve(self):
        self.command('open')
        self.start('open_limit', OPEN_LIMIT)

    def close_valve(self, again=False):
        if again or self.last_command != 'close':
            self.command('close')
            self.closed_at = self.now
            self.stop('open_limit')

    def confirmed_closed(self):
        return self.last_command == 'close' and self.confirmed

    def rested(self):
        return self.now >= self.closed_at + REST_TIME

    def raise_alarm(self, name):
        if name in self.alarms:
            return
        self.alarms.add(name)
        self.emit('alarm', name, 'on')
        if not self.horn:
            self.horn = True
            self.emit('horn', 'on')
        if name in STOPPING:
            self.close_valve()
            self.set_mode('fault')

    def attempt(self):
        self.attempts += 1
        self.open_valve()
        self.set_mode('opening')

    def fail(self, alarm):
        if self.attempts >= ATTEMPT_LIMIT:
            self.raise_alarm(alarm)
        else:
            self.close_valve()
            self.set_mode('waiting')
            self.start('retry', RETRY_WAIT)

    def resume(self):
        """Leave fault, or manual after `switch auto`."""
        if not self.confirmed_closed():
            self.close_valve(again=True)
        ready = self.confirmed_closed() and self.level is not None
        self.set_mode('manual' if self.switch == 'manual' else 'idle' if ready else 'starting')

    def settle(self):
        """Changes of mode that happen as soon as their condition holds; runs after every event and timer."""
        if self.mode in ('opening', 'filling', 'waiting') and self.level >= self.target:
            self.close_valve()
            self.set_mode('idle' if self.confirmed_closed() else 'closing')
        if self.confirmed_closed() and (self.mode == 'closing' or self.mode == 'starting' and self.level is not None):
            self.set_mode('idle')
        if self.mode == 'idle' and self.level <= LOW_LEVEL:
            if self.rested():
                self.attempts = 0
                self.attempt()
            else:
                self.due['rest_over'] = self.closed_at + REST_TIME

    # --- Timers

    def level_timeout(self):
        self.level = None
        self.causes.add('no_level')
        self.raise_alarm('no_level')

    def travel_limit(self):
        if self.mode == 'opening':
            self.fail('valve_stuck')
        else:
            self.raise_alarm('valve_stuck')

    def open_limit(self):
        self.raise_alarm('open_too_long')

    def flow_check(self):
        self.fail('no_flow')

    def rise_check(self):
        if self.level < self.rise_from + LEAST_RISE:
            self.raise_alarm('no_rise')
        else:
            self.start_rise_check()

    def start_rise_check(self):
        self.rise_from = self.level
        self.start('rise_check', RISE_CHECK_TIME)

    def retry(self):
        self.attempt()

    def rest_over(self):
        pass  # settle() starts the filling

    def report(self):
        self.count_volume()
        self.emit('report', -1 if self.level is None else self.level, self.volume // (10 * MIN))  # 10 dL = 1 L
        self.volume = 0
        self.start('report', REPORT_INTERVAL)

    # --- Events: on_<name>(values as text)

    def on_level(self, cm):
        cm = int(cm)
        if self.level is not None and abs(cm - self.level) > JUMP_LIMIT:
            self.raise_alarm('level_jump')
            return
        self.level = cm
        self.start('level_timeout', LEVEL_TIMEOUT)
        self.causes.discard('no_level')
        if cm >= OVERFLOW_LEVEL:
            self.causes.add('overflow')
            self.raise_alarm('overflow')
        else:
            self.causes.discard('overflow')

    def count_volume(self):
        self.volume += self.flow * (self.now - self.flow_since)
        self.flow_since = self.now

    def on_flow(self, rate):
        self.count_volume()
        self.flow = int(rate)
        self.watch_flow()

    def watch_flow(self):
        if self.flow >= LOWEST_FLOW:
            self.stop('flow_check')
        elif self.mode == 'filling' and 'flow_check' not in self.due:
            self.start('flow_check', FLOW_CHECK_TIME)

    def on_valve_opened(self):
        if self.last_command == 'open':
            self.confirmed = True
            self.stop('travel_limit')
            if self.mode == 'opening':
                self.set_mode('filling')
                self.watch_flow()
                self.start_rise_check()

    def on_valve_closed(self):
        if self.last_command == 'close':
            self.confirmed = True
            self.stop('travel_limit')

    def on_leak(self, state):
        if state == 'wet':
            self.causes.add('leak')
            self.raise_alarm('leak')
        else:
            self.causes.discard('leak')

    def on_switch(self, position):
        self.switch = position
        if position == 'manual' and self.mode != 'fault':
            self.set_mode('manual')
        elif position == 'auto' and self.mode == 'manual':
            self.resume()

    def on_button(self, action):
        if self.mode != 'manual':
            return
        if action == 'close':
            self.close_valve()
        elif self.last_command != 'open' and self.rested():
            self.open_valve()

    def on_target(self, cm):
        self.target = min(max(int(cm), LOWEST_TARGET), HIGHEST_TARGET)
        self.emit('target', self.target)

    def on_ack(self):
        for name in ALARMS:
            if name in self.alarms - self.causes:
                self.alarms.remove(name)
                self.emit('alarm', name, 'off')
        if self.horn:
            self.horn = False
            self.emit('horn', 'off')
        if self.mode == 'fault' and self.alarms.isdisjoint(STOPPING):
            self.resume()


def run(lines):
    """Yield the output lines for the input lines."""
    tank = None
    for line in lines:
        time, *event = line.split()
        time = int(time)
        tank = tank or Tank(time)
        tank.advance(time)
        if event:
            getattr(tank, 'on_' + event[0])(*event[1:])
            tank.settle()
        yield from tank.out
        tank.out.clear()


if __name__ == '__main__':
    sys.stdout.writelines(line + '\n' for line in run(sys.stdin))
