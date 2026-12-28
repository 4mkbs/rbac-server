# RBAC Admin System - Backend

A RESTful API backend for the Role-Based Access Control Admin and Project Management System.

## Tech Stack

- **Runtime**: Node.js
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: MongoDB with Mongoose ODM
- **Authentication**: JWT (Access + Refresh Tokens)
- **Password Hashing**: bcryptjs
- **Validation**: express-validator
- **Security**: Helmet, CORS, Rate Limiting
- **Testing**: Jest

## Project Structure

```
backend/
├── src/
│   ├── config/           # Configuration files
│   │   ├── index.ts      # Environment config
│   │   └── database.ts   # MongoDB connection
│   ├── controllers/      # Request handlers
│   │   ├── AuthController.ts
│   │   ├── UserController.ts
│   │   └── ProjectController.ts
│   ├── middleware/       # Express middleware
│   │   ├── auth.ts       # JWT authentication
│   │   ├── authorize.ts  # Role-based authorization
│   │   ├── errorHandler.ts
│   │   ├── rateLimiter.ts
│   │   ├── validate.ts
│   │   └── validators.ts
│   ├── models/           # Mongoose models
│   │   ├── User.ts
│   │   ├── Invite.ts
│   │   ├── Project.ts
│   │   └── AuditLog.ts
│   ├── routes/           # API routes
│   │   ├── auth.ts
│   │   ├── users.ts
│   │   └── projects.ts
│   ├── services/         # Business logic
│   │   └── AuditService.ts
│   ├── types/            # TypeScript types
│   │   ├── index.ts
│   │   └── enums.ts
│   ├── utils/            # Utility functions
│   │   ├── AppError.ts
│   │   ├── jwt.ts
│   │   ├── invite.ts
│   │   └── pagination.ts
│   ├── scripts/          # CLI scripts
│   │   └── seed.ts
│   ├── __tests__/        # Test files
│   └── index.ts          # Application entry point
├── .env.example
├── jest.config.js
├── tsconfig.json
└── package.json
```

## Getting Started

### Prerequisites

- Node.js v18+
- MongoDB (local or Atlas)
- npm or yarn

### Installation

1. Install dependencies:

```bash
npm install
```

2. Create environment file:

```bash
cp .env.example .env
```

3. Configure `.env`:

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://localhost:27017/rbac_admin_system
JWT_SECRET=your-super-secret-jwt-key
JWT_EXPIRES_IN=1h
JWT_REFRESH_SECRET=your-super-secret-refresh-key
JWT_REFRESH_EXPIRES_IN=7d
INVITE_EXPIRY_HOURS=48
FRONTEND_URL=http://localhost:3000
```

4. Seed the database (optional):

```bash
npm run seed
```

5. Start the server:

```bash
# Development
npm run dev

# Production
npm run build
npm start
```

## API Endpoints

### Authentication

| Method | Endpoint                           | Description           | Auth  |
| ------ | ---------------------------------- | --------------------- | ----- |
| POST   | `/api/auth/login`                  | User login            | No    |
| POST   | `/api/auth/invite`                 | Create invite         | Admin |
| GET    | `/api/auth/validate-invite/:token` | Validate invite token | No    |
| POST   | `/api/auth/register-via-invite`    | Register with invite  | No    |
| POST   | `/api/auth/refresh-token`          | Refresh access token  | No    |
| POST   | `/api/auth/logout`                 | End this session      | Yes   |
| GET    | `/api/auth/me`                     | Get current user      | Yes   |
| POST   | `/api/auth/invites/:id/renew`      | Replace an invite link | Admin |
| DELETE | `/api/auth/invites/:id`            | Cancel an invite      | Admin |
| GET    | `/api/auth/sessions`               | List own sessions     | Yes   |
| DELETE | `/api/auth/sessions/:id`           | End one other session | Yes   |
| DELETE | `/api/auth/sessions`               | End all other sessions | Yes  |

### Audit Log (Admin Only)

`GET /api/audit-logs` returns entries newest first, with pagination. Optional
filters: `action`, `user` (part of a name or email), `from`, and `to` (exclusive).

### Users (Admin Only)

| Method | Endpoint                | Description               |
| ------ | ----------------------- | ------------------------- |
| GET    | `/api/users`            | Get all users (paginated) |
| GET    | `/api/users/:id`        | Get user by ID            |
| PATCH  | `/api/users/:id/role`   | Update user role          |
| PATCH  | `/api/users/:id/status` | Update user status        |
| GET    | `/api/users/invites`    | Get all invites           |

### Projects

| Method | Endpoint                    | Description         | Auth  |
| ------ | --------------------------- | ------------------- | ----- |
| POST   | `/api/projects`             | Create project      | All   |
| GET    | `/api/projects`             | Get all projects    | All   |
| GET    | `/api/projects/:id`         | Get project by ID   | All   |
| PATCH  | `/api/projects/:id`         | Update project      | Manager, Admin |
| DELETE | `/api/projects/:id`         | Soft delete project | Admin |
| PATCH  | `/api/projects/:id/restore` | Restore project     | Admin |

## User Roles

| Role        | Permissions                                                |
| ----------- | ---------------------------------------------------------- |
| **ADMIN**   | Full access: manage users, invites, all project operations |
| **MANAGER** | Create and edit projects, view all projects                |
| **STAFF**   | Create projects, view all projects                         |

## Data Models

### User

```typescript
{
  name: string;
  email: string;
  password: string; // hashed
  role: "ADMIN" | "MANAGER" | "STAFF";
  status: "ACTIVE" | "INACTIVE";
  tokenVersion: number;
  invitedAt: Date;
}
```

### Project

```typescript
{
  name: string;
  description: string;
  status: "ACTIVE" | "ARCHIVED" | "DELETED";
  isDeleted: boolean;
  createdBy: ObjectId;
}
```

### Invite

```typescript
{
  email: string;
  role: 'ADMIN' | 'MANAGER' | 'STAFF';
  token: string; // SHA-256 hash
  expiresAt: Date;
  acceptedAt?: Date;
  cancelledAt?: Date;
  createdBy: ObjectId;
}
```

## Security Features

- **JWT Authentication**: 1h access token in the response body; 7-day refresh token in an httpOnly, SameSite=Lax cookie
- **Refresh token rotation**: Each refresh token works once; reusing an old one ends that session
- **Sessions**: Users can see and end their sessions; ending one also stops its access token immediately
- **Invites**: Only a hash of the token is stored, so the link is shown once
- **CSRF**: Cookie routes require a trusted Origin header
- **Password Hashing**: bcrypt with 12 salt rounds
- **Rate Limiting**: 10 login attempts per 15 minutes
- **Helmet**: Security headers
- **CORS**: Configured for frontend origin
- **Input Validation**: express-validator on all inputs

## Testing

```bash
# Run tests
npm test

# Run with coverage
npm test -- --coverage
```

## Test Credentials

After seeding:

| Role    | Email               | Password    |
| ------- | ------------------- | ----------- |
| Admin   | admin@example.com   | Admin@123   |
| Manager | manager@example.com | Manager@123 |
| Staff   | staff@example.com   | Staff@123   |

## Scripts

| Command         | Description                              |
| --------------- | ---------------------------------------- |
| `npm run dev`   | Start development server with hot reload |
| `npm run build` | Build for production                     |
| `npm start`     | Start production server                  |
| `npm run seed`  | Seed database with test data             |
| `npm test`      | Run tests                                |

## Error Handling

All errors follow a consistent format:

```json
{
  "success": false,
  "message": "Error message",
  "errors": ["Optional array of validation errors"]
}
```

## Audit Logging

The system logs important actions:

- User login/logout
- Role changes
- Status changes
- Project creation/update/deletion
