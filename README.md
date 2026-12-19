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

## Build it yourself

You need Node 22 and Rust, plus Tauri's [system setup](https://tauri.app/start/prerequisites/).

```sh
npm ci
npm run tauri dev
```

Run the tests with `npm test` (front end) and `cargo test` in `src-tauri` (Rust).

## License

MIT, made by [MaKawa Systems](https://makawasystems.com).
