PatchFlow 🚀
Enterprise Patch Management & Workflow Tracking Platform
PatchFlow is a full-stack web application designed to streamline the management of software patches, bug fixes, enhancements, and feature requests.

It provides a centralized platform where administrators, managers, developers, verifiers, and clients can collaborate, assign responsibilities, monitor progress, manage deadlines, and track software changes throughout their lifecycle.

Built using React, TypeScript, Spring Boot, and MySQL, PatchFlow combines workflow automation, role-based access control, task management, reporting, and notifications into a unified application.

📌 Overview
Managing software patches across multiple teams requires coordination, transparency, and accountability.

Traditional workflows often involve disconnected communication channels, manual resource assignments, limited progress visibility, and inconsistent deadline management.

PatchFlow addresses these challenges through a structured, role-driven workflow management system.

The Problem
Limited Visibility: Difficulty tracking patch progress, ownership, and deadlines across teams.
Manual Assignments: Assigning developers and verifiers requires multiple actions.
Fragmented Workflows: Approval, assignment, verification, and deployment activities are managed separately.
Deadline Management: Limited flexibility to update estimated completion dates.
Communication Gaps: Delayed updates between administrators, developers, and stakeholders.
Limited Auditability: Difficulty reviewing historical changes and workflow transitions.
The Solution
PatchFlow provides a centralized application that enables teams to:

Create and manage software patch requests.
Organize work across projects and application modules.
Assign developers, managers, and verifiers.
Manage deadlines and task priorities.
Track workflow progress using an interactive Kanban board.
Maintain task discussions and attachments.
Generate reports and monitor team performance.
Receive notifications about important workflow activities.
Maintain audit trails for administrative and task-related changes.
✨ Key Features
1. Interactive Kanban Board
A centralized board for managing software patches throughout their lifecycle.

Capabilities:

Visual workflow tracking.
Status-based task organization.
Task detail previews.
Resource assignment.
Deadline management.
Task filtering and navigation.
Workflow transition tracking.
2. Role-Based Access Control
PatchFlow implements role-based authorization to manage application permissions.

Supported Roles:

Role	Responsibilities
Super Admin	System-wide administration and configuration
Admin	User management, project oversight, and workflow administration
Manager	Patch approval, resource allocation, and progress monitoring
Developer	Implementation and development activities
Verifier	Validation and verification activities
Client	Patch requests and progress tracking
Access to features and operations is controlled according to assigned permissions.

3. Approve & Assign Workflow
PatchFlow simplifies resource allocation by combining multiple administrative operations.

Managers can:

Review patch requests.
Assign developers.
Assign verifiers.
Set estimated completion dates.
Approve tasks.
Move tasks into the assigned workflow stage.
This reduces repetitive actions and improves workflow consistency.

4. Deadline Management
Administrators and managers can update planned completion dates directly from task details.

Features:

Inline deadline editing.
Planned completion tracking.
Updated deadline visibility.
Workflow-based scheduling.
5. Project & Module Management
PatchFlow supports hierarchical organization of software development activities.

Structure:

Project → Module → Patch/Task

Features:

Project organization.
Application module management.
Module-specific user assignments.
Resource allocation.
Task ownership tracking.
6. Notification Management
PatchFlow includes a notification architecture designed to support multiple communication channels.

Supported Channels:

In-application notifications.
Email notifications.
SMS notifications.
WhatsApp notifications.
The backend includes notification services and asynchronous queue-processing capabilities.

External notification delivery depends on the configured integration services and deployment environment.

7. Task Collaboration
Users can collaborate through task-specific features, including:

Task comments.
File attachments.
Status updates.
Assigned team members.
Task history.
Workflow discussions.
8. Reports & Analytics
PatchFlow includes reporting capabilities for monitoring application workflows.

Reporting Areas:

Task progress.
Workflow transitions.
Task completion.
Team performance.
Historical task activity.
9. Authentication & Session Management
PatchFlow uses database-backed session authentication.

Security Mechanisms:

Password hashing using BCrypt.
Secure random session-token generation.
SHA-256 hashing of stored session tokens.
Session expiration.
Session revocation.
Role-based authorization.
Spring Security request filtering.
🛠️ Technology Stack
Frontend
Technology	Purpose
React 19	User interface
TypeScript	Type-safe application development
Vite	Frontend build tooling
React Router	Client-side navigation
Zustand	State management
Axios	REST API communication
Tailwind CSS	UI styling
Lucide React	Icons
React Hook Form	Form management
Zod	Schema validation
Backend
Technology	Purpose
Java 17	Backend programming language
Spring Boot 3.3.5	Application framework
Spring Security	Authentication and authorization
Spring Data JPA	Database access
Hibernate	Object-relational mapping
Maven	Dependency management and builds
Lombok	Boilerplate reduction
Jackson	JSON serialization
Spring Mail	Email integration
MySQL Connector/J	Database connectivity
Database
MySQL

Used for storing:

User accounts.
Session records.
Projects and modules.
Tasks and assignments.
Task comments.
File metadata.
Notifications.
Workflow history.
Audit records.
Development & Deployment
Git and GitHub
Visual Studio Code
Maven
npm
Docker
WAR-based deployment support
🏗️ System Architecture
PatchFlow follows a client-server architecture.

                    PatchFlow
                        |
          +-------------+-------------+
          |                           |
      Frontend                    Backend
    React + Vite               Spring Boot
          |                           |
          |                     REST Controllers
          |                           |
          +------ REST APIs ----------+
                                      |
                              Business Services
                                      |
                         +------------+------------+
                         |                         |
                    Spring Data JPA         Security Layer
                         |                         |
                       MySQL                Session Auth
                         |
                  Application Data

              Notification Services
                         |
              Background Processing
                         |
               +---------+---------+
               |         |         |
             Email      SMS     WhatsApp
Architecture Components
Frontend

Handles user interactions, navigation, dashboards, forms, task management, and reporting.

Backend

Provides REST APIs, business logic, authentication, authorization, and workflow processing.

Database

Maintains persistent application records and relationships.

Notification Services

Manage application alerts and outbound communication workflows.

📁 Project Structure
PatchFlow/
│
├── backend/
│   ├── src/
│   │   └── main/
│   │       ├── java/com/patchflow/
│   │       │   ├── config/
│   │       │   ├── controller/
│   │       │   ├── entity/
│   │       │   ├── filter/
│   │       │   ├── repository/
│   │       │   └── service/
│   │       │
│   │       └── resources/
│   │
│   ├── Dockerfile
│   └── pom.xml
│
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── pages/
│   │   └── store/
│   │
│   ├── public/
│   ├── package.json
│   └── vite.config.ts
│
├── README.md
├── .gitignore
└── DEPLOYMENT_AND_BUILD_GUIDE.txt
🔐 Authentication & Authorization
PatchFlow implements a session-based authentication mechanism.

Authentication Process
Users submit their login credentials.
The backend validates credentials using BCrypt.
A cryptographically secure session token is generated.
A hash of the token is stored in the database.
The frontend receives the session token.
Protected API requests include the token in the authorization header.
The backend validates the session and determines user permissions.
Security Features
Password hashing.
Session expiration.
Session revocation.
Protected REST endpoints.
Role-based permissions.
Authentication filters.
🔄 Workflow Management
PatchFlow supports structured task progression from initial request through completion.

Typical Workflow
Patch Creation: A user submits a software patch or enhancement request.
Review: An authorized manager reviews the request.
Approval & Assignment: Resources and deadlines are assigned.
Development: Assigned developers implement the required changes.
Verification: Verifiers review and validate the implementation.
Deployment: Approved changes proceed through the deployment process.
Completion: The task is closed with its activity history retained.
Workflow transitions are governed by application permissions and business rules.

🌐 REST API
The backend exposes REST endpoints for application operations.

Module	Endpoint Prefix	Description
Authentication	/api/auth/	Login, logout, and session management
Tasks	/api/tasks/	Task creation and workflow management
Users	/api/users/	User administration
Modules	/api/modules/	Application module management
Teams	/api/teams/	Team information
Reports	/api/reports/	Reporting and analytics
Administration	/api/admin/	Administrative operations
API access is subject to authentication and role-based authorization.

💻 Getting Started
Prerequisites
Install the following tools:

Java Development Kit 17
Apache Maven 3.8+
Node.js 20+
npm
MySQL
Git
1. Clone the Repository
git clone https://github.com/dhxrni/PatchFlow.git

cd PatchFlow
2. Backend Setup
Navigate to the backend directory:

cd backend
Configure the required database connection and application properties for your environment.

Build the backend:

mvn clean package -DskipTests
For local development, start the application using:

mvn spring-boot:run
The backend requires a compatible MySQL database and appropriate configuration.

3. Frontend Setup
Open another terminal:

cd frontend
Install dependencies:

npm install
Start the development server:

npm run dev
The frontend development server typically runs at:

http://localhost:5173

4. Application Configuration
PatchFlow requires environment-specific settings for:

Database connectivity.
Backend server configuration.
Frontend API base URL.
Authentication settings.
File upload storage.
Notification services.
CORS configuration.
Production settings should be configured according to the target deployment environment.

Never commit production credentials, API keys, or other secrets to version control.

📦 Build & Deployment
Backend Build
cd backend

mvn clean package -DskipTests
The backend supports WAR packaging for compatible Java application servers.

Frontend Build
cd frontend

npm run build
Compiled frontend assets are generated in the build output directory.

Deployment Considerations
Deployment configuration depends on:

Application server.
Database availability.
API base URL.
Frontend routing configuration.
File storage location.
Environment variables.
Network access and security policies.
For additional information, refer to:

DEPLOYMENT_AND_BUILD_GUIDE.txt

🗄️ Database Design
PatchFlow uses a relational database model built around its workflow entities.

Core Entities
Entity	Description
User	Application users and assigned roles
Session	Authentication sessions
Project	Project-level organization
Module	Application modules
Task	Patch and workflow records
TaskComment	Task discussions
TaskAttachment	File attachment metadata
StatusHistory	Workflow transition history
Notification	Application notifications
NotificationStack	Outbound notification processing
AuditLog	Administrative activity tracking
Team	Team and resource organization
Relationships
One project can contain multiple modules.
One module can contain multiple tasks.
Tasks can have multiple assigned users.
Tasks can contain comments and attachments.
Workflow transitions are recorded for historical tracking.
🔔 Notification Architecture
PatchFlow separates application notifications from external communication processing.

Notification Flow
An application event occurs.
The notification service processes the event.
An in-application notification may be generated.
Eligible outbound messages are added to a processing queue.
Background services process queued notifications.
Configured integrations deliver messages through supported channels.
Supported Integrations
Channel	Integration Approach
In-App	Database-backed notification records
Email	SMTP
SMS	SOAP-based service integration
WhatsApp	External messaging API
Integration availability depends on environment configuration and external service access.

🧪 Testing
PatchFlow supports backend and frontend testing workflows.

Backend
cd backend

mvn test
Frontend
cd frontend

npm run test
Test execution depends on the available test scripts, dependencies, and configured environment.

📊 Reporting & Monitoring
PatchFlow provides reporting capabilities for monitoring software patch activities.

Reporting Features:

Task status analysis.
Workflow history.
Completion tracking.
Resource assignment visibility.
Activity monitoring.
Performance reporting.
These capabilities help teams evaluate progress and identify workflow bottlenecks.

👨‍💻 Author
Shivansh Dharni
