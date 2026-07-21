# Requirements Document

## Introduction

This feature hardens the BMM Admin application (React 19 + TypeScript + Vite frontend, FastAPI + MongoDB/Motor backend) to a production-ready state. The current application relies on client-side mock authentication, stores passwords in plaintext, exposes an insecure CORS configuration, persists most data only in browser React state or in-memory Python lists, and ships with build configuration and dependency versions that fail installation and compilation.

This document defines the requirements to replace mock authentication with real server-side authentication and role-based authorization (Admin, Manager, Employee), to persist all domain data (employees, attendance, leaves, notifications, daily updates, activities) in a single consolidated MongoDB database, to harden security (CORS, secrets, input validation, password hashing), to make configuration environment-driven, to correct the build and dependency setup, to standardize error handling, and to prepare the application for deployment to a cloud environment backed by MongoDB Atlas.

The scope is production hardening of the existing feature set. It does not add new business features beyond what is required to make the current features correct, secure, durable, and deployable.

## Glossary

- **BMM_Admin_App**: The complete application comprising the React frontend and the FastAPI backend.
- **Frontend**: The React 19 + TypeScript + Vite single-page application served to browsers.
- **Backend_API**: The FastAPI service exposing HTTP endpoints under the `/api` prefix.
- **Auth_Service**: The Backend_API component responsible for authentication (login, token issuance, signup, OTP verification, logout).
- **Authorization_Service**: The Backend_API component that enforces role-based access on protected endpoints.
- **Database**: The single consolidated MongoDB database used by the Backend_API for all reads and writes.
- **User_Account**: A record representing a person who can sign in, containing an email, a hashed password, and a role.
- **Role**: One of the values `Admin`, `Manager`, or `Employee` assigned to a User_Account.
- **Admin**: A Role permitted to perform all operations, including managing User_Accounts and all domain data.
- **Manager**: A Role permitted to read all domain data and to approve or reject leave and attendance records.
- **Employee**: A Role permitted to read only domain data associated with that Employee's own User_Account.
- **Access_Token**: A signed, expiring JSON Web Token issued by the Auth_Service that authenticates subsequent Backend_API requests.
- **Employee_Record**: A Database document describing a workforce member (id, name, position, contact, and profile details).
- **Attendance_Record**: A Database document describing a single day's attendance for an Employee_Record.
- **Leave_Request**: A Database document describing a leave application with a type, date range, reason, and status.
- **Notification**: A Database document containing a title, message, timestamp, and deletion state.
- **Daily_Update**: A Database document describing a field update authored against an Employee_Record.
- **Activity_Record**: A Database document describing a logged activity against an Employee_Record.
- **OTP**: A six-digit one-time verification code sent by email during signup.
- **Config_Value**: A runtime configuration parameter supplied through an environment variable.
- **API_Base_URL**: The configurable base address the Frontend uses to reach the Backend_API.
- **Authorized_Signup_Email**: An email address on the server-maintained allowlist permitted to create a new Admin account.

## Requirements

### Requirement 1: Server-Side Authentication

**User Story:** As an administrator, I want authentication to be verified on the server with securely stored credentials, so that no one can gain access by manipulating browser state.

#### Acceptance Criteria

1. WHEN a user submits an email and password to the sign-in endpoint, THE Auth_Service SHALL verify the password against the stored password hash for the matching User_Account.
2. WHEN the submitted credentials match a stored User_Account, THE Auth_Service SHALL issue an Access_Token that encodes the User_Account identifier and Role.
3. IF the submitted credentials do not match any stored User_Account, THEN THE Auth_Service SHALL return an HTTP 401 response without issuing an Access_Token.
4. THE Auth_Service SHALL store every User_Account password only as a salted one-way hash.
5. THE Auth_Service SHALL reject any request that authenticates using credentials not present in the Database.
6. WHEN a user signs out, THE Frontend SHALL discard the Access_Token so that subsequent Backend_API requests are unauthenticated.

### Requirement 2: Access Token Validation and Session Handling

**User Story:** As an administrator, I want sessions to be time-limited and validated on every request, so that stolen or stale credentials cannot be reused indefinitely.

#### Acceptance Criteria

1. WHEN the Backend_API receives a request for a protected endpoint, THE Auth_Service SHALL require a valid, unexpired Access_Token.
2. IF a request to a protected endpoint omits an Access_Token, THEN THE Backend_API SHALL return an HTTP 401 response.
3. IF a request to a protected endpoint presents an expired or invalid Access_Token, THEN THE Backend_API SHALL return an HTTP 401 response.
4. THE Auth_Service SHALL assign each issued Access_Token an expiration no longer than 24 hours from issuance.
5. WHEN the Frontend receives an HTTP 401 response from the Backend_API, THE Frontend SHALL redirect the user to the sign-in page.

### Requirement 3: Role-Based Authorization

**User Story:** As an administrator, I want each role to be limited to the operations it is permitted to perform, so that Managers and Employees cannot exceed their authority.

#### Acceptance Criteria

1. WHERE a request carries an Access_Token with the Admin Role, THE Authorization_Service SHALL permit all read and write operations on all domain data and on User_Accounts.
2. WHERE a request carries an Access_Token with the Manager Role, THE Authorization_Service SHALL permit read operations on all domain data and SHALL permit approving or rejecting Leave_Requests and Attendance_Records.
3. WHERE a request carries an Access_Token with the Employee Role, THE Authorization_Service SHALL permit read operations only on domain data associated with that Employee's own User_Account.
4. IF a request attempts an operation not permitted for the Role in its Access_Token, THEN THE Authorization_Service SHALL return an HTTP 403 response and SHALL NOT modify the Database.
5. WHERE a User_Account has the Employee Role, THE Authorization_Service SHALL deny that account any operation on User_Accounts.

### Requirement 4: Secure Account Provisioning with Email OTP Verification

**User Story:** As an administrator, I want new admin accounts to be created only after real email verification and only for authorized emails, so that account creation cannot be bypassed.

#### Acceptance Criteria

1. WHEN a signup request is submitted, THE Auth_Service SHALL confirm that the submitted email is an Authorized_Signup_Email before proceeding.
2. IF a signup request submits an email that is not an Authorized_Signup_Email, THEN THE Auth_Service SHALL return an HTTP 403 response and SHALL NOT create a User_Account.
3. WHEN a signup request passes the authorization check, THE Auth_Service SHALL generate an OTP, store it with an expiration, and send it to the submitted email address.
4. WHEN a user submits an OTP for verification, THE Auth_Service SHALL create the User_Account only if the submitted OTP matches the stored OTP and has not expired.
5. IF a submitted OTP does not match the stored OTP or has expired, THEN THE Auth_Service SHALL return an HTTP 400 response and SHALL NOT create a User_Account.
6. THE Auth_Service SHALL exchange passwords and OTP values only within request bodies and SHALL NOT accept passwords or OTP values as URL query parameters.
7. THE Auth_Service SHALL enforce that each submitted password contains at least one lowercase letter, one uppercase letter, one digit, one special character, and no whitespace.

### Requirement 5: Employee Data Persistence and CRUD

**User Story:** As an administrator, I want to create, read, update, and delete employees through the Backend_API, so that employee changes survive page refreshes and restarts.

#### Acceptance Criteria

1. WHEN an Admin submits a new employee, THE Backend_API SHALL persist an Employee_Record to the Database and return the created Employee_Record.
2. WHEN a client requests the employee list, THE Backend_API SHALL return all Employee_Records from the Database.
3. WHEN a client requests an employee by identifier, THE Backend_API SHALL return the matching Employee_Record from the Database.
4. IF a client requests an employee identifier that has no matching Employee_Record, THEN THE Backend_API SHALL return an HTTP 404 response.
5. WHEN an Admin submits an update to an existing Employee_Record, THE Backend_API SHALL persist the changes to the Database and return the updated Employee_Record.
6. WHEN an Admin deletes an Employee_Record, THE Backend_API SHALL remove or mark that Employee_Record as deleted in the Database.
7. WHEN the Backend_API creates an Employee_Record, THE Backend_API SHALL assign an identifier that does not collide with any existing Employee_Record identifier.

### Requirement 6: Attendance Data Persistence and CRUD

**User Story:** As a manager, I want attendance records to be stored and retrieved from the Backend_API, so that attendance data is durable and consistent across users.

#### Acceptance Criteria

1. WHEN a client requests attendance for an employee, THE Backend_API SHALL return the Attendance_Records for that Employee_Record from the Database.
2. WHEN an authorized user submits a new attendance entry, THE Backend_API SHALL persist an Attendance_Record to the Database.
3. WHEN a Manager approves or rejects an Attendance_Record, THE Backend_API SHALL persist the updated status to the Database.
4. THE Frontend attendance page SHALL retrieve attendance data from the Backend_API rather than from local mock data.
5. IF a client requests attendance for an employee identifier that has no matching Employee_Record, THEN THE Backend_API SHALL return an HTTP 404 response.

### Requirement 7: Leave Management Persistence and CRUD

**User Story:** As a manager, I want leave requests and their approval decisions to persist in the Database, so that approvals are durable and the computed leave duration is stored.

#### Acceptance Criteria

1. WHEN a client requests leaves for an employee, THE Backend_API SHALL return the Leave_Requests for that Employee_Record from the Database.
2. WHEN an authorized user submits a Leave_Request, THE Backend_API SHALL persist the Leave_Request with a status of `Pending`.
3. WHEN a Manager approves a Leave_Request, THE Backend_API SHALL persist the status as `Approved` and SHALL persist the computed number of leave days.
4. WHEN a Manager rejects a Leave_Request, THE Backend_API SHALL persist the status as `Rejected`.
5. THE Frontend leave-management page SHALL retrieve and update leave data through the Backend_API rather than local mock data.
6. WHERE a Leave_Request has a start date and an end date, THE Backend_API SHALL compute the number of leave days as the inclusive count of days between the start date and the end date.

### Requirement 8: Notifications Persistence

**User Story:** As an administrator, I want notifications to be stored in the Database, so that they are not lost when the Backend_API restarts.

#### Acceptance Criteria

1. WHEN an Admin creates a notification, THE Backend_API SHALL persist a Notification to the Database and return the created Notification.
2. WHEN a client requests notifications, THE Backend_API SHALL return all Notifications from the Database that are not marked deleted.
3. WHEN a client requests notifications including deleted entries, THE Backend_API SHALL return all Notifications from the Database including those marked deleted.
4. WHEN an Admin deletes a notification, THE Backend_API SHALL mark the Notification as deleted in the Database.
5. WHEN an Admin undoes a notification deletion, THE Backend_API SHALL mark the Notification as not deleted in the Database.
6. THE Frontend notifications page SHALL retrieve and update notification data through the Backend_API rather than local mock data.

### Requirement 9: Daily Updates and Activities Retrieval

**User Story:** As a manager, I want daily updates and activities served from the Database, so that field reports and activity logs are accurate and durable.

#### Acceptance Criteria

1. WHEN a client requests daily updates for an employee, THE Backend_API SHALL return the Daily_Updates for that Employee_Record from the Database.
2. WHEN a client requests activities for an employee, THE Backend_API SHALL return the Activity_Records for that Employee_Record from the Database.
3. IF a client requests daily updates or activities for an employee identifier that has no matching Employee_Record, THEN THE Backend_API SHALL return an empty list.

### Requirement 10: Consolidated Database Architecture

**User Story:** As a developer, I want all data reads and writes to use a single database, so that the data model is clear and maintainable.

#### Acceptance Criteria

1. THE Backend_API SHALL read from and write to a single Database for all domain collections.
2. THE Backend_API SHALL obtain the Database connection details from Config_Values.
3. WHEN the Backend_API starts, THE Backend_API SHALL verify connectivity to the Database before reporting a successful connection.
4. IF the Backend_API cannot establish a connection to the Database at startup, THEN THE Backend_API SHALL log a connection error and SHALL return an HTTP 503 response for data endpoints until connectivity is restored.
5. THE Backend_API SHALL NOT return fabricated mock data in place of Database results when the Database is unavailable.

### Requirement 11: CORS and Transport Security

**User Story:** As a security reviewer, I want CORS configured correctly, so that credentialed requests are only accepted from approved origins.

#### Acceptance Criteria

1. THE Backend_API SHALL restrict cross-origin requests to an explicit allowlist of origins supplied through Config_Values.
2. WHERE the Backend_API permits credentialed cross-origin requests, THE Backend_API SHALL NOT include a wildcard origin in the allowlist.
3. IF a cross-origin request originates from an origin absent from the allowlist, THEN THE Backend_API SHALL omit the cross-origin approval headers for that response.

### Requirement 12: Secrets and Configuration Management

**User Story:** As an operator, I want all secrets and environment-specific settings supplied through configuration, so that no credentials are hardcoded and deployments are portable.

#### Acceptance Criteria

1. THE Backend_API SHALL read all secrets, including database credentials, SMTP credentials, and the token signing key, from Config_Values.
2. THE Frontend SHALL read the API_Base_URL from a build-time Config_Value rather than a hardcoded address.
3. THE BMM_Admin_App SHALL NOT contain hardcoded credentials or fallback login accounts in source code.
4. IF a required Config_Value is missing at startup, THEN THE Backend_API SHALL log the name of the missing Config_Value and SHALL stop startup.
5. THE BMM_Admin_App SHALL provide an example configuration file that lists every required Config_Value name without real secret values.

### Requirement 13: Input Validation

**User Story:** As a security reviewer, I want all Backend_API inputs validated, so that malformed or malicious payloads are rejected before processing.

#### Acceptance Criteria

1. WHEN the Backend_API receives a request body for a write operation, THE Backend_API SHALL validate the body against the endpoint's schema before persisting data.
2. IF a request body fails schema validation, THEN THE Backend_API SHALL return an HTTP 422 response describing the validation failure and SHALL NOT modify the Database.
3. WHEN the Backend_API receives an email field, THE Backend_API SHALL validate that the value conforms to email format.

### Requirement 14: Error Handling and Diagnostics

**User Story:** As an operator, I want consistent error handling and truthful diagnostics, so that failures are visible and do not leak sensitive details.

#### Acceptance Criteria

1. IF an unexpected error occurs while handling a request, THEN THE Backend_API SHALL return an HTTP 500 response with a generic error message and SHALL NOT expose stack traces or secret values in the response body.
2. WHEN the Backend_API logs a startup connectivity result, THE Backend_API SHALL log success only after confirming the Database responds to a connectivity check.
3. WHEN the Frontend receives an error response from the Backend_API, THE Frontend SHALL display an error message to the user and SHALL NOT present fabricated data as if it were real.

### Requirement 15: Build and Dependency Correctness

**User Story:** As a developer, I want the project to install and build cleanly, so that the application can be compiled and deployed reliably.

#### Acceptance Criteria

1. THE Frontend SHALL declare dependency versions that resolve to versions published in the package registry.
2. WHEN `npm install` runs against the Frontend, THE install SHALL complete without dependency resolution errors.
3. WHEN `npm run build` runs, THE TypeScript compilation SHALL complete with no errors under the configured `verbatimModuleSyntax`, `noUnusedLocals`, and `noUnusedParameters` settings.
4. THE Frontend SHALL import type-only symbols using `import type` declarations.
5. THE Frontend SHALL NOT retain unused imports or unused local declarations in source files.
6. WHEN `npm run lint` runs, THE lint step SHALL complete without errors, including the rule against non-component exports from component modules.

### Requirement 16: Backend Dependency and Runtime Setup

**User Story:** As a developer, I want a declared backend dependency manifest, so that the Backend_API can be installed and run in any environment.

#### Acceptance Criteria

1. THE Backend_API SHALL provide a dependency manifest declaring fastapi, uvicorn, motor, pydantic, and python-dotenv with pinned versions.
2. WHEN the backend dependency manifest is installed in a clean environment, THE Backend_API SHALL start without missing-dependency errors.
3. THE Backend_API dependency manifest SHALL include the password-hashing and token-signing libraries required by the Auth_Service.

### Requirement 17: Deployment Readiness

**User Story:** As an operator, I want the application prepared for cloud deployment against MongoDB Atlas, so that it can run in production.

#### Acceptance Criteria

1. THE Backend_API SHALL accept a MongoDB Atlas connection string through a Config_Value.
2. WHERE the deployment sets a production environment indicator, THE Backend_API SHALL disable auto-reload and debug behaviors.
3. THE BMM_Admin_App SHALL provide documentation describing the required Config_Values, the install steps, and the build and run commands for both Frontend and Backend_API.
4. THE Frontend production build SHALL produce static assets that reference the API_Base_URL from the build-time Config_Value.

### Requirement 18: Repository Hygiene

**User Story:** As a developer, I want starter template artifacts removed and shared helpers organized, so that the codebase reflects the real project.

#### Acceptance Criteria

1. THE Frontend SHALL replace the default Vite template README with documentation describing the BMM_Admin_App.
2. THE Frontend SHALL remove unused starter assets and unused starter CSS that are not referenced by the application.
3. THE Frontend SHALL relocate the shared `cn` class-name helper out of component modules so that component modules export only components.
