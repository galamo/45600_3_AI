# Claude in 3D: presenter notes

24 cards, 90 minutes. Module times: 10 + 25 + 25 + 20 + 10. Prompt numbers refer to the files in `Claude-3D-Prompts`.

Before class, run the labs you plan to demo and keep the finished folders as checkpoints. Never wait on a slow render live. Anything marked **Optional** is the first thing to drop if you run late.

---

## Module 1 · Choose the deliverable · 10 minutes

### 01 · Claude in 3D · 2 min
**Explain:** We make the same drone twice, once as a live 3D scene and once as a film. In the viewer, the browser computes new pixels whenever the camera moves. In the film, each pixel was decided at render time, so there is no scene left to orbit.
**Ask:** Which output lets a customer inspect the underside? **Answer:** The rotatable viewer. A movie stores finished frames, so it has no geometry or camera and cannot have orbit controls.
**Transition:** If the outputs differ this much, the routes to them must differ too.

### 02 · One brief can take four routes · 3 min
**Explain:** Read the table by column. Ask three questions of every route: who creates the geometry, who renders the pixels, who encodes the video. Routes one and two end in the browser. Routes three and four end in an MP4. Remotion reuses React components, renders them in a headless browser and encodes the result.
**Ask:** In the Blender to GLB route, who renders the final pixels? **Answer:** The visitor's browser. Blender only authored the asset.
**Transition:** Now, which Claude surface can do each of these jobs?
**Sources:** [Remotion with Three.js](https://www.remotion.dev/docs/three), [Blender animation rendering](https://docs.blender.org/manual/en/latest/render/output/animation.html)

### 03 · Pick the Claude surface that can reach the work · 2 min
**Explain:** Chat is good for planning. Claude Code edits and runs files in a project. MCP connects Claude to other apps through tools you configure. A bpy script is plain Python that rebuilds a Blender scene the same way every time.
**Demo · Prompt 01** (`Setup/01-Capabilities.md`)
- **Action:** Run the read-only check in Claude Code.
- **Expect:** A list of Node, Blender, FFmpeg and ffprobe versions, with missing items marked and nothing installed.
- **Likely failure:** Blender is reported missing because it is not on the PATH.
- **Recovery:** Check the app bundle at `/Applications/Blender.app/Contents/MacOS/Blender`.

**Ask:** Does Claude always have access to Blender? **Answer:** No. It depends on which tools are configured in that session.
**Transition:** We know what we can reach. Next we choose what we should use.
**Sources:** [MCP introduction](https://modelcontextprotocol.io/), [MCP in Claude Code](https://code.claude.com/docs/en/mcp)

### 04 · Requirements choose the tool · 3 min
**Explain:** Start from the need, not the tool. Interaction points to Three.js or Babylon.js. Controlled lighting and art direction point to Blender. Exact dimensions point to OpenSCAD, where the part is defined by parameters. Meshy produces a first mesh quickly, and you pay in cleanup and credits. None of these is best overall.
**Demo · Prompt 02** (`Setup/02-Storyboard.md`)
- **Action:** Ask for the production brief.
- **Expect:** A chosen route for each goal, a node tree with four rotor pivots, and acceptance checks.
- **Likely failure:** The brief is vague about axes.
- **Recovery:** Ask for the Blender Z-up to glTF Y-up mapping explicitly.

**Ask:** A client needs a bracket that fits a 34 mm slot. Where do you start? **Answer:** OpenSCAD, because the dimension is the requirement.
**Transition:** We start with the browser, so let's open up a scene.
**Sources:** [Babylon.js](https://doc.babylonjs.com/), [OpenSCAD](https://openscad.org/documentation.html), [Meshy MCP](https://docs.meshy.ai/en/api/remote-mcp)

---

## Module 2 · Build and animate in the browser · 25 minutes

### 05 · A scene is five parts working together · 3 min
**Explain:** A mesh is geometry plus material. A scene adds lights and a hierarchy. The camera and renderer turn it into pixels. Local space is measured from the parent, world space from the scene origin. A blade spins properly because its hub's origin is at the center of rotation.
**Ask:** What happens if a blade is parented to the body, not its hub? **Answer:** Spinning the hub no longer moves the blade. If you then rotate the body to compensate, the whole drone turns.
**Transition:** Let's build it.

### 06 · The render loop redraws the scene every frame · 5 min
**Explain:** `setAnimationLoop` calls our function before each repaint. Damping only works if `controls.update()` runs in that loop. On resize, set the camera aspect, call `updateProjectionMatrix()`, then resize the renderer.
**Demo · Prompt 03** (`Web/03-ThreeJS-Object.md`)
- **Action:** Open the `web-basic` checkpoint, drag to the underside, toggle wireframe, resize.
- **Expect:** The whole drone fits at startup and keeps its proportions.
- **Likely failure:** A blank canvas.
- **Recovery:** Check the console, then camera position and clipping planes against the model bounds.

**Ask:** Why can metal look black? **Answer:** Metal has almost no diffuse color. It shows reflections, so with no environment there is nothing to reflect.
**Transition:** It is visible. Now make it move correctly.
**Source:** [OrbitControls](https://threejs.org/docs/pages/OrbitControls.html)

### 07 · Elapsed time keeps motion consistent · 4 min
**Explain:** Adding 12° per frame gives 360° in a second at 30 fps, but 720° at 60 fps. Multiplying angular speed by elapsed seconds gives 720° on both. Two turns per second is 720° per second.
**Demo · Prompt 04** (`Web/04-ThreeJS-Motion.md`)
- **Action:** Rotate the wrong parent, then the hub. Pause, scrub and change speed.
- **Expect:** The wrong parent makes the rotor orbit the body. The hub spins it in place.
- **Likely failure:** The rotor jumps after returning to a background tab.
- **Recovery:** Use one accumulated simulation clock and cap long gaps.

**Ask:** At 12° per frame, how far does the rotor turn in one second at 120 fps? **Answer:** 1,440°, twice the intended speed.
**Transition:** Next, the same motion inside React.

### 08 · React owns the UI, refs own the frames · 5 min
**Explain:** Changing React state on every frame would re-render components constantly. State holds things people choose, such as power and finish. The ref lets `useFrame` change the rotor directly. `delta` is the seconds since the last frame, so 4π × delta is two turns per second.
**Demo · Prompt 05** (`Web/05-React-Three-Fiber.md`)
- **Action:** Toggle power off and on twice, then change the finish.
- **Expect:** The rotor stops and continues from the same angle at the same speed.
- **Likely failure:** The speed doubles after a toggle or remount.
- **Recovery:** Look for a second loop that is updating the same rotor.

**Ask:** Where should the rotor angle live? **Answer:** On the object, through a ref, not in React state.
**Transition:** So far one thing moves the rotor. What if two things want the camera?
**Sources:** [R3F animations](https://r3f.docs.pmnd.rs/tutorials/basic-animations), [Drei](https://drei.docs.pmnd.rs/)

### 09 · Give every animated property one owner · 4 min
**Explain:** If GSAP and OrbitControls both write the camera, they fight and the shot shakes. During the shot, GSAP writes the camera and the look-at target. Before giving input back, copy the final target into the controls, call `update()`, then enable them.
**Demo · Prompt 06** (`Web/06-GSAP-Reveal.md`)
- **Action:** Play, Skip, then orbit by hand. Replay twice.
- **Expect:** The same end pose each time and no jump when the controls return.
- **Likely failure:** The camera snaps when controls are restored.
- **Recovery:** Sync the controls' target before enabling them.

**Ask:** Who owns the camera at second two? **Answer:** GSAP. OrbitControls is disabled.
**Transition:** The motion works here. Can we send it to someone else?
**Source:** [GSAP](https://gsap.com/docs/v3/)

### 10 · A GLB carries clips, not your code · 4 min
**Explain:** GLB is a data file. It holds nodes, meshes, materials and animation tracks. It cannot hold your JavaScript loop or click handlers. To export the spin, describe it as an `AnimationClip` and pass it in `animations`.
**Demo · Prompt 07** (`Web/07-Export-GLB.md`)
- **Action:** Download the file, open it in the clean viewer and read the clip names.
- **Expect:** One clip called Spin, one second long, moving four rotors. No floor or camera.
- **Likely failure:** The model loads but there are no clips.
- **Recovery:** Pass the clip explicitly in the exporter options, then export again.

**Ask:** Why sample several rotations and not only start and end? **Answer:** After full turns the start and end orientations are identical, so the animation would show no movement.
**Transition:** We have built with code. Now we let Claude direct Blender.
**Source:** [GLTFExporter](https://threejs.org/docs/pages/GLTFExporter.html)

---

## Module 3 · Direct Blender with Claude · 25 minutes

### 11 · Two routes let Claude drive Blender · 4 min
**Explain:** The live bridge has two parts: an MCP server that Claude talks to, and an add-on inside Blender that receives the commands. It is good for exploring. The background route runs a versioned bpy file in a fresh Blender process. It is easier to review and repeat.
**Safety:** The bridge on this card is a community project, not an Anthropic or Blender product. It runs Python inside Blender, and a code-injection issue was published for it as [CVE-2026-10661](https://nvd.nist.gov/vuln/detail/CVE-2026-10661). Keep it local, check the current version first, and work on a copy.
**Demo · Prompt 08** (`Blender/08-MCP-or-Python.md`)
- **Action:** Create a small test cube in a disposable scene.
- **Expect:** The cube's name and measured bounds come back.
- **Likely failure:** The bridge refuses the connection.
- **Recovery:** Run the same test as a background script.

**Ask:** Which route would you put in version control? **Answer:** The bpy script.
**Transition:** Either route can build the drone.
**Sources:** [Community bridge](https://github.com/ahujasid/blender-mcp), [Blender Python API](https://docs.blender.org/api/current/)

### 12 · Bevels make edges catch light · 5 min
**Explain:** Real edges are never perfectly sharp. A small bevel gives light a surface to catch, so the outline reads. Work in meters, so 0.32 means 32 cm. Put each hub's origin at its spin center and name it Rotor_FL, Rotor_FR, Rotor_RL or Rotor_RR.
**Demo · Prompt 09** (`Blender/09-Model.md`)
- **Action:** Open the finished model and compare edges with the bevel modifier on and off.
- **Expect:** The same silhouette, with a clear highlight only on the beveled version.
- **Likely failure:** Rerunning the script duplicates the drone.
- **Recovery:** Have the script clear only its own collection before building.

**Ask:** What changes when the model never has to load in a browser? **Answer:** You can use many more polygons and heavier materials, because render time replaces download size as the limit.
**Transition:** A good edge still needs good light.

### 13 · Light first, then judge the material · 4 min
**Explain:** Key shapes the body, fill opens the shadows, rim separates it from the dark background. Roughness controls how sharp reflections are. Metallic controls whether the surface behaves like metal. Compare them only at the same exposure. EEVEE is the fast preview, and Cycles traces light paths, so it shows noise until it has enough samples.
**Demo · Prompt 10** (`Blender/10-Studio.md`)
- **Action:** Show the two roughness variants, then the EEVEE and Cycles stills.
- **Expect:** Different highlights with the same brightness. Read out the render times measured on this Mac.
- **Likely failure:** The highlight is pure white.
- **Recovery:** Lower the key light, not the exposure of one variant.

**Ask:** Why keep the exposure fixed? **Answer:** Otherwise you cannot tell a material change from a lighting change.
**Transition:** The still works. Now give it four seconds.

### 14 · 120 frames tell a three-beat story · 4 min
**Explain:** Blender starts at frame 1, so time is (frame − 1) ÷ 30. Frame 31 is one second and frame 91 is three. Frame 120 starts at 3.97 s and stays on screen until 4.00 s. Rotors need linear curves because easing would make them slow down at each key. The camera needs easing to feel like a real move.
**Demo · Prompt 11** (`Blender/11-Keyframes.md`)
- **Action:** Show the proofs at 1, 31, 91 and 120, then the graph editor.
- **Expect:** Straight rotor curves and S-shaped camera curves.
- **Likely failure:** The rotors pulse.
- **Recovery:** Set their interpolation to linear.

**Ask:** Why might there be a key at frame 121? **Answer:** It completes the spin just outside the render range, so the motion stays continuous.
**Transition:** Send this animation back to the browser.

### 15 · Export the asset, leave the studio behind · 4 min
**Explain:** Select DroneRoot and its children only. Forced sampling writes the evaluated transforms, which keeps fast spins and constrained motion. glTF understands a PBR subset of the Principled material. Procedural patterns must be baked into textures first. `export_yup` converts the axes, so don't rotate the model again yourself.
**Demo · Prompt 12** (`Blender/12-Animated-GLB.md`)
- **Action:** Export, then reimport into a clean scene.
- **Expect:** Matching bounds, lens direction and rotor names, without lights or camera.
- **Likely failure:** The material turns flat gray.
- **Recovery:** Bake the procedural texture, connect the image and export again.

**Check the duration:** In a small test in Blender 5.3.1, keys at frames 1 and 121 exported with a last key time of 4.03 s, not 4.00 s, because frame 1 was written as 0.03 s. Report the actual number.
**Ask:** What happens to a constraint? **Answer:** The constraint itself is not exported. Only its sampled motion survives.
**Transition:** The file is ready. Does it play?
**Source:** [glTF in the Blender manual](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html)

### 16 · A stuck rotor is a broken chain · 4 min
**Explain:** A clip contains tracks. Each track names a target node and a property. If any link is missing, nothing moves. The code plays only the first clip, so if Blender exported one clip per rotor, only one rotor turns.
**Demo · Prompt 13** (`Blender/13-React-Playback.md`)
- **Action:** Load the GLB, show the clip names and duration, then play, pause and change the speed.
- **Expect:** Four spinning hubs with fixed guards.
- **Likely failure:** The model is still.
- **Recovery:** Check in order: does `names` contain a clip, does the clip contain tracks, do the track targets match node names?

**Ask:** The clip has four tracks and nothing moves. What do you check next? **Answer:** Whether the track targets match the nodes under the mixer's root.
**Transition:** That finishes the interactive route. Now the film.
**Source:** [Drei](https://drei.docs.pmnd.rs/)

---

## Module 4 · Produce video · 20 minutes

### 17 · Render frames first, encode second · 5 min
**Explain:** Rendering is slow and encoding is quick, so keep them separate. If frame 61 is damaged, render only frame 61. If a render straight to MP4 fails, you may lose the whole file.
**Ask:** 120 frames at a hypothetical 2 seconds each. How long? **Answer:** 240 seconds, or 4 minutes. This is an example, not a measurement.
**Demo · Prompt 14** (`Video/14-Render-Frames.md`)
- **Action:** Open the pre-rendered folder and run the validation.
- **Expect:** `drone_0001.png` to `drone_0120.png`, all 1920×1080 and readable.
- **Likely failure:** A missing or half-written frame.
- **Recovery:** Delete and render that frame again with the same settings.

**Transition:** All 120 are good, so we encode.
**Source:** [Blender animation rendering](https://docs.blender.org/manual/en/latest/render/output/animation.html)

### 18 · One command turns 120 PNGs into a film · 5 min
**Explain:** `-framerate 30` comes before the input because it says how fast to read the images. `%04d` matches four digits. `yuv420p` is the widely playable pixel format. `+faststart` moves the index to the front so playback can begin before the download finishes.
**Demo · Prompt 15** (`Video/15-FFmpeg-MP4.md`)
- **Action:** Run the command, then this check:

```bash
ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=width,height,r_frame_rate,nb_read_frames,duration -of default=nw=1 video/drone.mp4
```

- **Expect:** 1920, 1080, 30/1, 120 frames and 4.000000 seconds.
- **Likely failure:** "No such file or directory" for the pattern.
- **Recovery:** Check the folder, the four-digit names and the start number.

**Verified:** This command was run on a 120-frame test pattern with FFmpeg 9.1, and ffprobe returned exactly those values.
**Ask:** What goes wrong if you leave out `-framerate 30`? **Answer:** FFmpeg reads images at 25 fps by default, so the film lasts 4.8 seconds.
**Transition:** What if we never open Blender?
**Source:** [FFmpeg](https://ffmpeg.org/ffmpeg.html)

### 19 · Offline video needs time from the frame number · 5 min
**Explain:** An offline renderer may take five seconds on one frame and may render frames out of order. A clock would give the wrong pose. The frame number always gives the same pose. Remotion counts 0–119 and Blender 1–120, and both are 120 frames.
**Demo · Prompt 16** (`Video/16-Remotion.md`)
- **Action:** Render frames 119, 0, 90 and 30 in that order, then render 90 again.
- **Expect:** Both copies of frame 90 match.
- **Likely failure:** The rotor is still or jumps in the render.
- **Recovery:** Replace `useFrame` animation with values from `useCurrentFrame`. If the canvas is blank, check headless WebGL.

**Ask:** Why divide by `durationInFrames - 1`? **Answer:** The last frame is 119, so progress ends at exactly 1.
**Transition:** We have a film. Where does it go?
**Source:** [ThreeCanvas](https://www.remotion.dev/docs/three-canvas)

### 20 · The splash must never block the login · 5 min
**Explain:** The film is decoration and the login is the task. The form is usable from the first moment. The browser may reject `play()`, so catch the promise and keep the poster. Respect reduced motion, and stop after four seconds at most.
**Demo · Prompt 17** (`Video/17-Login-Splash.md`)
- **Action:** Load the page, press Tab to Skip, then test a missing file and reduced motion. Use no real credentials.
- **Expect:** The login works in every case and the layout does not move.
- **Likely failure:** The film does not start.
- **Recovery:** Check `muted` and `playsInline`, and confirm that the poster stays visible.

**Ask:** Would you use the GLB viewer here? **Answer:** Usually not. Nobody needs to inspect the drone to log in, so compare the file sizes and choose the lighter result.
**Transition:** You have seen every route. Now choose and defend one.
**Source:** [HTMLMediaElement.play()](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play)

---

## Module 5 · Choose and defend a workflow · 10 minutes

### 21 · Generated meshes still need an inspection · 2 min · Optional demo
**Explain:** Use the same brief for both. Words leave the shape open. An image fixes the look from one side and the tool guesses the rest. Inspect the topology, texture seams, usage rights and whether the rotors are separate parts.
**Demo · Prompt 18** (`Alternatives/18-Meshy-MCP.md`)
- **Action:** Show the two written prompts. Generate only if you approved the credits in advance.
- **Expect:** A mesh to inspect, or two ready-to-use prompts.
- **Likely failure:** Rotors are fused to the body.
- **Recovery:** Remove them in Blender and add procedural blades with named hubs.

**Branches:** Prompt 19 builds the drone in Babylon.js. Prompt 20 makes a parametric display stand in OpenSCAD.
**Ask:** Why do fused rotors matter? **Answer:** They have no separate pivot, so they cannot spin.
**Transition:** Something always breaks, so let's practise finding out why.
**Sources:** [Meshy MCP](https://docs.meshy.ai/en/api/remote-mcp), [Meshy overview](https://www.meshy.ai/mcp)

### 22 · One test separates each cause · 3 min
**Explain:** A good test gives a different result for each possible cause. For black metal, try a matte material. If the matte version looks normal, the lights work and only reflections are missing, so add an environment. If it is black too, check the lights and normals. For a slow device, halve the pixel ratio. If it speeds up, the pixel count was the limit, so cap it. For washed-out film, compare a decoded frame with its PNG. If the PNG is also pale, the problem is in the render, not the encode.
**Demo · Prompt 21** (`Teaching/21-Debug-Clinic.md`)
- **Action:** Break one thing in a disposable copy, such as the environment.
- **Expect:** The class names the test before the fix.
- **Likely failure:** People change several things at once.
- **Recovery:** Restore the copy and change one thing.

**Ask:** Motion is faster on one laptop. Which test? **Answer:** Run at two frame rates. If the speed changes, the motion is per frame, not per second.
**Transition:** Your turn.

### 23 · Your turn: a folding desk lamp · 3 min
**Run it:** Pairs, three minutes. Give half the room a shopper who wants to rotate the lamp, and half a homepage visitor who sees a four-second hero.
**Prompt 22** (`Teaching/22-Capstone.md`)
**Rubric, one point each**
1. Correct hierarchy: base → lower arm → upper arm → shade.
2. Repeatable motion: the pose depends on time and stays within the limits.
3. Appropriate output for the stated need.
4. A stated way to verify playback.

**Model answer:** Put a pivot at each joint, not in the middle of an arm. Animate the elbow from 20° to 110° over 0–3 s with easing, then hold for one second. The shopper gets a GLB and the visitor gets an MP4. Check the clip name and end pose for the GLB, and 120 frames and 4.00 s for the MP4. The angles are one example, and any justified limits earn the point.
**Likely failure:** The arm stretches or slides off. **Recovery:** Move the pivot to the joint and rotate only.
**Ask:** What should happen to the shade when the elbow bends? **Answer:** It moves with the upper arm because it is its child.
**Transition:** Three last questions.

### 24 · Can you defend your route? · 2 min
**Answers**
1. The browser runtime owns interactivity: Three.js, usually through React Three Fiber here, or Babylon.js.
2. Meshes, hierarchy, supported PBR materials, textures and animation clips. The render loop, event handlers, constraints and unbaked procedural shaders do not.
3. 4 × 30 = 120 frames.

**Close:** To make a prompt set for another object, use `00B-Generate-Phase-Prompts.md`.

---

## Source notes

- Two links in the original brief returned "not found" on 27 December 2026. The Blender glTF page is now at `addons/scene_gltf2.html`, and the community bridge is at `github.com/ahujasid/blender-mcp`. The notes use the working addresses.
- The Gamma and Meshy marketing pages refused an automated check, so open those two in a browser before class. The Meshy documentation link works.
