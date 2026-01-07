# Project Hub - Collaborative Platform for Students

A collaborative platform where students can post their project ideas, find teammates, and manage team enrollment requests.

## 🚀 Features

### Phase 1 - Basic Enrollment System ✅
- Enrollment request system for joining projects
- Pending requests management for project owners
- Accept/Reject enrollment functionality
- Status tracking (pending/accepted/rejected)

### Phase 2 - Team Management ✅
- Team members display with roles
- Edit permissions for team members
- Owner-only project deletion
- Team member removal by owners

### Phase 3 - Enhanced Features ✅
- Enrollment message and skills fields
- Maximum team size limits (1-20 members)
- "My Enrollments" dashboard
- Pending requests count badges
- Project filtering (All/Open/Team Full)

## 📋 Prerequisites

- Node.js (v14 or higher)
- MongoDB (v4.4 or higher)
- npm or yarn

## 🛠️ Installation

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd PERSONALPROJECT
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .env
   ```
   Then edit `.env` with your configuration.

4. **Start MongoDB**
   ```bash
   mongod
   ```

5. **Initialize the database (optional)**
   ```bash
   node init/index.js
   ```

6. **Start the application**
   ```bash
   node app.js
   ```

7. **Open your browser**
   Navigate to `http://localhost:3000`

## 📁 Project Structure

```
PERSONALPROJECT/
├── models/              # Mongoose schemas
│   ├── user.js         # User model with Passport
│   ├── project.js      # Project model with team members
│   └── enrollmentRequest.js  # Enrollment requests
├── routes/             # Express routes
│   ├── user.js        # Authentication routes
│   ├── projects.js    # Project CRUD operations
│   ├── enrollments.js # Enrollment management
│   └── my-enrollments.js  # User enrollment dashboard
├── views/              # EJS templates
│   ├── layouts/       # Page layouts
│   ├── includes/      # Reusable components
│   ├── listings/      # Project views
│   └── users/         # Auth views
├── public/            # Static assets
│   └── css/          # Stylesheets
├── middleware.js      # Custom middleware
├── schemas.js         # Joi validation schemas
└── app.js            # Application entry point
```

## 🔐 Security Features

- Password hashing with passport-local-mongoose
- Session management with express-session
- Input validation (client & server-side)
- CSRF protection ready
- Protected routes with authentication middleware
- Authorization checks (owner, team member)

## 🎯 Usage

### For Project Owners
1. Create an account and log in
2. Click "Add New Project" to create a project
3. Set title, description, tech stack, and team size
4. Review enrollment requests in "My Projects"
5. Accept/reject requests to build your team
6. Manage team members (remove if needed)

### For Team Members
1. Browse projects on the homepage
2. Filter by "Open for Enrollment" or "Team Full"
3. Click "Enroll" on projects you're interested in
4. Add a message and list your skills
5. Check "My Enrollments" to track request status
6. Edit projects you've joined as a team member

## 📝 API Routes

### Authentication
- `GET /signup` - Show signup form
- `POST /signup` - Create new user
- `GET /login` - Show login form
- `POST /login` - Authenticate user
- `GET /logout` - Log out user

### Projects
- `GET /projects` - List all projects (with filters)
- `GET /projects/new` - Show create form
- `POST /projects` - Create new project
- `GET /projects/:id` - Show project details
- `GET /projects/:id/edit` - Show edit form
- `PUT /projects/:id` - Update project
- `DELETE /projects/:id` - Delete project
- `GET /projects/user/my-projects` - User's projects

### Enrollments
- `POST /projects/:id/enroll` - Submit enrollment request
- `GET /projects/:id/enrollment-requests` - View pending requests (owner)
- `POST /projects/:id/enrollment/:enrollId/accept` - Accept request
- `POST /projects/:id/enrollment/:enrollId/reject` - Reject request
- `DELETE /projects/:id/team-members/:userId` - Remove team member
- `GET /my-enrollments` - User's enrollment dashboard

## 🧪 Validation

### Project Validation
- Title: 3-100 characters
- Description: 10-1000 characters
- Tech Stack: Max 20 items
- Max Team Size: 1-20 members

### User Validation
- Username: 3-30 alphanumeric characters
- Email: Valid email format
- Password: 6-50 characters

### Enrollment Validation
- Message: Max 500 characters
- Skills: Max 10 skills, each up to 50 characters

## 🔄 Future Enhancements

- [ ] Email notifications for enrollment status
- [ ] Real-time notifications with Socket.io
- [ ] Project search functionality
- [ ] User profiles with portfolios
- [ ] Project categories/tags
- [ ] Comment system for projects
- [ ] File uploads for project documents

## 🤝 Contributing

This is a student project for learning purposes. Feel free to fork and experiment!

## 📄 License

ISC

## 👨‍💻 Author

Made by students for students

---

**Note:** Remember to change the `SESSION_SECRET` in your `.env` file before deploying to production!
