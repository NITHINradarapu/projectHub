# Project Improvements - Collaborative Platform Features

## Overview
Transform Project Hub into a collaborative platform where students can find teammates for their project ideas.

## Core Concept
1. Project owners post their projects
2. Other students can "enroll" to join
3. Enrollment creates a pending request (waitlist)
4. Owner reviews and accepts/rejects requests
5. Accepted students become team members

---

## 🎯 Recommended Implementation Flow

### **Phase 1: Basic Enrollment System**

#### 1.1 Create Enrollment Request Model
```javascript
// models/enrollmentRequest.js
const enrollmentRequestSchema = new Schema({
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String }, // Why they want to join
    status: { 
        type: String, 
        enum: ['pending', 'accepted', 'rejected'], 
        default: 'pending' 
    },
    createdAt: { type: Date, default: Date.now }
});
```

#### 1.2 Add "Enroll" Button
- Show on project show page
- Only visible to:
  - Logged-in users
  - Non-owners
  - Users who haven't already enrolled
- Hide if user is already a team member

#### 1.3 Create Pending Requests View for Owners
- New route: `/projects/:id/enrollment-requests`
- Show all pending enrollment requests
- Display user info and message

#### 1.4 Add Accept/Reject Functionality
- Accept button → Add user to team members
- Reject button → Update status to rejected
- Only accessible by project owner

---

### **Phase 2: Team Management**

#### 2.1 Update Project Schema
```javascript
// Add to Project model
teamMembers: [{
    user: { type: Schema.Types.ObjectId, ref: 'User' },
    role: { type: String, enum: ['owner', 'member'], default: 'member' },
    joinedAt: { type: Date, default: Date.now }
}]
```

#### 2.2 Display Team Members
- Show on project show page
- Display member names with icons
- Show join date

#### 2.3 Team Member Removal (Optional)
- Allow owners to remove team members
- Confirm before removal

---

### **Phase 3: Enhanced Features**

#### 3.1 Enrollment Message & Skills
- Add textarea for "Why I want to join"
- Optional skills field
- Display in pending requests

#### 3.2 Max Team Size
```javascript
// Add to Project schema
maxTeamSize: { type: Number, default: 5 }
```
- Hide enroll button when team is full
- Show "Team Full" badge

#### 3.3 User Dashboard
- "My Enrollments" section
- Show status (pending/accepted/rejected)
- Show which projects user has joined

#### 3.4 Notifications
- Flash message when someone enrolls
- Badge count for pending requests
- Email notifications (future)

#### 3.5 Project Filtering
- Filter: "Open for Enrollment"
- Filter: "Team Full"
- Sort by enrollment availability

---

## 📋 Database Schema Changes Needed

### EnrollmentRequest Model (New)
```javascript
{
    project: ObjectId (ref: Project),
    user: ObjectId (ref: User),
    message: String,
    skills: [String], // Optional
    status: String (pending/accepted/rejected),
    createdAt: Date
}
```

### Project Model Updates
```javascript
// Add these fields:
teamMembers: [{
    user: ObjectId (ref: User),
    role: String (owner/member),
    joinedAt: Date
}],
maxTeamSize: Number, // Optional
openForEnrollment: Boolean // Optional
```

---

## 🎨 UI Components Needed

### 1. Enroll Button Component
- Prominent call-to-action
- Shows enrollment status if already enrolled
- Disabled state when team full

### 2. Pending Requests Card
- User avatar/name
- Enrollment message
- Accept/Reject buttons
- Timestamp

### 3. Team Members Display
- Grid or list of team members
- Owner badge
- Remove button (for owner only)

### 4. Enrollment Form/Modal
- Message textarea
- Optional skills input
- Submit button

---

## 🚀 Routes to Add

### Enrollment Routes
```
POST   /projects/:id/enroll              - Submit enrollment request
GET    /projects/:id/enrollment-requests - View pending requests (owner only)
POST   /projects/:id/enrollment/:enrollId/accept  - Accept request
POST   /projects/:id/enrollment/:enrollId/reject  - Reject request
DELETE /projects/:id/team-members/:userId - Remove team member
GET    /my-enrollments                    - User's enrollment status
```

---

## ✅ Implementation Checklist

### Phase 1 - Basic Enrollment
- [x] Create EnrollmentRequest model ✅ DONE
- [x] Add enrollment routes ✅ DONE
- [x] Add "Enroll" button to project show page ✅ DONE
- [x] Create enrollment request form/modal ✅ DONE
- [x] Create pending requests view for owners ✅ DONE
- [x] Implement accept/reject functionality ✅ DONE
- [x] Add flash messages for success/error ✅ DONE

### Phase 2 - Team Management
- [x] Update Project schema with teamMembers ✅ DONE
- [x] Display team members on project page ✅ DONE
- [x] Add middleware to check team membership ✅ DONE
- [x] Update edit/delete permissions for team members ✅ DONE
- [x] Add remove team member functionality ✅ DONE

### Phase 3 - Enhancements
- [x] Add message field to enrollment form ✅ DONE
- [x] Add skills field ✅ DONE
- [x] Implement max team size ✅ DONE
- [x] Create "My Enrollments" dashboard ✅ DONE
- [x] Add project filters ✅ DONE
- [x] Add enrollment badges/indicators ✅ DONE
- [ ] Email notifications (future enhancement)

---

## 🎯 Priority Order

1. **High Priority (MVP)**
   - Enrollment request system
   - Pending requests view
   - Accept/Reject functionality
   - Basic team members display

2. **Medium Priority**
   - Enrollment message
   - My Enrollments dashboard
   - Team member removal

3. **Low Priority (Nice to Have)**
   - Max team size
   - Skills field
   - Email notifications
   - Advanced filtering

---

## Notes
- Ensure only logged-in users can enroll
- Owners should not see enroll button on their own projects
- Users who already enrolled should see status instead of button
- Consider adding enrollment expiry (requests older than X days auto-reject)
- Think about privacy: should team members' emails be visible?
