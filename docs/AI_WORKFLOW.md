# How this was built with AI

I built Speedy Movement with an AI coding agent (Claude Code) as a pair programmer, working from a terminal in the
repository. I did the product and engineering direction (what to build, in what order, to what bar, and whether a
result was good enough), and the agent did most of the typing. This page is how that worked, because the interesting
part is not that an AI wrote code but what it took to make the code trustworthy.

## The loop

Every feature went through the same five steps, and a feature was not done until all five were:

1. **Plan.** Before any code, the agent read the code it would touch and wrote out what it would change and why. I
   corrected the plan, not the code. Most wrong turns die here, cheaply.
2. **Build.** Small, focused changes, one feature at a time, each a commit.
3. **Measure.** Numbers about the world are measured, never guessed. If a room should need a double jump, a script drives
   the real controller through the room at many timings and says which ones make it.
4. **Test.** A test for the behaviour, written against the config's own numbers. A new test is proven by putting the bug
   back and watching it fail.
5. **Document.** The roadmap gets a milestone, the devlog a line, and the README stays true to what the game does today.

## Rules the agent worked under

- **Every gameplay number lives in config with a note saying why.** The agent could not hide a magic number in code,
  and a reviewer (me) could read the tuning in one place.
- **Comments say why, not what.** A comment that only restates the line is deleted. The history of a decision belongs
  in the comment when it explains the code (the slide's closed form exists because Euler stepping drifted 10.6 cm).
- **Measure, do not guess.** The most common AI failure I saw was filling a gap with something plausible: assuming a
  function exists, assuming a ledge height works. The plan step and the measurement step exist to catch exactly that.
- **No test tool takes the real mouse.** An automated browser holding the pointer lock trapped my cursor once; the input
  layer detects a driven browser and fakes the lock (src/input/input.ts).
- **A failing check is work, not a question.** The agent fixes what fails and reports what it found, rather than
  stopping to ask.

## Where AI helped most

- **Breadth at speed.** A controller, a test harness, a course engine, a city renderer and a menu system are each a day of
  focused work; with the agent, each was a session, and the time went into deciding and checking rather than typing.
- **Tireless measurement.** Sweeping a room with 72 jump timings, or a grid query against brute force on thousands of
  random cases, costs a human an afternoon and an agent a minute.
- **Finding its own bugs from evidence.** Screenshots of the running game caught a speed trap reading 10,000 m/s after a
  teleport and a training course that skipped every room; both are fixed with regression tests.

## Where it needed a human

- **Taste and the bar.** Whether a wall run feels smooth, whether the city reads at night: the agent can measure, but I
  had to say what good is.
- **Catching confident errors.** The agent's mistakes come back in the same confident voice as its correct answers. The
  defence is structural: plans before code, tests that fail first, and screenshots of every state rather than trusting
  a passing check.
