const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const lifetimeStatsSchema = new Schema({
    totalUsers: {
        type: Number,
        default: 0
    },
    totalProjects: {
        type: Number,
        default: 0
    },
    totalTechStacks: {
        type: Number,
        default: 0
    },
    allTechStacks: {
        type: [String],
        default: []
    }
});

module.exports = mongoose.model('LifetimeStats', lifetimeStatsSchema);
