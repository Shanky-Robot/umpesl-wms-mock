# Cortex Base — System Documentation

Cortex Base is a procurement and logistics platform built on MedusaJS v2 with Cerbos authorization.

## System Overview

The system consists of 20 interconnected modules handling procurement, finance, compliance, logistics, vendor management, and more.

## Modules

### Implemented Modules

| Module | Code | Documentation | Status |
|--------|------|---------------|--------|
| Purchase Order Management | POM | [View Docs](./modules/pom/README.md) | Implemented |
| User Access Management | UAM | — | Implemented |
| Document Management | DMS | — | Implemented |

### Planned Modules

| Module | Code | Category | Priority |
|--------|------|----------|----------|
| Invoice Reconciliation | IR | Finance | Critical |
| DPM Compliance Engine | DPM | Compliance | Critical |
| Spare Parts Logistics | SPL | Logistics | Important |
| Bidding Management System | BMS | Procurement | Critical |
| Supplier Relationship Management | SRM | Vendor | Critical |
| Customer Relationship Management | CRM | Customer | Important |
| Quality Assurance & Control | QA/QC | Quality | Critical |
| Supply Chain & Logistics | SCM | Supply Chain | Critical |
| Document Vault | DV | Document | Important |
| Dashboard & Reporting | D&R | Analytics | Critical |
| Accounting Module | ACC | Finance | Critical |
| PBG/OD Facility Tracking | PBG/OD | Finance | Critical |
| Email Integration | EI | Integration | Important |
| Parts Information Management | PIM | Master Data | Critical |
| PRISM AI Engine | PRISM-AI | AI/ML | Strategic |
| Travel Automation | TAI | Integration | Important |
| Security Platform | SP | Security | Important |
| Vendor Management | VM | Vendor | Critical |

## Architecture

### Technology Stack

- **Backend**: MedusaJS v2
- **Authorization**: Cerbos (DB-backed policies, not YAML)
- **Database**: PostgreSQL 16
- **Cache**: Redis 7
- **Language**: TypeScript

### Module Structure

```
src/
├── modules/           # Custom MedusaJS modules
├── workflows/         # Cross-module workflows
├── api/              # API routes
├── links/            # Module links
├── subscribers/      # Event subscribers
└── admin/            # Admin UI extensions
```

## Getting Started

- [SETUP.md](./SETUP.md) — Complete setup from scratch
- [DOCKER.md](./DOCKER.md) — Running in dev mode (hot reload) and production mode

## Quick Links

- [POM Module](./modules/pom/README.md) — Purchase Order Management
- [POM API Reference](./modules/pom/api-reference.md)
- [POM Workflows](./modules/pom/workflows.md)
- [POM Authorization](./modules/pom/authorization.md)

## Key Performance Indicators

1. **Bid Submission Time** — Rapid, predictable response
2. **I-Note Correction Cycles** — Minimal, first-time-right approvals
3. **BOE/LD Penalty** — Low penalty, rare leakages
4. **Navy Document Rejection** — Near-flawless accuracy
5. **MSME Compliance** — Consistent, timely payments
6. **Order Cycle Time** — Shortened tender-to-payment cycle
7. **Compliance & Audit Trail** — Complete, audit-ready histories
8. **Tender Success Rate** — Higher conversion rates

## Contributing

When adding new modules:

1. Follow the module structure pattern from POM
2. Use MedusaJS DML for data models
3. Create workflows with compensation functions
4. Add Cerbos policies for authorization
5. Document thoroughly in `docs/modules/<module-code>/`

See [Module Creation Guide](./modules/MODULE-CREATION-GUIDE.md) for the full workflow.

## Commit Convention

BREAKING CHANGE: Changed the response structure of login  → MAJOR version bump
feat: Add order sync API                                  → MINOR version bump
cr: Update discount calculation                           → MINOR version bump
fix: Resolve negative stock issue                         → PATCH version bump
hotfix: Order status change issue fixed on production     → PATCH version bump
misc: Refactor utility functions                          → PATCH version bump

## References

- [MedusaJS Documentation](https://docs.medusajs.com/)
- [Cerbos Documentation](https://docs.cerbos.dev/)
