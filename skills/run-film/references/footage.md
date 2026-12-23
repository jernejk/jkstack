# Footage: when the vault has no picture that proves it

A film stands on its pictures. Most runs leave test screenshots: small, all of the same view, taken to check something else. Five minutes of filming the product itself help more than any effect.

## The same view, before and now

1. Get the old version: a tag, the commit before the run, or the public site while the new one is still a preview. Check it out into a worktree of its own; never touch the folder an agent works in.
2. Open both with the same size, the same state and the same input. Give a game a fixed seed and the same key times. Give a page the same data.
3. Take both with the same script, at the same moment. If anything else differs, use `pair` and say so.

The old version cannot be built any more? Undo the fix in a copy, film that, and put `"tag": "Reconstruction"` on the scene.

## How to film

- **1920 × 1080 or larger**, device scale 2 for pages with text. A phone view: 390 × 844 at scale 3. A 960-pixel picture that fills the screen looks soft.
- **Close.** On a phone the film is 390 pixels wide. If the thing you mean is smaller than a tenth of the picture, move closer or give the scene a `focus` and a `zoom`.
- **Clips of 4 to 10 seconds**, with a second to spare at both ends. For smooth motion draw the frames one by one with a clock you control instead of recording the screen live.
- **Not out of a finished trailer.** It brings its own captions, and yours then says the same thing twice. Take the raw clip, or crop to the product with `focus` and `zoom`. If the trailer tells it well, show it as the result and stay quiet.
- **One thing moves.** Hide the cursor, the frame counter, notifications and test panels.
- Look at each clip up to its last used picture, corners too. Names, faces, other people's work and private addresses hide in corners.

Put the file next to `film.json` or into the vault (`python3 live/vault.py add clip.mp4 --caption "Search, after the fix"`), then name it in the scene.

A browser you can script (Playwright, a preview tool of your harness, a simulator) is enough. For a command-line tool, print the real output and show it with `code`. For a sound, record what the product plays, not the file it plays from.

## Nothing to see at all

Backend work, an audit, a migration. Don't decorate. The drawn scenes are the pictures: `hunt`, `flow`, `count`, `code`, `list`. Set `"look": {"mode": "light"}` or a `hue` that belongs to the project, and leave `hero` out.
