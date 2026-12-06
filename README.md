# SmartCare - Clinic Appointment and Queue Management System

ITS320 - Capstone Experience | City Health Medical Clinic | T3/2026

## Overview
SmartCare is a proposed web-based prototype to manage clinic appointments, doctor availability and patient queues in one system. It aims to reduce manual coordination and improve access to appointment information. It is not a production clinical system.

## Planned features
- Patient registration, login and role-based access.
- Appointment booking, cancellation and rescheduling.
- Doctor availability and schedule management.
- Receptionist check-in and patient queue monitoring.
- In-app reminders and administrative reports.

## Technology
React and Vite (frontend), Python Flask and SQLAlchemy (backend), MySQL 8.4 InnoDB (database), Git and GitHub (version control), pytest and Postman (testing).

## Repository structure
```text
.
├── frontend/        # React source and dependencies
├── backend/         # Flask API and dependencies
├── database/        # Initial SQL schema and synthetic seed data
├── docs/            # PRD, diagrams and team responsibilities
├── tests/           # Planned tests
├── weekly-progress/ # Actual weekly progress records
├── .env.example
├── .gitignore
└── README.md
```

## Current status
The existing repository contains App.jsx, App.css and app.py. These files must be preserved and reviewed before integration. This documentation and SQL package provides a proposed development baseline; the application and database have not been verified together.

## Database setup
1. Install or access MySQL 8.4 and open MySQL Workbench or the MySQL command-line client.
2. Execute `database/01_schema.sql` in a local development instance.
3. Execute `database/02_seed.sql` once on the newly created database.
4. Execute `database/03_verify.sql` to inspect the sample records and constraints.
5. Copy `.env.example` to a local `.env` file and supply local credentials. Configure the Flask application to read them before connecting.

See `database/README.md` for details. Application startup instructions will be updated after the existing source files and dependencies are reviewed.

## Team workflow
Use the shared repository and meaningful commits. Review changes before merging. See `docs/team-responsibilities.md` and `weekly-progress/README.md`.

## Scope and privacy
Use fictional data only. Do not commit passwords, real patient information, environment files or database exports containing personal information. Billing, prescriptions, clinical notes, telehealth, SMS and commercial EHR integration are outside the prototype scope.
