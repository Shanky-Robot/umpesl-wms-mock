# UMPESL WMS · Phase 1 clickable mock

Front-end-only, clickable mock of the UMPESL Smart Water Management System, Phase 1: all **271 screens** of *Phase 1 UI screens v1.2*, every role, mock data. **Demo build – no real backend, devices, SMS or personal data.**

```bash
pnpm install
pnpm dev        # http://localhost:5199
pnpm build      # static site in dist/ (opens from any static host or file://)
```
From the cortex-base root: `pnpm dev:mock` / `pnpm build:mock`.

## Demo users
Password `Demo@1234` · two-factor `123456` · consumer OTP `123456` (also listed on the sign-in page).

| Role | Log-in | Scope |
|---|---|---|
| SA Super Admin | sa@demo.umpesl.in | Whole project |
| PA Project Admin | pa@demo.umpesl.in | Project UMP |
| MG Management | mg@demo.umpesl.in | All ULBs, read-only |
| DE Design Engineer | de@demo.umpesl.in | Jhansi, Lakhimpur |
| UA ULB Admin | ua.jhansi@demo.umpesl.in | Jhansi |
| CR Control Room | cr.jhansi@demo.umpesl.in | Jhansi |
| FE Field Engineer | fe.jhansi@demo.umpesl.in | Jhansi · DMA-03 (no 2FA) |
| VW Viewer | vw@demo.umpesl.in | Jhansi (no NRW, no 2FA) |
| SUP Cidroy support | sup@demo.umpesl.in | Jhansi, ticket SUP-1042, 4 h |
| UA (2nd ULB) | ua.bareilly@demo.umpesl.in | Bareilly (isolation) |
| CO Consumer | mobile 98765 43221 / 94150 22107 (preview) | Consumer app |

Demo-only states: `locked@…`, `invite.expired@…`, `suspended@…`, `sup.expired@…` (all `@demo.umpesl.in`).

## Reviewer aids
- `/__screens` – all 271 screens with ID, module, channel, phase, roles, requirements, route and build state.
- `/__flows` – main flows as step lists with a flow runner; guided tours for 5 flows.
- `/__demo` – force states (stale tag, PLC offline, pressure-low, burst, gateway down, late meter data), page states, offline, SMS flag, Expansion per ULB, clock offset, theme, language, reset, permissions viewer.
- User menu › **Switch role** and **Show screen IDs**.

Docs: `docs/STACK_NOTES.md`, `docs/OPEN_POINTS.md`, `docs/MOCK_DATA.md`, `docs/LICENSES.md`, `docs/DEMO_SCRIPT.md` (step 9).
