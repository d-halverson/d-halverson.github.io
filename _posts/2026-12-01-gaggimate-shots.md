---
title: "Recording Espresso Shots from a GaggiMate in Mug Shot"
layout: post
date: 2026-12-01 16:00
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

# Analyze this shot
<img class="image" src="https://d-halverson.github.io/assets/images/coffeetracker/gaggimate-shot-analysis.png" alt="A real check-in's shot graph with pressure, flow, temperature, and targets, followed by an AI shot analysis" width="500">

Under the graph there's an **Analyze this shot** button. **Gemini Flash-Lite** acts like an espresso coach: it reads the shot's graph alongside the tasting notes and rating, and says what **went well**, what's **worth a look**, and what to **try next**.

Each check-in is analyzed once and the result is saved, so anyone reading the check-in sees the same read. Each analysis costs about half a cent.
