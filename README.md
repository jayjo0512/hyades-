# Hyades

A free, open source workshop for building [Tauri](https://tauri.app) apps. Think "Xcode for Tauri": open it, start a project, write code with real autocomplete, and build, run, sign and release, all in one window.

Named after the Hyades, the star cluster in the head of Taurus the bull. Tauri's own logo is Theta Tauri, one of its stars.

> Early days: this is version 0.1, still being built.

## What's coming in 0.1

- A welcome window: new project, open a folder, recent projects
- The workshop: file list, editor (Monaco) and build output
- Autocomplete from day one, through rust-analyzer
- Build and Run buttons for your Tauri app
- A Tasks panel that plugs into your task tracker (GitHub Issues first)

## Let Claude drive Hyades (MCP)

Hyades has its own MCP connector, so Claude (or any app that speaks MCP) can open files, save them, press Run or Build, and read the build output, all in the Hyades window you're looking at.

Add this to Claude's MCP settings (`claude_desktop_config.json`), with Hyades installed in Applications:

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

Hyades needs to be open with a project for the tools to work. The connector only talks to Hyades on your own Mac, using a secret token that changes every time Hyades opens.

Tools: `current_project`, `list_files`, `read_file`, `write_file`, `open_file`, `run_app`, `build_app`, `stop_app`, `get_output`.

## Plug in your own task tracker (MCP plugs)

The Tasks panel shows GitHub Issues out of the box. Any other tracker that has an MCP connector can plug in too, including private ones. List them in `plugs.json` in Hyades' settings folder (on a Mac: `~/Library/Application Support/com.makawasystems.hyades/plugs.json`). It stays on your Mac and is never part of a project.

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

## Build it yourself

You need Node 22 and Rust, plus Tauri's [system setup](https://tauri.app/start/prerequisites/).

```sh
npm ci
npm run tauri dev
```

Run the tests with `npm test` (front end) and `cargo test` in `src-tauri` (Rust).

## License

MIT, made by [MaKawa Systems](https://makawasystems.com).
