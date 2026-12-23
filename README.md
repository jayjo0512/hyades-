# Hyades

A free, open source workshop for building [Tauri](https://tauri.app) apps. Think "Xcode for Tauri": open it, start a project, write code with real autocomplete, and build, run, sign and release, all in one window.

Named after the Hyades, the star cluster in the head of Taurus the bull. Tauri's own logo is Theta Tauri, one of its stars.

> Version 0.2.2, for Mac (Apple Silicon and Intel). Free and use at your own risk.

## What's in 0.2

- **Set up my Mac:** one click installs what Tauri needs (Rust, Node and Apple's tools)
- **Start a project:** new Tauri project, clone from GitHub, open a folder, or pick a recent one
- **First-launch setup:** just me, me plus a few, or a team, and Hyades turns on the features that fit
- **The workshop:** file list, Monaco editor and build output
- **Asks before it runs anything:** the first time you open a project, Hyades asks if you trust it. Say no and you can still look around
- **Autocomplete** from day one, through rust-analyzer
- **Run, Stop and Build** buttons, with build errors you can click to jump to the line
- **Changes view:** see what you changed, file by file, before it goes anywhere
- **Send for review:** commits, pushes and opens a pull request, and checks for secrets (keys, passwords, .env files) first
- **Tasks panel:** GitHub Issues out of the box, or your own tracker through an MCP plug, with pull request status on each task
- **Update notice:** tells you when a new version is out, with a Download button

## Menu bar and shortcuts

Every menu does something. The Xcode shortcuts work the way you'd expect:

| Menu | What's in it |
|---|---|
| **Hyades** | About, Settings (⌘,), Check for Updates |
| **File** | New Tauri Project (⌘N), Open Folder (⌘O), Clone from GitHub (⇧⌘O), Save (⌘S), Save All (⌥⌘S), Close File (⌘W), Close Project (⇧⌘W) |
| **Edit** | Undo/Redo (they go to the code editor), Cut/Copy/Paste, Find (⌘F), Find and Replace (⌥⌘F), Go to Line (⌘L), Comment Selection (⌘/) |
| **View** | Show/Hide Files (⌘1), Tasks (⌘2), Build Output (⇧⌘Y), Zoom In/Out/Actual Size (⌘= ⌘- ⌘0), Full Screen |
| **Product** | Run (⌘R), Build Release (⌘B), Stop (⌘.), Set Up My Mac |
| **Window** | Minimize, Zoom, Bring All to Front |
| **Help** | Hyades on GitHub, Report a Problem, Tauri Docs |

## Let Claude drive Hyades (MCP)

Hyades has its own MCP connector, so Claude (or any app that speaks MCP) can open files, save them, press Run or Build, and read the build output, all in the Hyades window you're looking at.

To hook it up, open **Settings** in Hyades and press **Connect to Claude**, then quit and reopen Claude. That's it. Hyades adds itself to Claude's settings (and keeps a backup of the old file). If you move Hyades later, Settings shows a **Fix** button.

<details><summary>Doing it by hand instead</summary>

Add this to `claude_desktop_config.json`, with Hyades installed in Applications:

```json
{
  "mcpServers": {
    "hyades": {
      "command": "/Applications/Hyades.app/Contents/MacOS/hyades",
      "args": ["--mcp"]
    }
  }
}
```

</details>

Hyades needs to be open with a project for the tools to work. The connector only talks to Hyades on your own Mac, using a secret token that changes every time Hyades opens.

Tools: `current_project`, `list_files`, `read_file`, `write_file`, `open_file`, `run_app`, `build_app`, `stop_app`, `get_output`.

## Plug in your own task tracker (MCP plugs)

The Tasks panel shows GitHub Issues out of the box. Any other tracker that has an MCP connector can plug in too, including private ones. To plug one in, open **Settings → Trackers → Add a tracker**. Hyades lists the connectors Claude's app already has on your Mac, looks inside the one you pick (it only uses tools that read, never ones that change anything), guesses which field is the number and which is the title, and shows you a preview. Press **Add** and its tasks show up in the Tasks panel. **Unplug** takes it back out.

Your trackers are saved in `plugs.json` on your Mac only, never in a project.

<details><summary>Doing it by hand instead</summary>

List them in `plugs.json` in Hyades' settings folder (on a Mac: `~/Library/Application Support/com.makawasystems.hyades/plugs.json`). It stays on your Mac and is never part of a project.

```json
{
  "plugs": [
    {
      "id": "mytracker",
      "name": "My Tracker",
      "command": "/path/to/my-tracker-mcp",
      "args": [],
      "tool": "list_tasks",
      "tasks": {
        "list": "cards",
        "id": "number",
        "title": "title",
        "id_prefix": "T-",
        "id_width": 4,
        "skip_field": "column",
        "skip_values": ["done"]
      }
    }
  ]
}
```

`tool` is the connector's tool that lists tasks (its answer must be JSON). `tasks` says where the list is and which fields hold the id and title, and can leave out finished ones.

</details>

## Build it yourself

You need Node 22 and Rust, plus Tauri's [system setup](https://tauri.app/start/prerequisites/).

```sh
npm ci
npm run tauri dev
```

Run the tests with `npm test` (front end) and `cargo test` in `src-tauri` (Rust).

## License

MIT, made by [MaKawa Systems](https://makawasystems.com).
