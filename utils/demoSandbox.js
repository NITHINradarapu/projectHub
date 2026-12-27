/**
 * Demo mode: every visitor who starts the demo gets a private "sandbox" — a
 * small cast of users with sample projects, applications and messages.
 *
 * - All sandbox documents carry the same `demoSandbox` id. Visitors only see
 *   projects from their own sandbox, and real users never see any of them.
 * - They also carry `demoExpiresAt`. A TTL index on each collection deletes
 *   them when it passes, so there is no cleanup job to run.
 * - Demo users have no password, so /login can never sign in as one.
 */
const crypto = require('crypto');
const User = require('../models/user');
const Project = require('../models/project');
const EnrollmentRequest = require('../models/enrollmentRequest');
const Message = require('../models/message');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SANDBOX_LIFETIME = DAY;

// The two people a visitor can sign in as
const DEMO_ROLES = ['owner', 'applicant'];

// Copies the sandbox marker onto a document created by `user`. Real users get
// no fields at all, so the TTL index can never touch their data.
function demoFields(user) {
  if (!user || !user.demoSandbox) return {};
  return { demoSandbox: user.demoSandbox, demoExpiresAt: user.demoExpiresAt };
}

async function createDemoSandbox() {
  const sandbox = crypto.randomBytes(12).toString('hex');
  const now = Date.now();
  const marker = { demoSandbox: sandbox, demoExpiresAt: new Date(now + SANDBOX_LIFETIME) };
  const ago = (ms) => new Date(now - ms);
  const inDays = (days) => new Date(now + days * DAY);

  // Usernames are unique across the site. Signup only allows letters and
  // digits, so the hyphen also keeps these from clashing with a real account.
  const suffix = sandbox.slice(0, 6);
  const person = (name, demoRole) => ({
    username: `${name}-${suffix}`,
    email: `${name.toLowerCase()}-${suffix}@demo.invalid`,
    demoRole,
    ...marker,
  });

  try {
    // insertMany skips the save hooks, so demo data stays out of LifetimeStats
    const [maya, leo, ana, sam, noor] = await User.insertMany([
      person('Maya', 'owner'),
      person('Leo', 'applicant'),
      person('Ana'),
      person('Sam'),
      person('Noor'),
    ]);

    const member = (user, joinedAt) => ({ user: user._id, role: 'member', joinedAt });

    // The directory lists newest first, so the last entries appear at the top
    const projects = await Project.insertMany(
      [
        {
          title: 'Campus Transit Tracker',
          description:
            'Shows where each campus shuttle is and when it reaches your stop. Drivers share their location from a phone, the server broadcasts it over WebSockets, and students see it on a live map.',
          techStack: ['Node.js', 'Socket.IO', 'React', 'PostgreSQL'],
          owner: ana._id,
          date: inDays(45),
          maxTeamSize: 4,
          teamMembers: [member(leo, ago(6 * DAY)), member(noor, ago(5 * DAY))],
        },
        {
          title: 'Lecture Notes Search',
          description:
            'Upload lecture PDFs and search them by meaning instead of exact words. Results link to the page they came from so you can check the source.',
          techStack: ['Python', 'FastAPI', 'PostgreSQL', 'Docker'],
          owner: sam._id,
          date: inDays(60),
          maxTeamSize: 5,
          teamMembers: [member(ana, ago(9 * DAY))],
        },
        {
          title: 'Hackathon Judging Board',
          description:
            'Replaces the judging spreadsheet at our hackathon. Judges score from their phones, conflicts of interest are blocked, and the leaderboard updates as scores arrive.',
          techStack: ['React', 'Express', 'MongoDB'],
          owner: noor._id,
          date: inDays(21),
          maxTeamSize: 2,
          teamMembers: [member(sam, ago(12 * DAY))],
        },
        {
          title: 'Lab Equipment Booking',
          description:
            'Book microscopes, printers and benches without double bookings. Overlapping slots are rejected by the database, and unused bookings are released after 15 minutes.',
          techStack: ['Java', 'Spring Boot', 'MySQL'],
          owner: sam._id,
          date: inDays(75),
          maxTeamSize: 4,
        },
        {
          title: 'Accessible Campus Maps',
          description:
            'Step-free walking routes between buildings. Students report broken lifts and blocked ramps, and routes avoid them until they are fixed.',
          techStack: ['TypeScript', 'React', 'PostGIS'],
          owner: ana._id,
          date: inDays(90),
          maxTeamSize: 6,
          teamMembers: [member(noor, ago(3 * DAY))],
        },
        {
          title: 'Open Source Starter Issues',
          description:
            'Collects beginner-friendly GitHub issues, checks that they are still open and unclaimed, and suggests ones that fit the languages you know.',
          techStack: ['Go', 'GitHub API', 'Redis'],
          owner: noor._id,
          date: inDays(40),
          maxTeamSize: 3,
        },
        {
          title: 'Study Room Finder',
          description:
            'Find a free study room right now. Combines the library timetable with check-ins from students, and lets a group hold a room for ten minutes while they walk over.',
          techStack: ['React Native', 'Node.js', 'MongoDB'],
          owner: maya._id,
          date: inDays(30),
          maxTeamSize: 3,
          teamMembers: [member(ana, ago(2 * DAY))],
        },
        {
          title: 'Campus Food Share',
          description:
            'Student events often end with trays of leftover food. Organisers post what is left and where, and nearby students get a notification before it is thrown away.',
          techStack: ['React', 'Node.js', 'Express', 'MongoDB'],
          owner: maya._id,
          date: inDays(50),
          maxTeamSize: 5,
          teamMembers: [member(sam, ago(4 * DAY))],
        },
      ].map((project) => ({ ...project, ...marker })),
    );
    const [transit, notes] = projects;
    const [studyRooms, foodShare] = projects.slice(-2);

    const application = (project, user, status, createdAt, skills, message) => ({
      project: project._id,
      user: user._id,
      status,
      skills,
      message,
      createdAt,
      ...marker,
    });

    // Only the applications that Maya or Leo can see in the demo
    await EnrollmentRequest.insertMany([
      application(foodShare, noor, 'pending', ago(3 * HOUR), ['React', 'CSS', 'Accessibility'],
        'I built the posting form for our society website and would like to take the front end. Free most evenings.'),
      application(foodShare, ana, 'pending', ago(20 * HOUR), ['Node.js', 'MongoDB', 'Push notifications'],
        'I have set up web push before, so I could own notifications from start to finish.'),
      application(foodShare, sam, 'accepted', ago(5 * DAY), ['Express', 'MongoDB'],
        'Happy to take the API and the database side.'),
      application(studyRooms, leo, 'pending', ago(HOUR), ['Node.js', 'React Native'],
        'I use the library every day and know the timetable feed. I can start with the importer.'),
      application(studyRooms, ana, 'accepted', ago(3 * DAY), ['React Native'],
        'I have shipped one React Native app and can set up the project.'),
      application(transit, leo, 'accepted', ago(7 * DAY), ['Node.js', 'Socket.IO'],
        'I would like to work on the live location server.'),
      application(notes, leo, 'rejected', ago(8 * DAY), ['Node.js'],
        'I am new to Python but keen to learn.'),
    ]);

    const message = (project, author, createdAt, content) => ({
      project: project._id,
      author: author._id,
      content,
      createdAt,
      ...marker,
    });

    await Message.insertMany([
      message(foodShare, maya, ago(3 * DAY), 'Welcome Sam! Do you want to start with the API while I sketch the screens?'),
      message(foodShare, sam, ago(3 * DAY - HOUR), 'Sounds good. I will start with the "post leftovers" endpoint.'),
      message(foodShare, sam, ago(26 * HOUR), 'Endpoint is ready. Posts expire after two hours so nobody walks across campus for an empty tray.'),
      message(foodShare, maya, ago(25 * HOUR), 'Nice touch. Next up is notifications, and we have two good applications to look at.'),
      message(studyRooms, ana, ago(30 * HOUR), 'App skeleton is up. It shows a hard-coded list of rooms for now.'),
      message(studyRooms, maya, ago(28 * HOUR), 'Great. The library said yes to sharing the timetable, so we can replace that soon.'),
      message(transit, ana, ago(2 * DAY), 'Two drivers agreed to test on the east loop next week.'),
      message(transit, leo, ago(2 * DAY - HOUR), 'Good timing. The server now keeps the last known position, so the map is not blank when a phone drops signal.'),
      message(transit, noor, ago(22 * HOUR), 'Map markers move smoothly now. Can someone check it on an older phone?'),
    ]);

    return { owner: maya, applicant: leo };
  } catch (err) {
    // Don't leave half a sandbox behind; the TTL index would catch it anyway
    await Promise.allSettled(
      [User, Project, EnrollmentRequest, Message].map((Model) => Model.deleteMany({ demoSandbox: sandbox })),
    );
    throw err;
  }
}

module.exports = { DEMO_ROLES, createDemoSandbox, demoFields };
