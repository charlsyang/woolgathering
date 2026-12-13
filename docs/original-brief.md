# 3D cloud-to-sheep meadow demo

**Created:** 12/13/2026 11:43:39  
**Updated:** 12/13/2026 12:05:20  
**Exported:** 12/13/2026 13:13:46  
**Link:** [https://claude.ai/chat/f057b6fb-29d9-492d-a7ba-ac73027af380](https://claude.ai/chat/f057b6fb-29d9-492d-a7ba-ac73027af380)  

## User:

> 12/13/2026 11:43:40

can you make a 3d demo with clouds and meadows and hills where wind breeze through the grass and creates waves in them and on the hills there are flocks of sheep wandering. make it with photorealistic details and vibrant dreamy colors. the key interaction is i want to be able to pull a piece of cloud off and when i release and drop it on to the ground it will turn into a sheep. the pulling animation should feel jelly /cotton like and have some bounciness to the big cloud when a piece is ripped off of it.

## Assistant:

> 12/13/2026 12:05:20

> Choosing the artifact type and loading its guide.
>
> - Choosing the artifact type and loading its guide.
> - **Done**

I'll build this as an interactive 3D scene you can open on your phone: rolling hills with wind-swept grass, sheep, and a tearable cloud.

> Deciding which leftover debug code to remove from the animation.
>
> - Loaded a skill
> - Loaded tools
> - claude-artifacts: Guide
> - claude-artifacts: List types
> - claude-artifacts: Guide
> - Finalizing the sheep's head geometry and ear placement.
> - Ran a command
> - Planning the browser test setup.
> - Created a file
> - Reviewing how held pieces handle null grabs and flock setup.
> - Ran a command
> - Checking the rendered screenshots for the game.
> - Ran a command
> - Read a file
> - Read a file
> - Refining terrain shading and distant hill heights.
> - Ran a command
> - Read a file
> - Reworking the per-pixel lighting math for the cloud.
> - Ran a command
> - Read a file
> - Deciding which leftover debug code to remove from the animation.
> - claude-artifacts: Publish files
> - **Done**

Woolgathering is live. It opens on a meadow with wind gusts rolling through the grass, five flocks of sheep grazing and wandering the hills, and clouds drifting overhead.

How it plays:

- **Pull.** Touch a cloud and drag. The piece stretches like taffy, with a neck that thins in the middle while the rest of the cloud leans toward your finger.
- **Tear.** Past a certain stretch the neck snaps. The big cloud recoils, squashes and wobbles on springs, and the piece jiggles in your hand. The missing puff grows back after about five seconds.
- **Drop.** Let go and the piece falls. It flattens on impact, puffs out, and a sheep pops up, shakes itself and walks off to join the nearest flock.
- **Look around.** Drag anywhere that isn't a cloud.

Two caveats. I tested it in a headless browser without a GPU, so I confirmed that the pull, tear and landing work but never watched it at full frame rate or on a phone. It lowers its own resolution if frames run slow. And "photorealistic" is generous for what I built. The grass and clouds hold up, but the sheep read closer to a polished animated film than a photograph.

Tell me how the pull feels once you've tried it. Tear distance, wobble and fall speed are each a single number, so they're quick to tune.

Powered by Claude Exporter (https://www.ai-chat-exporter.net)
