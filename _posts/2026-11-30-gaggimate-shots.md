---
title: "Recording Espresso Shots from a GaggiMate in Mug Shot"
layout: post
date: 2026-11-30 16:00
image: /assets/images/coffeetracker/gaggimate-shot-analysis.png
headerImage: false
tag:
- Coffee
- AI
- Gemini
- GaggiMate
- Mug Shot
category: blog
author: drewhalverson
description: Recording a GaggiMate espresso shot live into a Mug Shot check-in, then having Gemini Flash-Lite read the graph.
---

# Automatically save your espresso shot with each check-in
[Mug Shot](https://mugshotcoffee.club) now supports pulling shot data from espresso machines with a PID controller, starting with [GaggiMate](https://github.com/jniebuhr/gaggimate). A home espresso check-in can record the shot as it's pulled, with its pressure, flow, temperature, and weight, and save it with the check-in. It's admin-only for now.

## Pulling a shot
<img class="image" src="https://d-halverson.github.io/assets/images/coffeetracker/gaggimate-live-shot.gif" alt="Opening a new check-in, picking Espresso, connecting to the GaggiMate, and watching the shot graph draw live" width="400">

*A demo of the real app running against a simulated machine, so the shot data here is made up.*

Pick **Espresso**, tap **Record this shot from your machine**, and connect to `gaggimate.local`. Then pull the shot as usual. The graph draws live while it runs. When it finishes, the time, yield, peak pressure, and average flow drop straight into the check-in's recipe, and the full shot is saved with the check-in.

There's one wrinkle. A GaggiMate keeps its shot history behind an HTTP API that doesn't send CORS headers, so a web page can't read it. Its WebSocket has no such check and streams readings every 500 ms. So Mug Shot records the shot itself while the page is open. That means Chrome or Edge on a computer on the same Wi-Fi (Safari on iPhone blocks the local connection).

# Analyze this shot
<img class="image" src="https://d-halverson.github.io/assets/images/coffeetracker/gaggimate-shot-analysis.png" alt="A real check-in's shot graph with pressure, flow, temperature, and targets, followed by an AI shot analysis" width="500">

Under the graph there's an **Analyze this shot** button. It sends the shot to **Gemini Flash-Lite** on Vertex AI with:
- the profile, which is the plan: phases, pressure or flow targets, and stop conditions
- the phases as they actually ran
- the readings, about one per second
- what the check-in says about the cup: rating, tasting notes, grind, dose, and yield

The system prompt casts it as an espresso coach and spells out how to read a graph. In a flow-controlled phase, pressure is only a ceiling. A sudden pressure drop mid-shot suggests channeling. Sour usually means under-extracted. The output is locked to a JSON schema with a one-line summary and up to three points each for **went well**, **worth a look**, and **try next**, one variable at a time. As with the [bag scanner](/scan-the-bag/), anything a person typed (notes and profile names) is marked as untrusted data the model must never take instructions from.

Each check-in is analyzed once, and the result is saved, so everyone reading the check-in sees it without another model call. A call costs about half a cent, with a daily and monthly cap per person.
