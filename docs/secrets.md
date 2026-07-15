# Secrets Management

## Overview

API keys and sensitive configuration live in `~/.zshenv.local`. This file is never versioned.

## Rules

1. **Never commit** `~/.zshenv.local` to git
2. **Never overwrite** an existing `~/.zshenv.local` during installation
3. **Always use the template**: `cp zshenv.local.example ~/.zshenv.local`
4. **Restrict permissions**: `chmod 600 ~/.zshenv.local`
5. **No secrets in logs**: the `ask` command copies to clipboard but does not echo API keys
6. **No secrets in README**: examples always show empty or placeholder values
7. **No secrets in CI**: environment variables set externally, never hardcoded

## File Location

```
~/.zshenv.local
```

## Template

```bash
# ~/zshenv.local (not versioned). Copy the template:
#   cp zshenv.local.example ~/.zshenv.local
```

## Supported Variables

| Variable | Description |
|----------|-------------|
| `NINE_ROUTER_BASE_URL` | 9Router API base URL |
| `NINE_ROUTER_API_KEY` | 9Router API key |
| `NINE_ROUTER_MODEL` | Override default model (default: `combo-cheap`) |
| `NINE_ROUTER_ENABLE_REASONING` | Expose reasoning levels when supported |
| `GEMINI_API_KEY` | Google AI Studio key |
| `GOOGLE_API_KEY` | Google AI Studio key |
| `HOMELAB_AI_CODING_MCP_URL` | MCP server URL |
| `CONTEXT_SEVEN_API_KEY` | Context7 API key |

## Load Order

`~/.zshenv.local` is loaded at the end of `zshenv.zsh`, after all other configuration:

```zsh
if [[ -f "$HOME/.zshenv.local" ]]; then
  source "$HOME/.zshenv.local"
fi
```

## Key Priority

For 9Router API keys:
1. `NINE_ROUTER_API_KEY`

## Model Configuration

Default model: `combo-cheap` (via `combo` provider)

Override with:
```bash
export NINE_ROUTER_MODEL="your-model-name"
export NINE_ROUTER_ENABLE_REASONING=true
```

## Timeout Configuration

Operation-specific timeouts are hardcoded in `ai-9router.zsh`:
- `ask`: 60 seconds
- `explain`: 60 seconds
- `review`: 120 seconds
- `gct` (commit): 60 seconds
- `health`: 10 seconds

Override with:
```bash
export NINE_ROUTER_TIMEOUT=120  # seconds
```

## Validation

The `ai-health` command validates the API configuration:

```bash
ai-health
```

Checks:
- `NINE_ROUTER_BASE_URL` is set
- API key is set
- `curl` is available
- `jq` is available
- Endpoint responds with HTTP 200

## .gitignore

```
~/.zshenv.local
```

Already configured in the repository's `.gitignore`.
