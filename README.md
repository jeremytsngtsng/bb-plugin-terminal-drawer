# bb-plugin-terminal-drawer

A terminal drawer at the bottom of each bb thread pane. It opens a shell like
the one bb's "Start terminal" opens, in the thread's environment.

## Use

- Toggle with Cmd+B on macOS, or the bottom-panel button left of the
  right-panel button.
- On touch screens, drag to scroll and use the key bar under the terminal (Esc,
  Tab, Ctrl, arrows, Enter; More shows ^C, ^D, Home, End, Paste and the keyboard
  switch). Ctrl applies to the next key.
- Split right or down, up to 4 panes. Two or more terminals show a list.
- `+` opens the default shell in the drawer. The chevron beside it opens the
  launch menu: "Default shell", then the terminal apps bb detects on this
  machine. Choosing an app opens it in its own window at the thread's folder.
  If a thread works in several environments, the menu also picks one.
- Closing a terminal asks first and ends its shell; hiding the drawer does not.
  A shell that exits with code 0 closes its pane.
- Drag the top edge to resize, or focus it and press Up or Down.

## Keys

All are rebindable in Settings > Keyboard. Except the toggle, they work only
while the drawer has focus. The defaults exist only on macOS.

| Action | Default |
| --- | --- |
| Toggle drawer | Cmd+B |
| Split right | Cmd+D |
| Split down | Cmd+Shift+D |
| New terminal | Cmd+N |
| Launch menu | Cmd+Shift+N |
| Close terminal | Cmd+W |
| Next / previous | Cmd+Shift+] / Cmd+Shift+[ |
| Toggle list | Cmd+Shift+L |

## Launch menu apps

The list is the one behind bb's "Open in" menu, read from the local bb daemon.
It is empty when the thread runs on another machine or the daemon does not
answer. That daemon route is unpublished, so a bb update can change it.

## Limits

- 4 panes per group, and one split direction per group.
- Output is polled, so it arrives with a small delay.
- Cmd+W and Cmd+N cannot be taken over in a normal web browser.
- Shells belong to the environment: threads that share an environment share
  them and their layout.
- Shells are separate from the right panel's terminals.
- The drawer places itself in bb's thread header and pane markup, so a bb update
  can move or hide it.

## Develop

```
npm install
npx tsc --noEmit
bb plugin build
bb plugin install .
```
