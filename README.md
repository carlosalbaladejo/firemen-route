# Firemen Route

[Play on GitHub Pages](https://carlosalbaladejo.github.io/firemen-route/).

A Spanish route-programming game for Link Arcade. Enter a sequence of compass
directions without a cursor, route preview, or validation. The map stays still
until the player runs the program.

| Controller | Keyboard | Action |
| --- | --- | --- |
| D-pad | Arrow keys | Append an up/down/left/right instruction |
| Square | Z / Backspace | Undo the last instruction or go back |
| Triangle | C / R | Run the program |
| Cross | X / Enter | Confirm the result or menu choice |
| Select / Start | V / Escape | Mission options / pause |

The 2D planner and the oblique simulation share the same generated road network.
Streets run on the compass axes. Subdivisions of unequal size and T-junctions
keep the network from becoming a uniform grid. Each junction allows no more than
one road per direction. A blocked direction stops execution at the last reached
junction; the invalid arrow is marked only during the simulation. The truck
sprays the final building. The program can be corrected without changing the map.

The six missions increase the shortest route from three to eight streets.
Progress and the generated seed are saved on the game's origin.

Serve only `docs/` and import the launch URL with **Add by URL**. The manifest and
cover are same-origin. Tap the note if the WebView needs a direct audio gesture.

```sh
python3 -m http.server 8098 --bind 127.0.0.1 --directory docs
```
