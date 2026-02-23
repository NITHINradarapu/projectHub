const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const projectSchema = new Schema({
    title: {
        type: String,
        required: true,
        minlength: 3,
        maxlength: 100,
        trim: true
    },
    description: {
        type: String,
        required: true,
        minlength: 10,
        maxlength: 1000,
        trim: true
    },
    techStack: {
        type: [String],
        required: true,
        validate: {
            validator: function (arr) {
                return arr.length > 0 && arr.length <= 20;
            },
            message: 'Tech stack must have at least 1 item and no more than 20 items'
        }
    },
    date: {
        type: Date,
        required: true
    },
    owner: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    maxTeamSize: {
        type: Number,
        default: 5,
        min: 1,
        max: 20
    },
    teamMembers: [{
        user: {
            type: Schema.Types.ObjectId,
            ref: 'User'
        },
        role: {
            type: String,
            enum: ['owner', 'member'],
            default: 'member'
        },
        joinedAt: {
            type: Date,
            default: Date.now
        }
    }]
});

// Text index for search functionality
projectSchema.index({
    title: 'text',
    description: 'text',
    techStack: 'text'
}, {
    weights: {
        title: 10,       // Title matches rank highest
        techStack: 5,    // Tech stack matches rank second
        description: 1   // Description matches rank last
    },
    name: 'project_search_index'
});

projectSchema.post('save', async function (doc, next) {
    try {
        const LifetimeStats = mongoose.model('LifetimeStats');

        // Find existing stats or create one
        let stats = await LifetimeStats.findOne({});
        if (!stats) {
            stats = new LifetimeStats();
        }

        // Increment projects
        stats.totalProjects += 1;

        // Update tech stacks
        const newTechs = doc.techStack.filter(tech => !stats.allTechStacks.includes(tech));
        if (newTechs.length > 0) {
            stats.allTechStacks.push(...newTechs);
            stats.totalTechStacks = stats.allTechStacks.length;
        }

        await stats.save();
    } catch (err) {
        console.error('Error updating LifetimeStats (Project):', err.message);
    }
    next();
});

const Project = mongoose.model('Project', projectSchema);

module.exports = Project;