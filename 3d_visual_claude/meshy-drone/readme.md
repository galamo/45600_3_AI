# meshy-drone: generate the drone with Meshy, then inspect and repair it

Workshop prompt 18. A separate project: it only reads `../web-basic`, and only when you rebuild the samples.

**Nothing has been generated with Meshy yet.** No Meshy tools were connected when this was made. The prompts are ready, and the local tools were tested on a stand-in: the phase 03 drone, fused into one mesh on purpose.

## Run the local part (free, nothing is uploaded)

You need Node.js 20+ and Blender 5 in `/Applications`.

```bash
npm install
npm run plan                                      # jobs, credits, and what each one sends
npm run inspect -- models/fused-sample.glb        # shows what is wrong
npm run repair -- models/fused-sample.glb models/repaired-sample.glb --turn 270
npm run inspect -- models/repaired-sample.glb     # everything passes
npm test
```

## The jobs

| File | Makes | Credits | Sends to Meshy |
| --- | --- | --- | --- |
| `jobs/1-text-body.json` | The body without blades, from text | about 15 | Prompt, texture prompt, settings |
| `jobs/2-image-body.json` | The same body, from your image | about 15 | Your image, texture prompt, settings |
| `jobs/3-text-rotor.json` | One rotor to reuse four times (optional) | about 5 | Prompt, settings |

Prices are from [Meshy's pricing page](https://docs.meshy.ai/en/api/pricing), read on 27 December 2026. Check your balance before and after.

Why the jobs look like this:

- **The body has no blades.** Then there is nothing to cut off, and the rotors get their own pivots.
- **The model is `meshy-t2`.** Meshy describes it as making separate parts and clean topology. That is not a promise about our drone, so inspect the result.
- **Symmetry is in the words.** The old `symmetry_mode` setting no longer changes the result.
- **The image job has no shape prompt.** The API takes the shape from the image. Only the texture prompt is text.
- Each prompt fits Meshy's limit of 800 characters.

## Connect Meshy

Do this yourself, because you sign in to your own account:

```bash
claude mcp add -s user --transport http meshy https://mcp.meshy.ai/mcp
```

Then run `/mcp` in Claude Code, choose `meshy`, and choose Authenticate. Keep tool approval on, so that you confirm every paid call.

Then paste this:

```txt
In 3d_visual_claude/meshy-drone: call get_balance and get_account. Compare jobs/1-text-body.json
with the input schemas of the Meshy tools and tell me about any setting that does not exist.
Show the final prompt, settings, credits and my balance, and wait for my yes before each paid call
or upload. When it is done, save the file as models/meshy-text-body.glb, write the plan, date and
task ID to models/meshy-text-body.txt, and run npm run inspect on it.
```

`get_balance` and `get_account` are free. Check there that your plan lets you download models. Download links expire, so save the file right away.

## What to inspect

| Check | `npm run inspect` shows | What to do |
| --- | --- | --- |
| Geometry | Triangles, separate pieces, open edges | One piece means the rotors are fused |
| Seams | Stored vertices per position | Look at the seams in Blender too. A number cannot tell you if they are ugly |
| Scale | Size in meters and the factor to reach 0.32 m | `npm run repair` scales it |
| Textures | Size, type and slots | Expect color, metal/rough and normal maps |
| Pivots | The four `Rotor_*` nodes, and whether the blades are centered on them | Repair |
| Silhouette | Overlap with phase 03 from the top, front and side | Below 0.70 the shape is too different. This limit is our own choice |
| License | Text inside the file, if any | See below |

**License.** Meshy's [help center](https://help.meshy.ai/en/articles/9992001-can-i-use-my-generated-assets-for-commercial-projects) says that models from the Free plan are under CC BY 4.0, so you must credit Meshy. On a paid plan you own private models and need no credit. The terms of use page could not be read automatically. Read it before commercial use.

## If the rotors are fused

A fused rotor has no node of its own, so nothing can turn it without turning the whole drone. `blender/replace_rotors.py` fixes that:

1. It turns the drone to face front, scales it to 0.32 m and centers it.
2. It deletes the faces above each motor, inside each guard.
3. It adds `Rotor_FL`, `Rotor_FR`, `Rotor_RL` and `Rotor_RR` exactly on the hubs, with two new blades on each.
4. It puts everything under `DroneRoot` and saves a GLB.

The default measurements fit the phase 03 drone. A Meshy drone will differ, so measure it in Blender and pass `--hub`, `--inner`, `--cut` and `--rotor`. Use the angle from "Best match" as `--turn`, and check that the lens really is at the front. From the outline alone, front and back look almost the same.

Jobs 1 and 2 ask for a body without blades. Add `--no-cut` for them: the script then deletes nothing and only adds the pivots and blades. To use the rotor from job 3, replace the blades below each `Rotor_*` node in Blender.

## Result on the stand-in

| | Fused sample | After repair | Phase 03 |
| --- | --- | --- | --- |
| Span | 1.888 m | 0.320 m | 0.320 m |
| Rotors that can spin | 0 of 4 | 4 of 4 | 4 of 4 |
| Overlap from top / front / side | 1.00 / 1.00 / 1.00 | 0.97 / 1.00 / 1.00 | 1.00 |

The sample is made from the phase 03 drone, so its outline matches by design. **This proves that the tools work. It says nothing about Meshy's quality.** Add a column here when you have a real result.

`npm run samples` rebuilds the baseline and the fused sample from `../web-basic` (run `npm install` there first).
