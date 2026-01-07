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
        default: [],
        validate: {
            validator: function(arr) {
                return arr.length <= 20;
            },
            message: 'Tech stack cannot have more than 20 items'
        }
    },
    date: {
        type: Date,
        default: Date.now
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

const Project = mongoose.model('Project', projectSchema);

module.exports = Project;