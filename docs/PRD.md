# Product Requirements Document (PRD)
## Clinic Appointment and Queue Management System

**Project:** ITS320 Capstone Experience | **Client:** City Health Medical Clinic  
**Version:** 1.0 – proposed design, 24 November 2026  
**Team:** Bimish Bhandari, Tejas Nepali, Prabhat Kunwar  
**Status:** Design baseline; supervisor approval and implementation pending.

## 1. Purpose and scope

Create a single-clinic, browser-based prototype to coordinate doctor availability, patient appointments, arrival, waiting queues, consultations, reminders and operational reporting. The source proposal describes manual processes, separate software, long waits and limited availability visibility. The product does not replace clinical judgement.

### In scope
- Patient self-registration, login, logout and role-based access.
- Staff account administration; doctor schedules and fixed-duration appointment slots.
- Patient and receptionist booking, cancellation and rescheduling.
- Receptionist check-in and walk-in booking; doctor-specific queue and live status.
- In-app confirmations and scheduled reminders; operational reports and audit events.
- Synthetic data, responsive browser support, repeatable local setup and documented testing.

### Out of scope
Commercial EHR integration, actual SMS gateway, telehealth, diagnosis, prescriptions, billing, payments, medical notes, real patient data, production deployment and automated clinical triage. Interface wireframes are deferred at the current design stage.

## 2. Success criteria

All mandatory functional acceptance cases pass; zero unresolved critical defects; no unauthorised cross-role or cross-patient access; exactly one active booking per slot; duplicate check-in never creates a second queue entry; correct reports on seed data. Proposed performance targets: p95 ordinary API response <=2 seconds with 20 concurrent simulated sessions; queue status refresh <=5 seconds when connected. These are engineering targets, not clinical outcome guarantees.

## 3. Technology baseline

| Layer | Selection |
|---|---|
| Frontend | React, JavaScript, HTML/CSS, Vite |
| Backend | Python 3, Flask 3.1, REST/JSON, SQLAlchemy, migrations |
| Database | MySQL 8.4, InnoDB |
| Auth | Server-side sessions, secure cookies, adaptive password hashing, CSRF protection |
| Queue updates | Polling at a five-second interval; no separate message broker |
| Reminders | Scheduled worker, persistent in-app notifications |
| Development | VS Code, Git, GitHub, MySQL Workbench |
| Testing | pytest, Flask test client, Postman, browser automation/manual testing |

Python and React are options in the proposal; JavaScript and MySQL were discussed in the Week 2 report. Flask is the proposed backend, not a confirmed supervisor decision. Pin compatible dependency versions and document local installation before implementation.

```mermaid
flowchart TD
    A[Patients / staff / doctors / admins] --> B[React browser]
    B <-->|HTTPS and REST JSON| C[Flask API: auth and validation]
    C --> D[Booking, schedules, queue, reporting services]
    D <--> E[(MySQL InnoDB)]
    F[Reminder worker] <--> E
```

## 4. Roles and permissions

| Action | Patient | Receptionist | Doctor | Administrator |
|---|---|---|---|---|
| Register | Own patient account | Assist patient | No | Create staff accounts |
| Book/change/cancel | Own, before check-in | On behalf of patient | No | No by default |
| Publish schedule | No | View only | Own | Manage all |
| Check in/walk-in | No | Yes | No | No by default |
| View queue | Own status | Assigned clinic queues | Own queue | Aggregate reports |
| Call/start/complete | No | No | Own queue | No by default |
| View reports | No | Operational view only | Own schedule | Aggregate reports |
| Manage staff/roles | No | No | No | Yes |

Practice manager may be assigned administrative reporting access. All access decisions are enforced in the API, including resource ownership. Default deny for actions not explicitly permitted. Self-registration always assigns patient role. Admin accounts seeded securely, not created by public registration.

## 5. Functional requirements

| ID | Requirement | Acceptance criteria |
|---|---|---|
| FR01 | Register patient | Valid unique email creates patient account and profile atomically; invalid input rejected. |
| FR02 | Login and authorise | Valid active account creates session; invalid credentials denied; role/ownership checks apply. |
| FR03 | Manage schedules | Doctor/admin creates non-overlapping future slots; active bookings cannot be silently removed. |
| FR04 | Book slot | One active reservation per slot; simultaneous request produces one success and one conflict. |
| FR05 | Cancel/reschedule | Before check-in per policy; rescheduling is atomic, preserving original booking if conflict occurs. |
| FR06 | Check-in | Receptionist verifies patient, creates one queue entry/token per appointment. |
| FR07 | Queue transitions | Doctor calls next eligible own patient, starts and completes consultation. Invalid transition rejected. |
| FR08 | Queue monitoring | Own patient status only; authorised staff queues refresh in five seconds. |
| FR09 | Reminder | Confirmation and due reminder recorded once per event; retries are idempotent. |
| FR10 | Admin/reporting | Staff accounts managed with audit; date-filtered report totals match database. |

## 6. End-to-end flows

### 6.1 Authentication and registration
1. Patient submits name, email, password and contact details. Validate and normalise email; check uniqueness.
2. Create user with patient role and patient profile in a transaction. Never store plaintext passwords.
3. Login checks active account and password hash, rotates session identifier and returns role/identity.
4. Browser loads role-appropriate navigation. Every request checks session, permissions and ownership.
5. Logout invalidates the server session; expired session returns 401, forbidden action returns 403.

### 6.2 Doctor schedule management
1. Doctor or admin selects doctor, date and available working period.
2. Validate configured clinic timezone, future times, fixed duration and no overlap; lock doctor/day scheduling scope before writing slots.
3. Publish slots. Only unreserved future slots are returned as available.
4. Schedule edits cannot delete an active reservation; staff must resolve conflicting booking first.

### 6.3 Booking and changes
```mermaid
flowchart TD
    A[Patient or receptionist selects slot] --> B[Validate actor, patient, time]
    B --> C[Lock slot in transaction]
    C --> D{Available?}
    D -->|No| E[Rollback; HTTP 409; refresh]
    E --> A
    D -->|Yes| F[Create appointment and reservation]
    F --> G[Create notification event; commit]
    G --> H[Show booking confirmation]
```
- For cancellation, lock appointment and slot; validate state/policy; mark cancelled; remove reservation and suppress pending reminder; commit.
- For rescheduling, lock old and new slot in ascending ID order; validate new availability; update appointment slot and reservation together, log prior slot and replace pending reminder. Roll back everything if the new slot is unavailable.
- Retain cancelled records. A completed or no-show slot is historical; never make past slots available again.
- A patient cannot book for another patient. Receptionists can book for a verified patient.

### 6.4 Arrival and queue management
```mermaid
flowchart TD
    A[Receptionist verifies arrival] --> B{Existing valid booking?}
    B -->|No| C[Create walk-in appointment in available slot]
    C --> D[Lock appointment]
    B -->|Yes| D
    D --> E{Already checked in?}
    E -->|Yes| F[Return existing token]
    E -->|No| G[Allocate daily doctor token atomically]
    G --> H[Insert queue entry; set appointment CHECKED_IN]
    H --> I[Doctor calls next WAITING patient]
    I --> J{Patient present?}
    J -->|No| K[Mark SKIPPED]
    K --> L[Authorised requeue or cancel]
    L -->|Requeue| I
    J -->|Yes| M[Start consultation]
    M --> N[Complete consultation and update both records]
```
Default sequence is first check-in, then token number; authorised staff policy may permit a doctor override with reason and audit event. Clinical emergency decisions happen outside the system. A walk-in is assigned available capacity, not silently overbooked. The queue token is unique per doctor and clinic date. The doctor cannot call a patient in another doctor's queue. Two concurrent calls must not claim the same patient. Restrict each doctor to one active called/serving entry at a time unless a confirmed clinic policy states otherwise. A skipped patient may be requeued only with authorisation; preserve history. A skipped entry is not automatically a cancelled appointment.

### 6.5 State rules

| Object | From | To | Actor / condition |
|---|---|---|---|
| Appointment | BOOKED | CANCELLED | Patient owner or reception before check-in, policy applies |
| Appointment | BOOKED | NO_SHOW | Reception after configured grace period |
| Appointment | BOOKED | CHECKED_IN | Reception with successful queue creation |
| Appointment | CHECKED_IN | IN_CONSULTATION | Assigned doctor starts service |
| Appointment | IN_CONSULTATION | COMPLETED | Assigned doctor completes service |
| Appointment | CHECKED_IN | CANCELLED | Authorised staff resolves departure; cancel queue atomically |
| Queue | WAITING | CALLED | Assigned doctor claims next patient |
| Queue | CALLED | SERVING | Assigned doctor starts service |
| Queue | CALLED | SKIPPED | Assigned doctor records absence |
| Queue | SKIPPED | WAITING | Assigned doctor authorises requeue |
| Queue | WAITING/CALLED/SKIPPED | CANCELLED | Authorised staff resolves departure |
| Queue | SERVING | COMPLETED | Assigned doctor completes service |

Reject invalid transitions (409). Store timestamps for check-in, call, service start, completion. Use server time, not browser time. Appointment and queue updates requiring consistency are one transaction. State updates carry expected state/version to reject stale requests.

### 6.6 Notifications and reporting
On successful booking, persist confirmation and future reminder event. Proposed reminder lead time: 24 hours, configurable. If the booking occurs inside the lead time, send confirmation only. Worker claims due events with a transaction, checks appointment is still booked, sets in-app notification visible and records delivery. Unique event keys prevent duplicate delivery. Cancellation suppresses pending events; rescheduling replaces them. Do not use real email/SMS services.

Admin selects date range and receives counts by appointment status, slot utilisation, no-show rate and median wait. Filter by clinic-local day translated to UTC bounds. Denominators must be explicit; empty dataset returns zero counts and unavailable rates, not division by zero. Reports exclude clinical notes and restrict identifying data.

## 7. Logical database specification

| Table | Fields / constraints |
|---|---|
| roles | role_id PK; role_name unique |
| users | user_id PK; role_id FK; name; email unique; password_hash; active; created_at |
| patients | patient_id PK; user_id FK unique; contact_number |
| doctors | doctor_id PK; user_id FK unique; specialisation |
| slots | slot_id PK; doctor_id FK; start_at; end_at; unique(doctor_id,start_at); prevent overlaps in service |
| appointments | appointment_id PK; patient_id FK; slot_id FK; status; created_at; updated_at; version |
| reservations | slot_id PK/FK; appointment_id FK unique; represents active capacity |
| queue | queue_id PK; appointment_id FK unique; doctor_id FK; clinic_date; token_number; state; check_in_at; called_at; service_start_at; completed_at; version; unique(doctor_id,clinic_date,token_number) |
| daily_queue_counters | doctor_id FK; clinic_date; next_token; composite PK(doctor_id,clinic_date); auxiliary atomic allocator |
| notifications | notification_id PK; appointment_id FK; event_key unique; type; due_at; status; delivered_at; read_at |
| audit_logs | log_id PK; user_id FK nullable for worker; action; resource_type; resource_id; timestamp; safe metadata |
| sessions | session_id PK (opaque token reference/hash); user_id FK; expiry; revoked_at; auxiliary auth store |

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigns
    USERS ||--o| PATIENTS : has
    USERS ||--o| DOCTORS : has
    USERS ||--o{ SESSIONS : authenticates
    USERS o|--o{ AUDIT_LOGS : records
    DOCTORS ||--o{ SLOTS : publishes
    PATIENTS ||--o{ APPOINTMENTS : books
    SLOTS ||--o{ APPOINTMENTS : history
    SLOTS ||--o| RESERVATIONS : reserves
    APPOINTMENTS ||--o| RESERVATIONS : occupies
    APPOINTMENTS ||--o| QUEUE : checks_in
    DOCTORS ||--o{ QUEUE : serves
    DOCTORS ||--o{ DAILY_QUEUE_COUNTERS : allocates
    APPOINTMENTS ||--o{ NOTIFICATIONS : generates
```

Use foreign keys, explicit status constraints, unique indexes and transaction boundaries. Store timestamps in UTC; configure clinic timezone. Do not cascade-delete appointment history. Index doctor/start, appointment status, queue doctor/date/state and notification status/due. Auxiliary counter and session tables supplement the principal ERD in the report. InnoDB is required. Use migrations and deterministic synthetic seed data. Do not put database credentials or patient-like real data in Git.

## 8. Proposed API contract

All routes under `/api/v1`; JSON responses; standard status codes 200/201/204, 400 invalid input, 401 unauthenticated, 403 forbidden, 404 unknown/not accessible, 409 conflict, 429 rate limited. Error format: `{ "error": { "code": "SLOT_UNAVAILABLE", "message": "Select another slot" } }`. State-changing requests require CSRF token. Use paging for list endpoints and validated date ranges.

| Method/path | Authorised actor | Inputs / behaviour |
|---|---|---|
| POST /auth/register | Public | name, email, password, contact; patient only |
| POST /auth/login | Public | email, password; issue session |
| POST /auth/logout | Authenticated | revoke session |
| GET /auth/me | Authenticated | current identity/role |
| GET /doctors | Authenticated | list active doctors |
| GET /slots | Authenticated | doctor_id, date range; visible availability |
| POST /slots | Doctor own/admin | doctor_id, start_at, end_at |
| PATCH /slots/{id} | Doctor own/admin | availability changes if unreserved |
| POST /appointments | Patient/reception | slot_id, patient_id only for reception; idempotency key |
| GET /appointments | Patient own/reception/doctor own | date/status filters |
| POST /appointments/{id}/cancel | Patient own/reception | expected version, reason |
| POST /appointments/{id}/reschedule | Patient own/reception | new_slot_id, expected version |
| POST /appointments/{id}/no-show | Reception | expected version; policy |
| POST /appointments/{id}/check-in | Reception | expected version; return token |
| GET /queue | Reception/doctor own | doctor_id, date, state |
| GET /appointments/{id}/queue | Patient own/authorised staff | own token and status |
| POST /queue/call-next | Doctor own | atomically claim next eligible entry |
| POST /queue/{id}/transition | Doctor own / permitted reception | target state, expected version, reason where applicable |
| GET /notifications | Authenticated | own notifications |
| POST /notifications/{id}/read | Owner | mark read |
| GET /reports | Admin | start/end, optional doctor; aggregate metrics |
| POST /admin/users | Admin | staff profile, role; secure initial credential process |
| PATCH /admin/users/{id} | Admin | active/role, audit; prevent disabling final admin |

Exact request/response schemas and route naming should be confirmed before implementation. Never trust role, owner ID or queue ordering from the browser. A lost response must not cause duplicate booking: use a scoped idempotency key or return existing matching operation when retried.

## 9. Non-functional requirements and security

- NFR01: no unauthorised access in negative tests; password hashing (Argon2id or supported adaptive hash); random server-side session tokens; secure HttpOnly SameSite cookies; CSRF token, login rate limiting, parameterised queries, validation, no debug mode on shared deployment. Secrets in environment variables; restricted DB user; HTTPS outside localhost.
- NFR02: p95 <=2 seconds for ordinary API operations with 20 concurrent simulated sessions; document environment and test duration.
- NFR03: five-second queue polling; visible last-refresh time and stale warning; avoid overlapping polls, use backoff after failures. Server state authoritative.
- NFR04: target WCAG 2.2 AA relevant criteria, responsive layout, keyboard navigation and clear errors; no claim of verified conformance yet.
- NFR05: commit/rollback integrity, tested backup/restore of synthetic records; stop writes or display clear error when database unavailable.
- NFR06: modular services, API documentation, migrations, dependency pinning and repeatable setup; no personal data in logs.

Privacy guidance: OAIC health privacy guidance (2025), APPs and Privacy Act 1988 inform minimisation, access, correction, security and retention. Actual deployment would need clinic-specific legal assessment, including state obligations and breach response. OWASP ASVS 5.0 and WCAG 2.2 guide verification. Do not claim legal or security certification.

## 10. Testing and traceability

| Case | Requirement | Steps / expected result |
|---|---|---|
| T01 | FR01–02 | Register, duplicate email, valid/invalid login; only valid operations succeed. |
| T02 | FR03–04 | Overlapping schedule rejected; race two bookings for same slot; one success. |
| T03 | FR05 | Reschedule to occupied slot; old reservation remains. Cancel frees future slot. |
| T04 | FR06 | Repeat and concurrently submit check-in; one token and queue entry. |
| T05 | FR07–08 | Call/start/complete; test stale version, wrong doctor, simultaneous call; deny invalid actions. |
| T06 | FR09 | Run worker twice, cancel before due, reschedule; one valid event, no obsolete reminder. |
| T07 | FR10 | Seed known counts, filter by day/doctor, compare totals; staff account changes audited. |
| T08 | NFR01 | Cross-role, cross-owner, unauthenticated requests, CSRF, injection and login rate limits; no unauthorised access. |
| T09 | NFR02–03 | Simulate 20 sessions; measure p95 and refresh delay; disconnect and check stale warning. |
| T10 | NFR04–06 | Keyboard tasks, responsive view, backup/restore and fresh setup; demonstrate successful completion. |

Unit tests validate policy and transitions; integration tests use real test MySQL to exercise constraints and locks; browser tests cover end-to-end roles. Use deterministic seed data and isolated environments. Record actual result, evidence, severity, owner and retest status when implemented. All tests are currently planned, not executed.

## 11. Implementation plan and ownership

| Weeks | Deliverable |
|---|---|
| 1–2 | Requirements, research, roles, scope |
| 2–3 | Design report, architecture, ERD, flowcharts |
| 3–4 | Presentation milestone and environment setup |
| 4–5 | Migrations, seed data, authentication |
| 5–7 | Patient and booking modules |
| 6–9 | Doctor schedules and queue |
| 8–10 | Reminders and reporting |
| 9–11 | Integration, security and usability testing |
| 11–12 | Documentation, fixes and prototype demonstration |

Member 1: frontend registration/login and patient booking. Member 2: backend authentication, data model and booking APIs. Member 3: doctor schedules, queues, reporting, reminders and integration testing. Named allocation to be agreed. All members share API contracts and code reviews. Week 3 report and Week 4 presentation are official milestones; later milestones are proposed.

## 12. Metrics and acceptance gate

- Median wait = median(service_start_at - check_in_at) for served patients; exclude cancelled/no-show.
- Slot utilisation = booked eligible slots / available published eligible slots, define reporting snapshot consistently and exclude cancelled reservations.
- No-show rate = no-show count / scheduled appointments excluding cancellations for the selected completed reporting period.
- Booking conflict count, task completion rate, validation errors, p95 response and queue refresh delay.
- Release gate: all FRs and NFR checks recorded, no critical/high unresolved security defects, reproducible setup, seed data, backup/restore evidence, code review and documented limits. Compare simulated scenarios only; no clinical improvement claim without a real approved evaluation.

## 13. Open decisions before development

Confirm clinic timezone, slot duration, operating hours, cancellation and no-show grace period, queue exception authority, retention period, reminder lead time, reporting denominator, precise staff permissions, supervisor-approved backend and group assignment. Confirm later assessment submission requirements separately. These decisions do not block the current design report but must be resolved before coding the relevant policy.

## 14. Evidence and reference pointers

The accompanying design report contains the full APA 7 reference list. Key research: Ala & Chen (2022), https://doi.org/10.1155/2022/5819813; Selim et al. (2023), https://doi.org/10.1016/j.hlpt.2023.100759; Cobrado et al. (2024), https://doi.org/10.1016/j.imu.2024.101552; Cahill et al. (2025), https://doi.org/10.1186/s12913-024-12060-2; Kammrath Betancor et al. (2025), https://doi.org/10.3389/fdgth.2025.1567397; Dehghani Mahmoodabadi et al. (2025), https://doi.org/10.1186/s12913-025-13745-y. Standards: https://asvs.owasp.org/ and https://www.w3.org/TR/WCAG22/.
