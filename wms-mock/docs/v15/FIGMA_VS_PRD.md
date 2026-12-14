# Figma vs PRD / earlier decisions (BA prompt v1.5, 14-12-2026)

Internal. Where the Figma file says something different from the PRD, the v1.2–v1.4 prompts or `docs/DECISIONS.md`, and what the mock does. Items marked **ask** need a UMPESL answer.

| # | Topic | Figma says | PRD / earlier | Mock now |
|---|---|---|---|---|
| 1 | Invitation validity | 24 hours, 3, 7, 10 or 30 days; 7 by default. | Fixed 7 days in v1.2 copy. | Figma choice list (D-90 area, `Invite.tsx`). |
| 2 | ULB Admin invites | Only CR, FE, VW in their own ULB; needs a second approver. | Same (maker-checker, OP-39). | Same, and the person now shows as Pending approval (D-86). |
| 3 | Field Engineer scope | One DMA or Sub-DMA set inside one ULB. | v1.2 allowed DMAs or Sub-DMAs of the ULB. | Same as Figma. |
| 4 | Two-factor roles | Required: SA, PA, UA, DE, MG, CR. Not required: FE, VW, Support. | Seed: FE and VW without 2FA. | Same. |
| 5 | Error codes | E-US-05 role not allowed, E-RA-03 place outside scope (template notes). | One shared code before. | Figma codes (D-90). |
| 6 | Go-live confirm | "Put … live?" dialog; cannot be undone; PA notified. | One click. | Dialog (D-87). |
| 7 | Ownership mode wording | UMPESL-run: SA keeps write access, PA notified. Client-owned: SA read-only unless PA grants time-bound write. | Same meaning (M1-16, AR-12). | Figma wording. |
| 8 | Project value | Seen only by Super Admin, never exported. | Budget visible to SA only. | Same; **ask** whether "never exported" also applies to the Projects CSV export (today the column is in the SA export). |
| 9 | Copy set-up from | Copies roles, features and alarm rules; never data, users or credentials. | Same intent. | Same. |
| 10 | Bulk invite size | Up to 500 rows, 2 MB. | Not specified. | Same limits. |
| 11 | Account states | Active, Invited, Pending approval, Locked, Suspended, Invitation expired, Deactivated. | v1.2 had no Pending approval / Deactivated in the list. | All seven in the State filter. |
| 12 | Email wording | Marked "Proposed · email wording is not in the hand-off". | – | Not built (no email in the mock). **ask** UMPESL to confirm the wording. |
| 13 | Open BA questions 1–6 in the Figma flow overview | – | – | Not answered by the mock. **ask** UMPESL. |
| 14 | Settings grouping | Platform / Project / Access / … / Water network / Citizens and data. | v1.3 grouping (D-49). | v1.3 kept (V15-Q3 default, D-83). **ask** which one is final. |
