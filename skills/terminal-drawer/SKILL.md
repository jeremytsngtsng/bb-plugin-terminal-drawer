---
name: terminal-drawer
description: Use when the user asks about the bottom terminal drawer in bb, its shortcuts, launch menu, how to rebind keys, or its limits.
---

# Terminal drawer

A shell at the bottom of a thread pane. There is no command line or agent tool;
this is a UI feature for the user.

| Action | Default |
| --- | --- |
| Toggle drawer (global) | Cmd+B |
| Split right | Cmd+D |
| Split down | Cmd+Shift+D |
| New terminal | Cmd+N |
| Launch menu | Cmd+Shift+N |
| Close terminal | Cmd+W |
| Next / previous | Cmd+Shift+] / Cmd+Shift+[ |
| Toggle list | Cmd+Shift+L |

- On touch screens, drag to scroll and use the key bar under the terminal (Esc,
  Tab, Ctrl, arrows, Enter; More shows ^C, ^D, Home, End, Paste and the keyboard
  switch). Ctrl applies to the next key.
- Except the toggle, keys work only while the drawer has focus.
- Defaults are macOS only. Rebind any key in Settings > Keyboard.
- The launch menu lists "Default shell", then the terminal apps bb detects on
  this machine (the same source as bb's "Open in" menu). An app opens in its own
  window at the thread's folder. The list is empty for threads on other machines.

## Limits

- 4 panes per group, one split direction per group.
- Output is polled, so it arrives with a small delay.
- Cmd+W and Cmd+N cannot be taken over in a normal web browser.
- Threads that share an environment share shells and layout.
- A thread with no environment has no shell.
