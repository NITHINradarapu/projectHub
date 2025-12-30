const mongoose = require('mongoose');
const Schema = mongoose.Schema;
const passportLocalMongoose = require("passport-local-mongoose").default || require("passport-local-mongoose");

const UserSchema = new Schema({
    email : {
        type : String,
        required : true,
        unique : true
    }
    // we are not defining username and password fields here because
    // passport-local-mongoose will add them automatically  
});

UserSchema.plugin(passportLocalMongoose);

module.exports = mongoose.model("User", UserSchema);