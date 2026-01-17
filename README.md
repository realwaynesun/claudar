# Claudar

Radar for Claude Code sessions - monitor multiple terminals.

## Features

- **Real-time monitoring** - Track all Claude Code sessions
- **Status detection** - Green (active), Red (waiting input), Gray (idle)
- **Session resume** - Press Enter to open session in new terminal
- **macOS notifications** - Get notified when Claude needs input

## Install

```bash
git clone https://github.com/YOUR_USERNAME/claudar.git
cd claudar
npm install
npm run build
npm link
```

## Usage

```bash
claudar
```

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `j` / `↓` | Navigate down |
| `k` / `↑` | Navigate up |
| `Enter` / `o` | Open session in new terminal |
| `r` | Refresh |
| `n` | Test notification |
| `q` | Quit |

## Status Icons

| Icon | Color | Meaning |
|------|-------|---------|
| `[*]` | Green | Active/Executing |
| `[!]` | Red | Waiting for input |
| `[.]` | Gray | Idle |

## Requirements

- macOS
- Node.js 18+
- Claude Code CLI installed

## License

MIT
