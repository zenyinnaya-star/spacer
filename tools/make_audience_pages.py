"""Builds one dedicated page per audience (public/for-<name>.html) from start.html's shell."""
import re, pathlib, html
pub = pathlib.Path(__file__).resolve().parent.parent / "public"
shell = (pub / "start.html").read_text()
head, rest = shell.split('<main class="grid">', 1)
tail = rest.split("</main>", 1)[1]

P = {
 "architect": ("Architects and designers", "Start from a drawing and walk through it.",
  "Upload a floor plan picture. Spacer turns it into a map that cars explore, a 3D model you can orbit and a tour you can walk at eye level. Then move a wall or shelf and see what changes.",
  [("Load your plan","Upload a plan picture or try the sample. Walls are found from the dark lines."),("Let the cars map it","The cars explore the plan from scratch, like a real building."),("Walk through it","Switch to the tour and look around at eye level."),("Move a wall","Edit mode adds or removes a shelf, and routes re-plan.")],
  "Plans become a 50 cm grid, so this is a layout sketch, not a drawing-grade model. No scale step or DXF export yet."),
 "business": ("Business and warehouse owners", "See how a map turns into routes and savings.",
  "Map a warehouse, then compare one robot with two on a delivery round. Change a shelf and watch routes re-plan. The savings panel turns time saved into a yearly figure.",
  [("Watch a floor get mapped","Two cars and a drone build the map. Switch between flat, 2.5D and 3D."),("Plan deliveries","Compare one robot against two on the same stops."),("Test a layout change","Move a shelf and see the new routes."),("Check the savings","Enter your own floor area, sites and wages.")],
  "Savings use placeholder inputs until you enter your own numbers. Nothing here is a measured result."),
 "student": ("Students and teachers", "Learn how robots explore, on maps from easy to hard.",
  "Practice levels A to C go from an empty room to a warehouse. Pick how the cars choose where to go, run it and read the accuracy score.",
  [("Start on the easy map","Map A is an empty room."),("Change how the cars choose","Try nearest, farthest or random and compare the time."),("Read the score","The scoreboard compares the map with the true plan."),("Move to a harder map","Map C is the warehouse. Compare the run log.")],
  "It teaches mapping and navigation. It does not teach robot hardware or vision."),
 "developer": ("Developers and data engineers", "See the data format and plug your own source in.",
  "Every car and drone sends one standard telemetry message. Read it, change the noise, export the map as JSON, or POST your own drone readings to the Node server.",
  [("Read the message","The standard telemetry message every robot sends."),("Change the noise","Raise it and watch the accuracy score and run log change."),("Export the map","Copy JSON with heights, stops, routes and objects."),("Send your own data","POST readings to /api/drone/telemetry. See the README.")],
  "The drone and server endpoints work. The toy-drone video adapter is experimental."),
 "robotics": ("Robotics teams", "Test your exploration logic before touching a real robot.",
  "Write your own pick(frontiers, robot) function, run it on three maps and compare wall match, false walls and time across runs.",
  [("Pick a map","Start with A, then B, then C."),("Write your own pick()","Choose which frontier each car goes to."),("Run it and read the score","Every run is logged."),("Compare runs","Copy the run log as CSV and compare strategies.")],
  "It tests navigation logic only. It does not simulate wheels, motors or vision."),
 "personal": ("Just curious", "Watch it work, then take a walk inside.",
  "Watch two cars and a drone map a building, take the first-person tour, search for a room and walk inside it in VR on a Meta Quest 2.",
  [("Watch the map build","The cars and drone are simulated."),("Take the tour","Move with the arrow keys or the on-screen pad."),("Find a room","Type a room name and let it walk you there."),("Walk with your phone","Open the phone page on your phone and watch your path appear on the dashboard."),("Put on a headset","Open the VR panel and walk inside the building on a Meta Quest 2.")],
  "Everything is simulated until real robots are connected. VR has only had short tests on a Meta Quest 2."),
}
e = html.escape
for k, (name, tag, intro, steps, no) in P.items():
    lis = "\n".join(f'\t\t\t\t\t\t\t<li><b>{e(a)}.</b> {e(b)}</li>' for a, b in steps)
    others = " ".join(f'<a class="lnk" href="for-{o}.html">{e(P[o][0])}</a>' for o in P if o != k)
    body = f'''<main class="grid">
					<section class="card span12 titlebar">
						<p class="eyebrow">For {e(name.lower())}</p>
						<h1 class="h1s">{e(tag)}</h1>
						<img class="motif" src="assets/art/emblem-{k}.svg" alt="" width="200" height="200" />
						<p class="lede2">{e(intro)}</p>
						<p><a class="btn solid" href="lab.html#for={k}">Open the Lab for this path</a> <a class="btn ghost" href="start.html">Change who I am</a></p>
					</section>
					<section class="card span12 banner">
						<img src="assets/img/audience-{k}.jpg" alt="" width="1200" height="672" loading="lazy" />
					</section>
					<section class="card span8">
						<h2>What you will do</h2>
						<ol class="plain">
{lis}
						</ol>
					</section>
					<section class="card span4 accent">
						<h2>Not yet</h2>
						<p>{e(no)}</p>
						<p>All data in the Lab is simulated, because the real hardware burned.</p>
					</section>
					<section class="card span12">
						<h2>Other paths</h2>
						<p>{others}</p>
					</section>
				'''
    page = head.replace("<title>Start here - Spacer</title>", f"<title>{e(name)} - Spacer</title>") + body + "</main>" + tail
    (pub / f"for-{k}.html").write_text(page)
# point the start page cards at the dedicated pages
s = shell
for k in P:
    s = s.replace(f'href="lab.html#for={k}"', f'href="for-{k}.html"')
(pub / "start.html").write_text(s)
print("built", len(P), "pages")
