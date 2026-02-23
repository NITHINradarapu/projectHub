const mongoose = require('mongoose');
const Schema = mongoose.Schema;
const passportLocalMongoose = require("passport-local-mongoose").default || require("passport-local-mongoose");

const UserSchema = new Schema({
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address']
    }
    // we are not defining username and password fields here because
    // passport-local-mongoose will add them automatically  
});

UserSchema.plugin(passportLocalMongoose);

UserSchema.post('save', async function (doc, next) {
    try {
        const LifetimeStats = mongoose.model('LifetimeStats');
        await LifetimeStats.findOneAndUpdate(
            {},
            { $inc: { totalUsers: 1 } },
            { upsert: true, new: true }
        );
    } catch (err) {
        console.error('Error updating LifetimeStats (User):', err.message);
    }
    next();
});

module.exports = mongoose.model("User", UserSchema);