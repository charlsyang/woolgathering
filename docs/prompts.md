# Woolgathering — Prompt Log

Curated prompts used across sessions to build and refine Woolgathering (Dec 13–15, 2026), lightly edited for typos and capitalization.

## Initial Prototype (Claude.ai)

### Sun Dec 13, 11:43 AM

Can you make a 3D demo with clouds and meadows and hills where wind breezes through the grass and creates waves in them, and on the hills there are flocks of sheep wandering? Make it with photorealistic details and vibrant dreamy colors. The key interaction is I want to be able to pull a piece of cloud off, and when I release and drop it onto the ground it will turn into a sheep. The pulling animation should feel jelly/cotton-like and have some bounciness to the big cloud when a piece is ripped off of it.

## Woolgathering 3D Demo Refinement

### Sun Dec 13, 1:41 PM

Okay, I want to continue to fine-tune this Woolgathering 3D demo.

Currently it’s only the initial chat I had with Claude and the HTML artifact it created; the chat is for your context of my original prompt and intent. Make it a more formal project with proper file structure and initialize git.

Overall scene feedback: it doesn’t feel realistic enough. Please use the following references to improve grass and cloud.

- Grass shader reference: https://github.com/MarvinSchwaibold/grass-shader
- Cloud shader reference: https://blog.maximeheckel.com/posts/real-time-cloudscapes-with-volumetric-raymarching/

For scene composition I am thinking maybe we can reference `meadow-birds-by-purelivn.jpg` in the folder, have some depth and layering instead of one flat meadow (we still need to reserve some space for the sky and clouds though, unlike the reference). And have some blur due to depth of field with smooth bokeh.

The sheep modeling also feels rough—their legs are too long, and their wool body feels too blobby. They should be seamlessly blended together into one fluffy body.

I also don’t like how the clouds are turning into the sheep. Currently the cloud dissolves and the sheep emerges from it. In my mind it should be a smooth transition where the cloud becomes more dense and firm—forming the fluffy body of the sheep—and the head and legs of the sheep pop out from the fluffy body.

We don’t have to allow camera panning; it can be a fixed angle with some slight parallax following mouse move.

### Sun Dec 13, 3:02 PM

[Attachment]

Remove all text including hinting text, top title, and sheep count.

For the terrain, it feels like the focus terrain area (where the sheep cluster) is a bit too flat and narrow. Can you add a bit of slope to it and make it occupy a bigger portion of the composition? (Screenshot annotation attached.)

The cloud texture is great. But I don’t like how the clouds are all of a similar shape, density, and size. Can we diversify the clouds? Also, I would like to have some clouds that are looser, with less defined and bounded edges, and more ethereal that connect the denser, more defined clouds—almost like fog and smoke. And also, maybe just like terrain, we should have clouds of varying degrees of spatial depth in the scene: some clouds are closer and others further away. Adjust their texture and size accordingly based on their proximity to the camera.

The transition between the cloud in the sky and the grabbed cloud when you are tearing a piece off needs to be refined. Currently it feels a bit abrupt when you pull a piece off slowly, meaning the torn-off, grabbed cloud doesn’t feel like it came off as an integrated part of the parent cloud. We can ease that transition—like the closer to the ground, the more defined the grabbed cloud’s shape is.

I also noticed some spatial incongruity with the grabbed cloud. The grabbed piece of the cloud should be bigger when it’s closer to the camera, and smaller when it’s further away in the 3D scene. Currently it breaks the z-depth by maintaining the same size even if spatially it’s not at the same depth.

For the animation transition between cloud and sheep, I don’t like how the sheep jumps and then shakes after the head and legs grow out of the body. The jump should happen at the same time as the head and legs growing out of the body. Remove the shaking.

And then for the sheep itself, the legs look too straight and simplistic—please research the biological anatomy of a sheep’s legs and make them realistic. Search for whether there’s a high-quality 3D model asset you can reference or use for the legs; don’t change the other parts of the sheep.

The sheep motion—turning, walking, and wandering on the meadow—also feels too mechanical. Please make it more natural and lifelike.

### Sun Dec 13, 3:30 PM

[Attachment]

I don’t like how the misty veils look—they are too intense, opaque, and heavy. Can you make them feel lighter, more transparent, and ethereal? They should be more diffuse and almost invisible.

The focus terrain still feels a bit too flat and the grass too “neat” and “orderly”; the silhouette of the slope line feels too clean and straight. Can we improve the topology and make the terrain shape and grass even more realistic? Reference Marvin’s grass shader closely. If you are not sure, provide controls for me to tune.

Also, what’s governing the sheep’s movement? They don’t seem to be aware of each other’s position and are constantly pushing others out of the way. Can you make their movement more physics-bound and spatially aware?

There’s a bug when the cloud morphs into a sheep where, when the sheep jumps, the cloud bleeds out at the bottom. Please fix.

### Sun Dec 13, 3:56 PM

The previous version of the grass color feels better, more dreamy and vibrant—the current one seems a bit yellow. Also, what are the black spots on the grass? Shadows? Somehow it feels less aesthetically pleasing; can we reduce it somehow? Maybe just keep the terrain and shape of the grass, but switch the color back to the previous version.

For the animation tearing off the cloud: I realize why it doesn’t feel right. When the grabbed cloud is torn off the cloud, it just instantly turns into a circular shape. Instead, it should stretch first, come off more elongated, and bounce into the circular shape. The tear-off should feel elastic.

For tuning, just change the bokeh aperture to 2.

There are some black shapes that are constantly flashing on the screen. Is this a performance issue? Can you fix that?

### Sun Dec 13, 4:16 PM

[Attachment]

Grass feels sparse in some spots—can you make it more evenly dense and cover the ground fully without revealing earth below?

There’s some glitch for the cloud when I tear off a piece quickly that feels unnatural. It feels like the grabbed cloud shows up too abruptly: the previous frame what’s dragged is a small piece, and then the next frame the grabbed cloud suddenly appears and is much larger than the originally grabbed piece from the parent. Can you brainstorm ways we can make it feel more like we are tearing a part of the parent off? Currently the grabbed cloud doesn’t feel like it comes off the parent cloud directly—just a bolted-on asset. How can we make it feel less disjointed and more natural?

### Sun Dec 13, 4:32 PM

[Attachment]

Remove all current tuning controls, and update the controls to give me control over the diversity of the shape and density of the cloud—I don’t like how it currently is all triangular/dumpling-shaped with a flat bottom. Some should feel more diffuse and loosely formed than others. And give me control over the color of the meadow (it currently feels too light and bright and too fake). Also see attached screenshot on adding some flowers.

### Sun Dec 13, 4:42 PM

[Attachment]

Use these meadow color settings, but restore the cloud to the previous version.

## Adding Music, Spatial Audio & DialKit Controls

### Mon Dec 14, 8:45 PM

Meanwhile, let’s add some music and sound effects to the scene. Where should we start?

### Mon Dec 14, 8:49 PM

Let’s start with procedural first. I don’t know what things would need external sound effects assets. Let me know and I can go find some. For example, I think maybe for the background music we need a better file?

Yeah, I think Ghibli or pastoral acoustic sound or dreamy ambient sounds are good. Just more healing kind of sounds.

### Mon Dec 14, 9:05 PM

[Attachment]

I’m a bit confused about the control. Does “master” mean all of the sounds combined together? And for each of the individual sliders for each of the parts of the sounds, I’m a bit confused—even when I turn the music or ambience to zero, or sound effects to zero, that part of the track is not muted.

For sheep bleat we can use this attached file. We can also use the grass step when the hatched sheep drops on the meadow.

### Mon Dec 14, 9:33 PM

[Attachment]

Let’s remove that synthetic chime when the sheep hatches.

Also, the sheep sound feels too loud—can you give me more granular control on volume?

I added 2 background music options; let’s wire them up and let me try them out in the panel.

### Mon Dec 14, 9:41 PM

Can we configure the grass landing and hatch bleats to be spatially aware? So the closer it is to the camera, the louder the sound should be, right? And the further we drop the clouds, the quieter the landing and the bleats should be.

### Mon Dec 14, 9:46 PM

[Attachment]

Hey, there are some bugs. When I drop the clouds pretty close to the camera, sometimes it will be missing the bleat sound or the grass landing sound. Can you take a look to see if there are any bugs in the code? For example, if we land too closely, one immediately after another, would there be any issue with playing sounds in parallel? Things like that. I don’t know why sometimes we are missing a sound effect.

### Mon Dec 14, 9:49 PM

[Attachment]

Can you update the defaults to this?

### Mon Dec 14, 9:51 PM

Let’s make the 2nd grass landing sound after the sheep jump much lighter than the first one (dropped as cloud) and change grass landing to 0.6.

### Mon Dec 14, 9:54 PM

Change music to flute by default.

## Mobile Gyroscope Parallax Support

### Mon Dec 14, 8:46 PM

On mobile, let’s add gyroscope support to enable parallax.

## Sheep Pop-to-Cloud & Petting Hearts

### Mon Dec 14, 10:27 PM

OK, so I want to add this new interaction where when you long press or long click a sheep, you can pop the sheep back into a cloud. Basically when you long press the sheep, it will inflate and morph back to the grabbed cloud (the body becomes cloud and fully submerges the head and legs). Then it will poof and dissolve into a few smaller cloud parts and dissolve into the air.

### Mon Dec 14, 10:43 PM

So I noticed that when I start a long press, the sheep’s body is actually shrinking and minimizing to the bottom to give way to the cloud shape. I feel like this feels a little bit wrong because it should feel like the sheep’s body is actually inflating and expanding instead of shrinking, and then its body gradually forms into the cloud.

And then the second detail is that I feel like the cloud’s edge becomes too undefined too quickly. Remember we have a mechanism where when the cloud is further from the ground, closer to the sky, it is more like a cloud shape—the edge is more blurry, more undefined, more diffuse—and when it’s closer to the ground, the edge is more defined and more bounded.

I think it’s a similar, reverse process when we pop a sheep. Its body will inflate and become larger and gradually turn first into a more defined shape—almost like the cloud that we dropped to the ground to hatch a sheep—and then gradually turn back into a cloud with a less defined shape that’s closer to when we just picked it from the cloud. Currently, it turns from the wool body shape to that blurry cloud too quickly.

### Mon Dec 14, 10:48 PM

I’m not sure if it’s the animation curve, but it feels a little bit off. When we are popping the sheep, there’s a very distinct phase where you can feel it turn from a more defined cloud to a more diffused cloud. So I wonder if there is something that we can tune there to make that transition more smooth and natural. Maybe it’s some sort of motion curve thing—it feels like we stop briefly or slow down a little bit when the sheep turns into the defined cloud right before it becomes more diffused, so it feels like we are not connecting the two phases of that cloud very well. I wonder if we can interpolate them more naturally so that they run on the same curve and we don’t feel that there are two phases—they just blend into one. And also, we should slightly decrease the opacity when the cloud becomes less defined and more diffused, and then eventually breaks into smaller parts. Something to think about.

### Mon Dec 14, 10:55 PM

Okay, this is maybe a little bit nitpicky, but I feel like the size of the parts that the diffused cloud disintegrates into doesn’t feel like it matches the actual body. Let me rephrase it: when we pop the sheep, the body expands into this diffused cloud, and then when this diffused cloud pops, it disintegrates and separates into different smaller clouds. There’s some discontinuity between the size of that parent cloud and the small parts that it disintegrates into—somehow, it feels like those smaller parts in total are smaller than the parent. Maybe we can tune that a little bit so that the parts feel like they actually are the bigger cloud disintegrating into smaller ones, instead of the bigger one disappearing and the smaller ones showing up. I feel like there is a little bit of disconnection there that we can improve.

### Mon Dec 14, 11:01 PM

Nice, can we also add a new feature to pet sheep when users are on desktop? Basically on desktop, when users hover on a sheep, we show a grab pointer, and when they hover the mouse on the sheep and move the pointer back and forth on it—like rubbing it—we can maybe make the sheep bleat and design some cute movement on the sheep to make it look like it’s enjoying it and feels comfortable.

### Mon Dec 14, 11:13 PM

Idk if I like that it wiggles/sways when it’s pet—maybe just stand still. Can we remove it?

Also, can we make the threshold less sensitive so it won’t respond to moving the cursor back and forth on screen quickly?

Let’s try to add some small pink heart particles floating out from above its head when it’s pet. The pink hearts can have a slight glowing aura to them, just lightly like the grabbed cloud. Give it a dreamy feeling.

### Mon Dec 14, 11:21 PM

I don’t like how we have one heart after another and all the hearts have the same shape. Can we make them show up in bursts, with every burst having one bigger heart and a couple of smaller ones? They are kind of companion hearts that are a lot smaller and feel like they almost sparkle. And for every rub that a user initiates, maybe just have one burst—one big burst instead of continuously bursting out hearts. And reduce the strength of the glow around the heart.

### Mon Dec 14, 11:25 PM

Can we make the heart particles immune from the wind system so they don’t get blown away? They can just go straight up or something and then dissolve and fade out—they don’t have to be blown away and change directions and rotations. Because they’re metaphorical and not in the physical world, they don’t need to be bound by the physical system of the real world.

And then I feel like sometimes the smaller hearts overlap with the bigger hearts, which makes it less clear what’s bursting out. Can we add some clearance around the bigger hearts or make the smaller hearts follow the big hearts so that they don’t clash into each other?

### Mon Dec 14, 11:30 PM

[Attachment]

Can we make the heart shape more organic like this one? And I still want the bigger shape to come out first with the rest behind or floating like a trail.

I don’t like how the other hearts are always at the four corners surrounding the big heart—it feels too rigid. It should feel like a meteor kind of composition where the big one leads the smaller ones, and the smaller ones can randomize in size within a range too.

### Mon Dec 14, 11:38 PM

I feel like the companion hearts or the trailing hearts can be even a bit smaller. And then can we increase the saturation and brightness of the pink color and make their edges glow a little bit more?

And then can you give me a link to try on mobile?

### Mon Dec 14, 11:44 PM

Feel like maybe the whole burst needs to be smaller. Can you just give me some controls for color, glow, distance, size, and all the randomization controls?

### Tue Dec 15, 12:06 AM

Okay, so when we are popping the sheep, it feels like the diffuse cloud when it’s disintegrating into the smaller clouds still feels slightly off to me, where the motion of inflation—the expansion—does not continue into the disintegrated clouds. It feels like that force of expansion and inflation somehow stalls and then restarts as those disintegrated clouds. I feel like there should be a sense of continuation and inertia: when the cloud is expanding, the disintegrated cloud parts should carry over that smooth outward motion, if that makes sense.

### Tue Dec 15, 12:13 AM

This is worse, let’s reverse.

## Pixel Art Sheep Favicon

### Mon Dec 14, 10:32 PM

Let’s use Nano Banana 3 to create a pixel art style sheep as the favicon for the site.

## Mobile Tilt Controls & Wool-to-Cloud Crossfade

### Tue Dec 15, 12:42 AM

Hey, for the tilt prompt on mobile let’s not make a pill button at the bottom center—just stack it vertically on top of the sound button as another icon button. Let’s use the Lucide icon library: `rotate-3d` for gyro, and `volume-x` and `volume-2` for sound toggle.

### Tue Dec 15, 1:01 AM

OK, so I feel like when I long press the sheep, when it starts turning into the cloud and inflating, the transition between the wool body and the cloud still feels a little bit abrupt because the colors are slightly different—the cloud is a lot more white, so there is a stark contrast. The previous frame is the wool, and the next frame it becomes a cloud, so there’s this blinking. I wonder if it’s possible to smooth out that experience where the body is inflating and then fading out. I don’t want to prescribe how you do it because I don’t know if they are the same thing or not, but I just want that transition to be more smooth so it doesn’t feel like the body disappears on one frame and becomes the cloud on the next. Maybe the color can transition slowly from the body to the cloud, if that makes sense. Ask me if you have any clarifying questions if you need to.
