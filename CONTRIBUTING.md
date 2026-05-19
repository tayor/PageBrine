# Contributing

PageBrine is local-first privacy software. Contributions must preserve the no-telemetry, no-account, no-remote-service default.

## Local Setup

```bash
npm install
npm run verify
```

## Requirements

- Keep archive content local.
- Do not add analytics, remote logging, crash reporters, remote code, or external APIs.
- Document any new Chrome permission before adding it.
- Add or update tests for behavior changes.
- Do not weaken sanitization or archived-script protections.

## UI Direction

Use `mockups/` as the product baseline. The interface should remain a crisp, dense research tool with strong local-only trust cues.
